// ── Live room turn handling (browser side) ───────────────────────────────────
// The server is the authority on who holds the floor (its conversation
// orchestrator). It numbers every panel turn and tags each audio chunk with
// that turn id. These small, dependency-free pieces let the room act on that:
//   • TurnAudioGate     — drops audio only from turns that were cut, never the
//                         next turn (a single "barged in" flag used to swallow
//                         the following question when the founder spoke over
//                         the tail of the previous one);
//   • PlaybackTracker   — tells the server when a turn has finished PLAYING,
//                         so the floor passes to the founder at the right moment;
//   • BargeInDetector   — an intentional interruption must be louder than the
//                         panel's own voice leaking back from the speakers;
//   • VadReporter       — debounced "founder started / stopped speaking" for the
//                         server, which uses it only to wait longer, never to end
//                         an answer;
//   • conversationStatus — the label shown to the founder, from the server's
//                         state (falling back to local signals on older servers).

export type ServerConversationState =
  | "SESSION_INITIALIZING"
  | "AI_THINKING"
  | "AI_SPEAKING"
  | "WAITING_FOR_FOUNDER"
  | "FOUNDER_SPEAKING"
  | "FOUNDER_PAUSED"
  | "ANSWER_PROCESSING"
  | "SELECTING_NEXT_SPEAKER"
  | "SESSION_ENDING"
  | "SESSION_ENDED";

const SERVER_STATES = new Set<string>([
  "SESSION_INITIALIZING", "AI_THINKING", "AI_SPEAKING", "WAITING_FOR_FOUNDER", "FOUNDER_SPEAKING",
  "FOUNDER_PAUSED", "ANSWER_PROCESSING", "SELECTING_NEXT_SPEAKER", "SESSION_ENDING", "SESSION_ENDED",
]);

export interface ConversationSnapshot {
  state: ServerConversationState;
  turnId: number | null;
  speaker: string | null;
  questionOpen: boolean;
}

/** A `conversation_state` message, validated; null when malformed. */
export function readConversationState(message: any): ConversationSnapshot | null {
  if (!message || typeof message.state !== "string" || !SERVER_STATES.has(message.state)) return null;
  return {
    state: message.state as ServerConversationState,
    turnId: Number.isSafeInteger(message.turnId) ? message.turnId : null,
    speaker: typeof message.speaker === "string" && message.speaker.length <= 40 ? message.speaker : null,
    questionOpen: message.questionOpen === true,
  };
}

const turnIdOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;

/**
 * Decides whether an incoming audio chunk plays. A cut turn's late chunks are
 * dropped; every other turn plays. Verdict audio always plays. Messages from a
 * server that does not number turns fall back to the previous behaviour (drop
 * until the next turn boundary).
 */
export class TurnAudioGate {
  private readonly cutTurns: number[] = [];
  private legacyCut = false;
  private lastHeardTurn: number | null = null;

  accept(message: { turnId?: unknown; verdict?: unknown }): boolean {
    if (message.verdict === true) return true;
    const id = turnIdOf(message.turnId);
    if (id === null) return !this.legacyCut;
    if (this.cutTurns.includes(id)) return false;
    this.lastHeardTurn = id;
    return true;
  }

  /** The founder interrupted (or the server stopped) a turn: drop its remaining audio. */
  cut(turnId?: unknown): void {
    const id = turnIdOf(turnId) ?? this.lastHeardTurn;
    if (id === null) {
      this.legacyCut = true;
      return;
    }
    if (!this.cutTurns.includes(id)) this.cutTurns.push(id);
    if (this.cutTurns.length > 20) this.cutTurns.shift();
  }

  /** A turn boundary (turn_complete / turn_aborted): the next turn plays. */
  boundary(): void {
    this.legacyCut = false;
  }

  /** The turn whose audio was heard last (what a barge-in interrupts). */
  get heardTurn(): number | null {
    return this.lastHeardTurn;
  }
}

/**
 * Knows when a turn has finished playing: the server said it is complete AND
 * every scheduled chunk of it has ended. Each turn is reported once.
 */
export class PlaybackTracker {
  private readonly active = new Map<number, number>();
  private readonly complete = new Set<number>();
  private readonly reported = new Set<number>();

  sourceStarted(turnId: unknown): void {
    const id = turnIdOf(turnId);
    if (id === null) return;
    this.active.set(id, (this.active.get(id) ?? 0) + 1);
  }

  /** A chunk ended; returns the turn id when that turn has now fully played. */
  sourceEnded(turnId: unknown): number | null {
    const id = turnIdOf(turnId);
    if (id === null) return null;
    const left = Math.max(0, (this.active.get(id) ?? 0) - 1);
    this.active.set(id, left);
    return left === 0 && this.complete.has(id) ? this.report(id) : null;
  }

  /** The server finished sending the turn; returns its id when nothing is still playing. */
  turnComplete(turnId: unknown): number | null {
    const id = turnIdOf(turnId);
    if (id === null) return null;
    this.complete.add(id);
    return (this.active.get(id) ?? 0) === 0 ? this.report(id) : null;
  }

  private report(id: number): number | null {
    if (this.reported.has(id)) return null;
    this.reported.add(id);
    this.active.delete(id);
    this.complete.delete(id);
    return id;
  }
}

