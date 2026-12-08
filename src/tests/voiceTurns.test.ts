import { describe, expect, it } from "vitest";
import {
  BargeInDetector,
  PlaybackTracker,
  TurnAudioGate,
  VadReporter,
  conversationStatus,
  readConversationState,
} from "../lib/voiceTurns";

describe("turn audio gate", () => {
  it("speaking over the tail of one question never silences the next question", () => {
    const gate = new TurnAudioGate();
    expect(gate.accept({ turnId: 4 })).toBe(true);
    gate.boundary(); // the server finished sending turn 4; its audio is still playing
    gate.cut(); // the founder talks over the tail of turn 4
    expect(gate.accept({ turnId: 4 })).toBe(false); // a straggler from turn 4
    expect(gate.accept({ turnId: 5 })).toBe(true); // the next question plays
  });

  it("drops a cut turn's late chunks, even after its boundary", () => {
    const gate = new TurnAudioGate();
    gate.accept({ turnId: 7 });
    gate.cut(7);
    gate.boundary();
    expect(gate.accept({ turnId: 7 })).toBe(false);
    expect(gate.accept({ turnId: 8 })).toBe(true);
  });

  it("always plays verdict audio", () => {
    const gate = new TurnAudioGate();
    gate.accept({ turnId: 3 });
    gate.cut();
    expect(gate.accept({ verdict: true })).toBe(true);
  });

  it("keeps the previous behaviour for a server that does not number turns", () => {
    const gate = new TurnAudioGate();
    expect(gate.accept({})).toBe(true);
    gate.cut();
    expect(gate.accept({})).toBe(false);
    gate.boundary();
    expect(gate.accept({})).toBe(true);
  });
});

describe("playback tracker", () => {
  it("reports a turn once, when the server finished it and every chunk has played", () => {
    const tracker = new PlaybackTracker();
    tracker.sourceStarted(2);
    tracker.sourceStarted(2);
    expect(tracker.sourceEnded(2)).toBeNull();
    expect(tracker.turnComplete(2)).toBeNull(); // one chunk still playing
    expect(tracker.sourceEnded(2)).toBe(2);
    expect(tracker.sourceEnded(2)).toBeNull();
    expect(tracker.turnComplete(2)).toBeNull(); // a duplicate turn_complete
  });

  it("reports at once when the turn completes with nothing playing", () => {
    const tracker = new PlaybackTracker();
    tracker.sourceStarted(9);
    expect(tracker.sourceEnded(9)).toBeNull();
    expect(tracker.turnComplete(9)).toBe(9);
    expect(tracker.turnComplete(undefined)).toBeNull();
  });
});

describe("barge-in detector", () => {
  const run = (detector: BargeInDetector, rms: number, ms: number, from: number, speechThreshold = 0.04) => {
    let fired = false;
    for (let t = from; t < from + ms; t += 64) {
      fired = detector.frame(rms, { speechThreshold, panelAudible: true, now: t }) || fired;
    }
    return fired;
  };

  it("ignores the panel's own voice leaking back from the speakers", () => {
    const detector = new BargeInDetector();
    // Echo at 0.05 is above the plain speech threshold (0.04) but steady.
    expect(run(detector, 0.05, 2_000, 0)).toBe(false);
    expect(run(detector, 0.06, 2_000, 2_000)).toBe(false);
  });

  it("fires once for sustained, clearly louder speech", () => {
    const detector = new BargeInDetector();
    run(detector, 0.03, 1_000, 0); // learns the echo level
    expect(run(detector, 0.2, 640, 1_000)).toBe(false); // shorter than the minimum
    expect(run(detector, 0.2, 800, 2_000)).toBe(true);
    expect(run(detector, 0.2, 800, 2_800)).toBe(false); // once per interruption
  });

  it("never fires when no panel audio is playing", () => {
    const detector = new BargeInDetector();
    expect(detector.frame(0.5, { speechThreshold: 0.04, panelAudible: false, now: 0 })).toBe(false);
    expect(detector.frame(0.5, { speechThreshold: 0.04, panelAudible: false, now: 5_000 })).toBe(false);
  });
});

describe("voice activity reporter", () => {
  it("reports speaking after sustained sound and quiet after a pause, debounced", () => {
    const vad = new VadReporter(250, 600);
    expect(vad.frame(true, 0)).toBeNull();
    expect(vad.frame(true, 200)).toBeNull();
    expect(vad.frame(true, 260)).toBe(true);
    expect(vad.frame(false, 300)).toBeNull();
    expect(vad.frame(true, 500)).toBeNull(); // a gap between words
    expect(vad.frame(false, 600)).toBeNull();
    expect(vad.frame(false, 1_250)).toBe(false);
    expect(vad.reset()).toBeNull();
  });
});

describe("conversation status", () => {
  const base = { connected: true, mode: "panel", panelAudible: false, speakerName: "", founderSpeaking: false, micMuted: false };

  it("follows the server's floor state", () => {
    const state = (s: string, extra: object = {}) =>
      conversationStatus({ ...base, ...extra, server: readConversationState({ type: "conversation_state", state: s, speaker: "Sarah" }) });
    expect(state("WAITING_FOR_FOUNDER").label).toBe("Your turn");
    expect(state("FOUNDER_SPEAKING")).toMatchObject({ label: "Listening", canFinish: true });
    expect(state("FOUNDER_PAUSED")).toMatchObject({ label: "Listening — take your time", canFinish: true });
    expect(state("ANSWER_PROCESSING").label).toBe("Processing your answer");
    expect(state("AI_THINKING").label).toBe("Investor thinking");
    expect(state("AI_SPEAKING").label).toBe("Sarah is speaking");
    expect(state("AI_THINKING", { panelAudible: true, speakerName: "Chen" }).label).toBe("Chen is speaking");
  });

  it("falls back to local signals without server states, and handles Solo and mute", () => {
    expect(conversationStatus({ ...base, server: null, founderSpeaking: true }).label).toBe("You are speaking");
    expect(conversationStatus({ ...base, server: null, mode: "solo", founderSpeaking: true }).label).toBe("Recording");
    expect(conversationStatus({ ...base, server: null, micMuted: true }).label).toBe("Your microphone is muted");
    expect(conversationStatus({ ...base, server: null, connected: false }).label).toBe("Not connected");
  });

  it("rejects malformed state messages", () => {
    expect(readConversationState({ state: "HACKED" })).toBeNull();
    expect(readConversationState(null)).toBeNull();
    expect(readConversationState({ state: "AI_SPEAKING", speaker: "x".repeat(100) })?.speaker).toBeNull();
  });
});