export interface BargeInOptions {
  /** Sustained speech needed to interrupt (ms). */
  minMs: number;
  /** Interruption must exceed the speech threshold by this factor while the panel plays. */
  playbackFactor: number;
  /** ... and the measured echo level by this factor. */
  echoFactor: number;
}

export const DEFAULT_BARGE_IN: BargeInOptions = { minMs: 700, playbackFactor: 1.6, echoFactor: 2.2 };

/**
 * Detects an intentional interruption of panel audio from microphone levels.
 * While the panel plays, the quiet frames teach it the echo level (the panel's
 * voice leaking back after echo cancellation); an interruption has to be
 * clearly louder than both that echo and the normal speech threshold, for
 * longer than a cough or a door. Returns true once per interruption.
 */
export class BargeInDetector {
  private echoLevel = 0;
  private loudSince: number | null = null;
  private fired = false;

  constructor(private readonly options: BargeInOptions = DEFAULT_BARGE_IN) {}

  frame(rms: number, ctx: { speechThreshold: number; panelAudible: boolean; now: number }): boolean {
    if (!ctx.panelAudible) {
      this.loudSince = null;
      this.fired = false;
      return false;
    }
    const threshold = Math.max(ctx.speechThreshold * this.options.playbackFactor, this.echoLevel * this.options.echoFactor);
    if (rms < threshold) {
      // Quiet relative to an interruption: part of the echo/noise picture.
      this.echoLevel = this.echoLevel === 0 ? rms : this.echoLevel * 0.95 + rms * 0.05;
      this.loudSince = null;
      return false;
    }
    if (this.loudSince === null) this.loudSince = ctx.now;
    if (!this.fired && ctx.now - this.loudSince >= this.options.minMs) {
      this.fired = true;
      return true;
    }
    return false;
  }

  /** Current interruption threshold (for diagnostics). */
  thresholdFor(speechThreshold: number): number {
    return Math.max(speechThreshold * this.options.playbackFactor, this.echoLevel * this.options.echoFactor);
  }
}

/**
 * Debounced founder speech for the server: "speaking" after `startMs` of
 * sustained sound, "quiet" after `stopMs` of silence. Returns the transition
 * to send, or null.
 */
export class VadReporter {
  private speaking = false;
  private loudSince: number | null = null;
  private quietSince: number | null = null;

  constructor(private readonly startMs = 250, private readonly stopMs = 600) {}

  frame(loud: boolean, now: number): boolean | null {
    if (loud) {
      this.quietSince = null;
      if (this.loudSince === null) this.loudSince = now;
      if (!this.speaking && now - this.loudSince >= this.startMs) {
        this.speaking = true;
        return true;
      }
      return null;
    }
    this.loudSince = null;
    if (this.quietSince === null) this.quietSince = now;
    if (this.speaking && now - this.quietSince >= this.stopMs) {
      this.speaking = false;
      return false;
    }
    return null;
  }

  /** Forget the current state (the panel took the floor, the mic was muted). */
  reset(): boolean | null {
    const was = this.speaking;
    this.speaking = false;
    this.loudSince = null;
    this.quietSince = null;
    return was ? false : null;
  }
}

export type StatusTone = "panel" | "founder" | "working" | "idle";

/**
 * What the founder sees about the floor. The server's state wins; local
 * playback and the microphone only refine it (and stand in for it on a server
 * that does not send states).
 */
export function conversationStatus(input: {
  server: ConversationSnapshot | null;
  connected: boolean;
  mode: string | undefined;
  panelAudible: boolean;
  speakerName: string;
  founderSpeaking: boolean;
  micMuted: boolean;
}): { label: string; tone: StatusTone; canFinish: boolean } {
  if (!input.connected) return { label: "Not connected", tone: "idle", canFinish: false };
  const who = input.speakerName || input.server?.speaker || (input.mode === "coach" ? "Riley" : "The investor");
  if (input.panelAudible) return { label: `${who} is speaking`, tone: "panel", canFinish: false };
  if (input.micMuted) return { label: "Your microphone is muted", tone: "idle", canFinish: false };
  if (input.mode === "solo") {
    return { label: input.founderSpeaking ? "Recording" : "Listening", tone: "founder", canFinish: false };
  }
  const state = input.server?.state;
  switch (state) {
    case "AI_THINKING":
    case "SELECTING_NEXT_SPEAKER":
      return { label: input.mode === "coach" ? "Riley is thinking" : "Investor thinking", tone: "working", canFinish: false };
    case "ANSWER_PROCESSING":
      return { label: "Processing your answer", tone: "working", canFinish: false };
    case "AI_SPEAKING":
      return { label: `${who} is speaking`, tone: "panel", canFinish: false };
    case "FOUNDER_SPEAKING":
      return { label: "Listening", tone: "founder", canFinish: true };
    case "FOUNDER_PAUSED":
      return { label: "Listening — take your time", tone: "founder", canFinish: true };
    case "WAITING_FOR_FOUNDER":
      return { label: input.founderSpeaking ? "Listening" : "Your turn", tone: "founder", canFinish: false };
    case "SESSION_ENDING":
    case "SESSION_ENDED":
      return { label: "Wrapping up", tone: "idle", canFinish: false };
    default:
      return { label: input.founderSpeaking ? "You are speaking" : "Listening", tone: "founder", canFinish: false };
  }
}
