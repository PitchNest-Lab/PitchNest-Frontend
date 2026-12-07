import React, { useEffect, useRef, useState, useCallback } from "react";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  VolumeX,
  Volume2,
  Monitor,
  MonitorOff,
  Send,
  ArrowRightLeft,
  Loader2,
  AlertTriangle,
  MessageSquare,
  Timer,
  Activity,
  Users,
  Lightbulb,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Layers,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "../lib/utils";
import { LogoMark } from "../components/Logo";
import {
  SlideDeckViewer,
  SlideDeckControls,
  canPaginateDeck,
} from "../components/SlideDeckViewer";
import { useMediaRecorder } from "../hooks/useMediaRecorder";
import { useScreenCapture } from "../hooks/useScreenCapture";
import { useSocketContext } from "../contexts/SocketContext";
import { useAuth } from "../contexts/AuthContext";
import { useUpgrade } from "../components/ui/UpgradeModal";
import { useBilling } from "../contexts/BillingContext";
import { UserAvatar } from "../components/ui/UserAvatar";
import { ArcField, VoiceArcs } from "../components/brand/Arcs";
import { InvestorAvatar, investorAvatarDataUrl, investorTone } from "../components/brand/Investor";
import { MODE_LABELS } from "../lib/sessionMode";
import { matchAnswerTip, type AnswerTip } from "../lib/answerTips";
import { FirstTimeTour } from "../components/FirstTimeTour";
import { API_BASE_URL } from "../lib/apiBase";
import { getStoredUser } from "../lib/authStorage";
import { PcmPrebuffer } from "../lib/pcmPrebuffer";
import {
  BargeInDetector,
  DEFAULT_BARGE_IN,
  PlaybackTracker,
  TurnAudioGate,
  VadReporter,
  conversationStatus,
  readConversationState,
  type ConversationSnapshot,
} from "../lib/voiceTurns";

declare global {
  interface Window {
    firstAudioSent?: number;
    firstAudioReceived?: number;
    _pcmCount?: number;
    _sentChunks?: number;
  }
}

// Per-frame audio logging is OFF by default — it produces thousands of lines in
// a long session, dragging tab performance and memory. Devs can enable it with
// `localStorage.setItem("pn_audio_debug", "1")` then reloading.
const AUDIO_DEBUG =
  typeof window !== "undefined" &&
  window.localStorage?.getItem("pn_audio_debug") === "1";

const TTS_LANG = "en-US";
const TTS_MAX_CHARS = 420;
const TTS_MAX_SENTENCES = 2;
// Playback sample rate for AI audio. MUST match the backend TTS output format
// (ttsService.ts → SpeechSynthesisOutputFormat.Raw24Khz16BitMonoPcm).
const TTS_OUTPUT_SAMPLE_RATE = 24000;

// ── Voice-activity / barge-in tuning ────────────────────────────────────────
// Barge-in fires when mic RMS stays above an ADAPTIVE threshold for a sustained
// window. The threshold is derived from the room's measured noise floor rather
// than a fixed magic constant, so it adapts to loud rooms and soft talkers.
// pcm-processor.js posts one frame per 1024 samples @16kHz ≈ 64ms.
const VAD_CALIBRATION_FRAMES = 24; // ~1.5s of ambient audio to learn the noise floor
const VAD_THRESHOLD_MULTIPLIER = 2.5; // speech must exceed 2.5× the noise floor
const VAD_MIN_THRESHOLD = 0.04; // absolute floor so a silent room can't make VAD hair-trigger
const VAD_SUSTAIN_FRAMES = 3; // ~190ms of sustained loudness before counting as speech
const VAD_BARGE_IN_MS = 700; // sustained, clearly-louder-than-echo speech that confirms an intentional interruption (see BargeInDetector)
const VOICE_BARGE_IN_PREBUFFER_ENABLED =
  import.meta.env.VITE_VOICE_BARGE_IN_PREBUFFER === "true";
const BARGE_IN_PREBUFFER_MAX_FRAMES = 24; // 24 × 64ms ≈ 1.5s; remains off until the device echo check passes
// One PCM frame from pcm-processor.js holds 1024 samples at 16kHz. Speech time
// is accumulated as a COUNT of loud frames times this, rather than by clocking
// wall time between two timestamps: a burst of late frames then still measures
// exactly the audio it represents, and a stall in the audio thread measures as
// silence instead of inflating the turn.
const TTS_STREAM_FLUSH_MS = 650;
const TTS_STREAM_SPEAK_MIN_CHARS = 120;

function normalizeWhitespace(text: string) {
  return (text || "").replace(/\s+/g, " ").trim();
}

function trimToSentences(text: string, maxSentences: number) {
  const t = normalizeWhitespace(text);
  if (!t) return "";
  const parts = t.split(/(?<=[.!?])\s+/);
  return parts.slice(0, Math.max(1, maxSentences)).join(" ") || t;
}

function limitSpokenText(text: string) {
  const t = trimToSentences(text, TTS_MAX_SENTENCES);
  if (t.length <= TTS_MAX_CHARS) return t;
  return (
    t
      .slice(0, TTS_MAX_CHARS)
      .replace(/\s+\S*$/, "")
      .trimEnd() + "…"
  );
}

function resample(
  inputBuffer: Float32Array,
  inSampleRate: number,
  outSampleRate: number,
): Float32Array {
  if (inSampleRate === outSampleRate) return inputBuffer;
  const ratio = inSampleRate / outSampleRate;
  const newLength = Math.round(inputBuffer.length / ratio);
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIndex = i * ratio;
    const index = Math.floor(srcIndex);
    const interpolation = srcIndex - index;
    if (index + 1 < inputBuffer.length) {
      result[i] =
        inputBuffer[index] * (1 - interpolation) +
        inputBuffer[index + 1] * interpolation;
    } else {
      result[i] = inputBuffer[index];
    }
  }
  return result;
}

/** Shared look for the room's square control buttons on the dark stage. */
const roomCtrl =
  "flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white/[0.06] text-ink-100 transition-colors hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-40";

// Shows THAT a voice is active, not how loud it is: the AI's audio level is
// not measured on the client, so nothing here pretends to be a live waveform.
const VoiceWaveform = ({ isActive }: { isActive?: boolean }) => (
  <svg
    viewBox="0 0 24 14"
    fill="none"
    aria-hidden="true"
    className={cn("h-3.5 w-6 shrink-0 transition-opacity duration-300", isActive ? "opacity-100" : "opacity-30")}
  >
    <path d="M2 13a10 10 0 0 1 20 0" className={cn(isActive ? "stroke-brand-400 animate-arc-breathe" : "stroke-ink-600")} strokeWidth="1.5" strokeLinecap="round" />
    <path d="M6 13a6 6 0 0 1 12 0" className={isActive ? "stroke-brand-300" : "stroke-ink-600"} strokeWidth="1.5" strokeLinecap="round" />
    <path d="M10 13a2 2 0 0 1 4 0" className={isActive ? "stroke-spot-400" : "stroke-ink-600"} strokeWidth="2" strokeLinecap="round" />
  </svg>
);

// One identity per investor across the product (components/brand/Investor).
function getPanelistAvatar(name: string): string {
  return investorAvatarDataUrl(name);
}

// Panel-mode only: each panelist's live interest in the deal, pushed by the
// server as the session unfolds (warming | neutral | cooling | out).
const INTEREST_DOT: Record<string, string> = {
  warming: "bg-positive-500",
  cooling: "bg-spot-500",
};

const AIPanelist = ({
  name,
  role,
  isActive,
  interest,
}: {
  name: string;
  role: string;
  isActive?: boolean;
  interest?: string;
  key?: React.Key;
}) => {
  const isOut = interest === "out";
  return (
    <div
      className={cn(
        "relative flex w-full shrink-0 items-center gap-3 rounded-2xl border px-3 pb-3 pt-4 transition-colors duration-300",
        isActive ? "border-white/15 bg-white/[0.06]" : "border-transparent hover:bg-white/[0.03]",
        isOut && "opacity-60",
      )}
    >
      <VoiceArcs state={isActive ? "speaking" : "idle"} className="shrink-0">
        <InvestorAvatar name={name} size="md" active={isActive} muted={isOut} className="ring-offset-ink-950" />
      </VoiceArcs>

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-white">
          {name}
          {isOut ? (
            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-ink-300">
              Out
            </span>
          ) : (
            interest && INTEREST_DOT[interest] && (
              <span
                className={cn("h-1.5 w-1.5 shrink-0 rounded-full", INTEREST_DOT[interest])}
                title={interest === "warming" ? "Warming up" : "Cooling off"}
              >
                <span className="sr-only">{interest === "warming" ? "Warming up" : "Cooling off"}</span>
              </span>
            )
          )}
        </p>
        <p className="truncate text-xs text-ink-400">{role}</p>
      </div>

      {isActive && <span className="shrink-0 text-[11px] font-medium text-brand-300">Speaking</span>}
    </div>
  );
};

const getArchetypeLabel = (archetype: string) => {
  if (archetype?.includes("Angel")) return "Angel investor panel";
  if (archetype?.includes("Y Combinator")) return "Top Accelerator Partner panel (simulated)";
  if (archetype?.includes("Shark")) return "TV Deal Panel (simulated)";
  if (archetype?.includes("Private Equity")) return "PE diligence panel";
  if (archetype?.includes("Corporate")) return "Corporate VC panel";
  if (archetype?.includes("Family")) return "Family Office panel";
  if (archetype?.includes("Growth") || archetype?.includes("Series")) return "Growth-stage panel";
  if (archetype?.includes("Impact") || archetype?.includes("ESG")) return "ESG & Impact panel";
  if (archetype?.includes("Demo")) return "Demo review panel";
  return archetype || "Seed-stage VC panel";
};

const PERSONA_ROLE_LABELS: Record<string, { marcus: string; sarah: string; chen: string }> = {
  "Seed Stage - Venture Capital": { marcus: "Lead Partner", sarah: "Financial Analyst", chen: "Technical Partner" },
  "Angel Investor Group": { marcus: "Lead Angel", sarah: "Angel Investor", chen: "Angel Investor" },
  "Growth Stage - Venture Capital": { marcus: "Lead Partner", sarah: "Growth Analyst", chen: "Ops & Scale Partner" },
  "Shark Tank Judge": { marcus: "Lead investor", sarah: "Investor", chen: "Investor" },
  "Private Equity": { marcus: "Managing Partner", sarah: "PE Analyst", chen: "Diligence Partner" },
  "Strategic Corporate VC": { marcus: "Lead Partner", sarah: "Strategy Lead", chen: "Integration Partner" },
  "Family Office": { marcus: "Lead Advisor", sarah: "Wealth Advisor", chen: "Values Advisor" },
  "Y Combinator Partner": { marcus: "Lead reviewer", sarah: "User growth reviewer", chen: "Product reviewer" },
  "ESG & Impact Investor": { marcus: "Lead Partner", sarah: "Impact Analyst", chen: "Sustainability Partner" },
  "Demo Presentation": { marcus: "Lead Reviewer", sarah: "UX Reviewer", chen: "Technical Reviewer" },
};

const getPersonas = (archetype: string, mode: string) => {
  if (mode === "coach") {
    return [{ name: "Riley", role: "Pitch Coach" }];
  }
  const roles = PERSONA_ROLE_LABELS[archetype] || PERSONA_ROLE_LABELS["Seed Stage - Venture Capital"];
  return [
    { name: "Marcus", role: roles.marcus },
    { name: "Sarah", role: roles.sarah },
    { name: "Chen", role: roles.chen },
  ];
};

// ─── Verdict phase overlay ───────────────────────────────────────────────────
const VerdictOverlay = ({
  verdictPhase,
  verdictCountdown,
  verdictMessages,
  activeSpeakerName,
  isSpeaking,
}: {
  verdictPhase: boolean;
  verdictCountdown: number;
  verdictMessages: {
    speaker: string;
    text: string;
    verdict: "invest" | "pass" | "maybe";
  }[];
  activeSpeakerName: string;
  isSpeaking: boolean;
}) => {
  if (!verdictPhase) return null;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="stage absolute inset-0 z-90 flex flex-col items-center justify-center p-6 text-center"
    >
      <div className="mb-5">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-spot-400/30 bg-spot-400/10 px-3.5 py-1.5">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-spot-400" aria-hidden="true" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-spot-200">
            Simulated panel views
          </span>
        </div>
        <h2 className="mb-1.5 font-display text-2xl font-semibold tracking-[-0.02em] text-white md:text-3xl">
          The panel is deliberating
        </h2>
        <p className="text-sm text-ink-400" role="timer" aria-live="off">
          Closing in{" "}
          <span className="tabular font-semibold text-white">{verdictCountdown}s</span>{" "}
          after the views are in
        </p>
      </div>

      {isSpeaking && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-4 py-2" role="status">
          <VoiceWaveform isActive={true} />
          <span className="text-xs font-medium text-ink-200">
            {activeSpeakerName} is speaking…
          </span>
        </div>
      )}

      <div className="w-full max-w-lg space-y-3 max-h-64 overflow-y-auto custom-scrollbar">
        {verdictMessages.map((vm, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.15 }}
            className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5 text-left"
          >
            <InvestorAvatar name={vm.speaker} size="sm" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-sm font-semibold text-white">
                  {vm.speaker}
                </span>
                <span
                  className={cn(
                    "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full",
                    vm.verdict === "invest"
                      ? "bg-positive-500/20 text-positive-400"
                      : vm.verdict === "pass"
                        ? "bg-clay-500/20 text-clay-400"
                        : "bg-spot-500/20 text-spot-400",
                  )}
                >
                  {vm.verdict === "invest"
                    ? "Invest"
                    : vm.verdict === "pass"
                      ? "Pass"
                      : "Maybe"}
                </span>
              </div>
              <p className="text-ink-300 text-xs leading-relaxed">
                {vm.text}
              </p>
            </div>
          </motion.div>
        ))}
        {verdictMessages.length === 0 && (
          <div className="text-ink-500 dark:text-ink-400 text-xs py-4">
            Waiting for panelists…
          </div>
        )}
      </div>
    </motion.div>
  );
};
// DECK RENDERING. This is now a thin adapter over SlideDeckViewer, which shows
// ONE COMPLETE SLIDE at a time (see that file for why it works the way it does).
// Keeping the adapter means every existing call site — desktop main area,
// desktop thumbnail, mobile main area, mobile PIP — keeps its current shape and
// only gains the slide props, and there is exactly one place that decides how a
// deck is drawn. Screen-share and the empty state are unchanged.
const DeckViewer = React.memo(
  ({
    className = "",
    isCapturing = false,
    screenRef,
    deckUrl,
    pageCount = 0,
    slide = 1,
    onSlideChange,
    showControls = true,
    captureKeyboard = false,
  }: {
    className?: string;
    /** Screen-share replaces the slide surface. Omitted by preview instances,
     *  which never host the capture element. */
    isCapturing?: boolean;
    screenRef?: any;
    deckUrl?: string;
    pageCount?: number;
    slide?: number;
    onSlideChange?: (slide: number) => void;
    /** Arrows on the slide surface. Off for thumbnails/PIPs. */
    showControls?: boolean;
    /** Window-level arrow keys. Only ONE mounted viewer may claim these. */
    captureKeyboard?: boolean;
  }) => {
    const noop = React.useCallback(() => {}, []);
    return (
      <SlideDeckViewer
        className={className}
        isCapturing={isCapturing}
        screenRef={screenRef}
        url={deckUrl || ""}
        pageCount={pageCount}
        slide={slide}
        onSlideChange={onSlideChange || noop}
        showControls={showControls && !!onSlideChange}
        captureKeyboard={captureKeyboard}
      />
    );
  },
);
/**
 * Monotonic transcript-message ids.
 *
 * Ids used to be `${prefix}-${Date.now()}`, which is only unique when no two
 * messages are created within the same millisecond. Verdicts are now synthesized
 * in parallel on the server and arrive as a burst, so two panelists can land on
 * an identical key — React then treats them as the same element and one verdict
 * silently disappears from the transcript. A counter cannot collide.
 */
let messageSeq = 0;
const nextMessageId = (prefix: string) =>
  `${prefix}-${Date.now()}-${++messageSeq}`;

const getDeckDisplayUrl = (url: string) => {
  if (!url) return "";
  let parsed: URL;
  try {
    parsed = new URL(url, window.location.origin);
  } catch {
    return "";
  }
  const hostname = window.location.hostname;
  const isLocal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
    hostname.endsWith(".local");
  if (
    parsed.username ||
    parsed.password ||
    (parsed.protocol !== "https:" && !(isLocal && parsed.protocol === "http:"))
  ) return "";
  // Token-gated local files are returned as a backend-relative API URL.
  if (url.startsWith("/api/files/")) return `${API_BASE_URL}${url}`;
  return parsed.toString();
};

// ─── Stable camera viewer — lives OUTSIDE LivePitchRoom so its identity never
//     changes between renders, which would unmount/remount the <video> element
//     and cause the visible skip/crack during a pitch session. ────────────────
// Camera recording is disabled for now (we're avoiding heavy video storage), so
// this tile shows the founder's profile picture (or default avatar) instead of a
// camera feed, with a "listening" glow driven by the mic VAD signal so the user
// can see the system is hearing them. A hidden <video> keeps the ref wiring
// intact. (`stream`/`isCameraMuted` stay in the prop type for call-site
// compatibility but are intentionally unused.)
// ─── Answer-Tips coaching card ───────────────────────────────────────────────
// A read-only, presentational overlay shown over the founder's avatar box while
// the floor is theirs (AWAITING_FOUNDER). It explains the concept in the
// panelist's question and gives DIRECTION only — never a model answer. It fades
// in (quick), but is HIDDEN INSTANTLY by the parent un-mounting it the moment the
// founder starts speaking (same VAD signal that drives the glow) — there is no
// exit animation, so the hide can never lag behind the founder's voice.
const TipCard = React.memo(({ tip }: { tip: AnswerTip }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.2, ease: "easeOut" }}
    className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 overflow-y-auto bg-ink-950/88 p-4 pb-20 text-center backdrop-blur-sm custom-scrollbar md:p-6 md:pb-28"
    role="note"
    aria-label="Practice hint"
  >
    <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-spot-400/30 bg-spot-400/10 px-2.5 py-1">
      <Lightbulb size={12} className="text-spot-300" aria-hidden="true" />
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-spot-200">
        Practice hint
      </span>
    </div>
    <h4 className="shrink-0 font-display text-base font-semibold leading-tight text-white md:text-xl">
      {tip.term}
    </h4>
    <p className="max-w-sm text-xs leading-relaxed text-ink-300 md:text-sm">
      {tip.definition}
    </p>
    <div className="mt-1 max-w-sm border-t border-white/10 pt-3">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-300">
        How to answer
      </p>
      <p className="text-xs font-medium leading-relaxed text-white/90 md:text-sm">
        {tip.tip}
      </p>
    </div>
  </motion.div>
));
TipCard.displayName = "TipCard";

const CameraViewer = React.memo(
  ({
    videoRef,
    isPitching,
    avatarUrl,
    userName,
    isUserSpeaking = false,
    className = "",
  }: {
    videoRef: (el: HTMLVideoElement | null) => void;
    stream: MediaStream | null;
    isCameraMuted: boolean;
    isPitching: boolean;
    avatarUrl?: string;
    userName?: string;
    isUserSpeaking?: boolean;
    className?: string;
  }) => (
    <div
      className={cn(
        "relative flex h-full w-full items-center justify-center overflow-hidden bg-ink-950",
        className,
      )}
    >
      <video ref={videoRef} autoPlay muted playsInline className="opacity-0 absolute pointer-events-none w-0 h-0" />
      <ArcField rings={6} tone="light" spotlight={false} className="absolute bottom-0 left-1/2 w-[120%] max-w-none -translate-x-1/2 opacity-[0.07]" />
      <div className="relative flex flex-col items-center justify-center gap-4">
        {/* The founder's own voice, in the spotlight colour. Driven by the mic
            voice-activity signal: arcs open while you are heard. */}
        <VoiceArcs state={isUserSpeaking ? "speaking" : isPitching ? "listening" : "idle"} tone="spot">
          <UserAvatar
            name={userName}
            avatarUrl={avatarUrl}
            className={cn(
              "relative h-24 w-24 border-4 text-3xl transition-colors duration-200 md:h-28 md:w-28 md:text-4xl",
              isUserSpeaking ? "border-spot-400" : "border-white/10",
            )}
          />
        </VoiceArcs>
        <span
          className={cn(
            "text-sm font-medium transition-colors",
            isUserSpeaking ? "text-spot-200" : "text-ink-400",
          )}
        >
          {isUserSpeaking ? "We can hear you" : userName || "You"}
        </span>
      </div>
      {isPitching && (
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-clay-400" aria-hidden="true" />
          Live
        </div>
      )}
    </div>
  ),
);
CameraViewer.displayName = "CameraViewer";

const RESUME_KEY = "pn_activeSession";

type ResumeRecord = {
  v: number;
  endsAt: number;
  startedAt: number;
  messages: any[];
  mode: string | null;
};

// Reads the in-progress session snapshot saved to sessionStorage. sessionStorage
// is per-tab and cleared by the browser when the tab closes, so a refresh keeps
// it (we resume) while a real close drops it (the session is abandoned).
function readResumeRecord(): ResumeRecord | null {
  try {
    const raw = sessionStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    const rec = JSON.parse(raw);
    if (!rec || typeof rec.endsAt !== "number") return null;
    return rec as ResumeRecord;
  } catch {
    return null;
  }
}

export default function LivePitchRoom() {
  const location = useLocation();
  const navigate = useNavigate();

  const [pitchConfig, setPitchConfig] = useState(() => {
    if (location.state?.pitchConfig) {
      sessionStorage.setItem(
        "pitchConfig",
        JSON.stringify(location.state.pitchConfig),
      );
      return location.state.pitchConfig;
    }
    const saved = sessionStorage.getItem("pitchConfig");
    return saved ? JSON.parse(saved) : null;
  });

  const { stream, streamRef, startStream, stopStream } = useMediaRecorder();
  const { socket, isConnected } = useSocketContext();
  const { isCapturing, startCapture, stopCapture, screenStream } =
    useScreenCapture(() => {});
  const { user, authFetch } = useAuth();
  const { showUpgrade } = useUpgrade();
  // Reloaded after a session so a credit balance (minutes used and returned) is current.
  const { refresh: refreshBilling } = useBilling();
  const canScreenShare =
    typeof navigator?.mediaDevices?.getDisplayMedia === "function";

  // ── Deck display URL (Item A: private-bucket access) ────────────────────
  // The media bucket is private, so the deck's stored file_url (a bare object
  // path for new uploads) is NOT directly renderable.
  // Resolve a short-lived signed URL from the server once per selected deck and
  // feed that to every deck consumer. A signing failure leaves the viewer blank
  // rather than navigating an arbitrary legacy URL from a database row.
  const [deckDisplayUrl, setDeckDisplayUrl] = useState<string>("");
  // Number of pages in the deck, measured server-side from the document itself
  // (decks.page_count). This is what makes "Slide 4 of 12" real rather than a
  // frontend guess — and it is the SAME number the AI's deck context is built
  // from, so the founder's slide 4 and the panel's slide 4 are one page.
  const [deckPageCount, setDeckPageCount] = useState(0);
  const deckId = pitchConfig?.selectedDeck?.id;

  useEffect(() => {
    let cancelled = false;
    const selectedDeck = pitchConfig?.selectedDeck;
    if (!selectedDeck?.file_url) {
      setDeckDisplayUrl("");
      setDeckPageCount(0);
      return;
    }
    if (!selectedDeck.id) {
      setDeckDisplayUrl("");
      setDeckPageCount(0);
      return;
    }
    authFetch(`/api/decks/${selectedDeck.id}/signed-url`)
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) throw new Error(`signed-url ${res.status}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        setDeckDisplayUrl(getDeckDisplayUrl(data?.url || ""));
        // Absent/zero means the server could not measure the document. The
        // viewer then renders the deck plainly instead of inventing slides.
        const pages = Number(data?.pageCount);
        setDeckPageCount(Number.isFinite(pages) && pages > 0 ? pages : 0);
      })
      .catch(() => {
        if (!cancelled) {
          setDeckDisplayUrl("");
          setDeckPageCount(0);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckId]);

  // Final URL used by every deck consumer is always server-issued.
  const resolvedDeckUrl = deckDisplayUrl;

  const [roomState, setRoomState] = useState<
    "waiting" | "countdown" | "live" | "resume"
  >(() => {
    const rec = readResumeRecord();
    return rec && rec.endsAt > Date.now() ? "resume" : "waiting";
  });
  const [countdown, setCountdown] = useState(3);
  const [timeLeft, setTimeLeft] = useState(() => {
    const resumeRec = readResumeRecord();
    if (resumeRec && resumeRec.endsAt > Date.now()) {
      return Math.max(1, Math.round((resumeRec.endsAt - Date.now()) / 1000));
    }
    if (location.state?.pitchConfig) {
      return (location.state.pitchConfig.duration || 15) * 60;
    }
    const saved = sessionStorage.getItem("pitchConfig");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return (parsed.duration || 15) * 60;
      } catch (e) {}
    }
    return 15 * 60;
  });
  const [serverTimeUp, setServerTimeUp] = useState(false);
  const [timerGraceGranted, setTimerGraceGranted] = useState(false);
  const [timerGraceSecondsLeft, setTimerGraceSecondsLeft] = useState<number | null>(null);
  const [timerGraceTotalSeconds, setTimerGraceTotalSeconds] = useState(0);
  const timerGraceEndsAtRef = useRef<number | null>(null);

  // Live per-panelist interest (panel mode only), pushed by the server.
  const [panelInterest, setPanelInterest] = useState<Record<string, string>>(
    {},
  );

  const [mainView, setMainView] = useState<"slide" | "camera">("slide");

  // ── Deck slide position (req 5/6/10) ───────────────────────────────────────
  // One source of truth for "which slide is on screen", so the main view, the
  // thumbnail and the server all agree. 1-based, clamped by the viewer.
  const [currentSlide, setCurrentSlide] = useState(1);
  // Reset to slide 1 whenever a different deck loads.
  useEffect(() => {
    setCurrentSlide(1);
  }, [deckId]);
  // True only when the deck is a real multi-page document the server measured.
  const deckIsPaginated = canPaginateDeck(resolvedDeckUrl, deckPageCount);

  // ── Deck panel visibility (req 8) ──────────────────────────────────────────
  // Hiding the deck gives the freed space to the conversation: the main area
  // shows the founder/panel view and the transcript grows to fill the rest of
  // the column, so nothing is left blank.
  const [isDeckHidden, setIsDeckHidden] = useState(false);
  // With the deck hidden there is nothing to swap TO, so the main view is pinned
  // to the camera side without destroying the founder's swap preference.
  const effectiveMainView: "slide" | "camera" = isDeckHidden
    ? "camera"
    : mainView;

  // ── Full-screen presentation mode (req 9) ──────────────────────────────────
  // Shows only the main session view, the AI panel and the swap control. The
  // live session monitor, data chart, chat box and transcript are hidden.
  const [isFullscreen, setIsFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const toggleFullscreen = useCallback(() => {
    const el = rootRef.current;
    // Track the real document state, not our own intent — the user can leave
    // native full-screen with Escape or the OS, and the layout must follow.
    if (!document.fullscreenElement) {
      el?.requestFullscreen?.().catch(() => {
        // Native full-screen refused (permissions, unsupported). Still switch to
        // the focused layout — that is the part the founder actually asked for.
        setIsFullscreen(true);
      });
    } else {
      document.exitFullscreen?.().catch(() => setIsFullscreen(false));
    }
  }, []);

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const [chatInput, setChatInput] = useState("");
  const chatInputRef = useRef("");
  const [activeSpeakerName, setActiveSpeakerName] = useState("");
  const [isPitching, setIsPitching] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const isSpeakingRef = useRef(false);
  // Which panel turns were cut (barge-in, End, a server stop): their late
  // audio chunks are dropped, and ONLY theirs. Every audio chunk carries the
  // server's turn id (lib/voiceTurns.ts). A single "barged in" flag used to
  // stay set past the end of the interrupted turn and swallow the next
  // question entirely when the founder spoke over the tail of the previous one.
  const turnGateRef = useRef(new TurnAudioGate());
  // Tells the server when a turn has finished PLAYING (playback_done), so the
  // floor passes to the founder at the right moment.
  const playbackRef = useRef(new PlaybackTracker());
  // An interruption must be louder than the panel's own voice leaking back.
  const bargeInDetectorRef = useRef(new BargeInDetector({ ...DEFAULT_BARGE_IN, minMs: VAD_BARGE_IN_MS }));
  // Debounced "founder speaking / quiet" for the server's end-of-turn timing.
  const vadReporterRef = useRef(new VadReporter());
  // The server's view of the floor (its conversation orchestrator). Null on a
  // server that does not send it; the room then infers from local signals.
  const [conversation, setConversation] = useState<ConversationSnapshot | null>(null);
  // True for the WHOLE panelist turn — from the first audio chunk until the
  // turn's clean boundary (turn_complete / turn_aborted / error). A turn is
  // spoken as several back-to-back sentences, each its own TTS round-trip, so
  // `isSpeaking` briefly drops to false in the gaps between sentences. We must
  // NOT reopen the mic-to-server STT stream during those gaps, or ambient
  // noise/breathing gets transcribed mid-turn and the server treats it as a
  // barge-in, cutting the panelist off. This flag holds the echo guard closed
  // across the gaps; intentional barge-in still works via the RMS/VAD path.
  const aiTurnActiveRef = useRef(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const pulseTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastAiSpeakingEndedTimeRef = useRef(0);
  const setSpeakingState = useCallback((val: boolean) => {
    setIsSpeaking(val);
    isSpeakingRef.current = val;
    if (!val) {
      lastAiSpeakingEndedTimeRef.current = Date.now();
    }
  }, []);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraMuted, setIsCameraMuted] = useState(false);

  // ── Mute is purely LOCAL (req 11) ──────────────────────────────────────────
  // Muting disables the mic track and the two upstream paths (PCM frames and the
  // STT stream) already bail on `isMicMuted`, so no muted audio reaches the AI.
  // Nothing about the mute is ever SENT: there is no "founder muted" message in
  // the protocol, and the panel must not change its behaviour because of it — it
  // simply hears silence, exactly as if the founder had stopped talking.
  //
  // The cost of that is a founder who forgets they are muted and gets no reply,
  // so after ~10s of a muted mic we tell them. (The timer effect lives further
  // down, next to the verdict state it depends on.)
  const [showUnmuteHint, setShowUnmuteHint] = useState(false);

  // ── Answer-Tips coaching layer (read-only, additive visual overlay) ────────
  // Gated behind a toggle (default ON). When OFF the avatar box behaves exactly
  // as before. This layer only OBSERVES existing conversation state — it never
  // feeds back into the panel, audio, or scoring.
  const [coachingTipsEnabled, setCoachingTipsEnabled] = useState(
    () => typeof pitchConfig?.tipsEnabled === "boolean"
      ? pitchConfig.tipsEnabled
      : (typeof window !== "undefined"
        ? window.localStorage?.getItem("pn_coaching_tips")
        : null) !== "off",
  );
  const [currentTip, setCurrentTip] = useState<AnswerTip | null>(null);
  // Latest AI-generated tip for the current question (server `answer_tip`). Held
  // in a ref so the socket handler can stash it the instant it arrives (often
  // while the panel is still speaking) and `turn_complete` can prefer it over the
  // local keyword card. Null = no AI tip yet → fall back to matchAnswerTip().
  const pendingAiTipRef = useRef<AnswerTip | null>(null);
  // True from a question's turn_complete until the founder (or the panel) speaks
  // again. Combined with the live VAD signal to decide whether the card shows.
  const [awaitingFounderTip, setAwaitingFounderTip] = useState(false);
  // Mirror of awaitingFounderTip for the socket handler (avoids a stale closure
  // when deciding whether a late-arriving AI tip should upgrade the live card).
  const awaitingFounderTipRef = useRef(false);
  useEffect(() => {
    awaitingFounderTipRef.current = awaitingFounderTip;
  }, [awaitingFounderTip]);

  // ── Hint visibility is SEPARATE from hint availability (req 12) ─────────────
  //
  // The bug this fixes: the card's visibility was derived entirely from
  // `awaitingFounderTip`, which is a one-shot flag — set at a question's
  // turn_complete and cleared the moment the founder starts speaking. So once the
  // founder had spoken, clicking the hint button did nothing at all until the NEXT
  // question, and the button read as broken. Worse, the next turn_complete would
  // build a fresh card, so a founder who toggled the button off and on could come
  // back to a DIFFERENT hint than the one they were reading.
  //
  // Now `currentTip` is the hint for the current question and it STAYS until a new
  // question replaces it, while this override records what the founder asked for:
  //   null  → follow the automatic behaviour (show between questions, hide while
  //           either side is speaking) — unchanged from before
  //   true  → founder pressed the button to see the hint: keep it up
  //   false → founder pressed the button to dismiss it: keep it down
  // The override resets to null when a NEW hint arrives, so the automatic rhythm
  // resumes on the next question. Toggling never re-requests or re-derives a hint,
  // which is what guarantees the founder gets the same card back.
  const [tipVisibilityOverride, setTipVisibilityOverride] = useState<
    boolean | null
  >(null);

  /**
   * The hint button — show / hide / show / hide, any number of times.
   *
   * The press is resolved against what is EFFECTIVELY visible right now (the
   * override if the founder has one, otherwise the saved preference), so the
   * button always does the opposite of what the founder currently sees. The new
   * value is persisted as the default too, which is what keeps "exam mode" (hints
   * off) sticky across sessions the way it was before.
   */
  const toggleTipVisibility = useCallback(() => {
    setTipVisibilityOverride((prev) => {
      const next = !(prev === null ? coachingTipsEnabled : prev);
      setCoachingTipsEnabled(next);
      try {
        window.localStorage?.setItem("pn_coaching_tips", next ? "on" : "off");
      } catch {}
      return next;
    });
  }, [coachingTipsEnabled]);

  /**
   * A hint always exists to show. Before the panel has asked anything there is no
   * question-specific card, so the button would otherwise appear dead on the first
   * press — the generic card is a better answer than nothing happening.
   */
  const fallbackTip = React.useMemo(() => matchAnswerTip(undefined), []);


  const [messages, setMessages] = useState<
    {
      id: string;
      text: string;
      type: "user" | "ai";
      speaker?: string;
      inputMethod?: "voice" | "chat";
      /**
       * Seconds of speech the VAD measured for this turn, or absent when it was
       * not measured (a typed answer, or a client that does not time audio).
       * Travelling on the transcript is what lets the server compute speaking
       * pace from real timing instead of leaving it permanently unknown — see
       * backend/src/utils/deliveryMetrics.ts.
       */
      speakSeconds?: number;
    }[]
  >(() => {
    const rec = readResumeRecord();
    return rec && rec.endsAt > Date.now() && Array.isArray(rec.messages)
      ? rec.messages
      : [];
  });
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // ── Level A session resume (survive accidental refresh) ────────────────────
  const sessionEndsAtRef = useRef<number>(0);
  const isResumeRef = useRef(false);
  const didInitResumeRef = useRef(false);

  const persistActiveSession = useCallback(() => {
    if (!sessionEndsAtRef.current) return;
    try {
      sessionStorage.setItem(
        RESUME_KEY,
        JSON.stringify({
          v: 1,
          endsAt: sessionEndsAtRef.current,
          startedAt: pitchStartTimeRef.current,
          messages: messagesRef.current,
          mode: pitchConfig?.mode || null,
        }),
      );
    } catch {}
  }, [pitchConfig?.mode]);

  // Restore an in-progress session after a refresh. roomState/timeLeft/messages
  // are already rehydrated by the lazy initializers above; here we restore the
  // refs and flag the socket handshake so it resumes instead of greeting.
  useEffect(() => {
    if (didInitResumeRef.current) return;
    didInitResumeRef.current = true;
    const rec = readResumeRecord();
    if (!rec) return;
    if (rec.endsAt <= Date.now() || !pitchConfig) {
      try {
        sessionStorage.removeItem(RESUME_KEY);
      } catch {}
      setRoomState((s) => (s === "resume" ? "waiting" : s));
      return;
    }
    pitchStartTimeRef.current = rec.startedAt || Date.now();
    sessionEndsAtRef.current = rec.endsAt;
    isResumeRef.current = true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the resume snapshot fresh as the transcript grows.
  useEffect(() => {
    if (!isPitching) return;
    persistActiveSession();
  }, [messages, isPitching, persistActiveSession]);

  // Once the founder starts answering (VAD glow), retire the tip so it doesn't
  // flash back during a mid-answer pause — it returns only on the NEXT question's
  // turn_complete. NOTE: we deliberately do NOT clear on `isSpeaking`. While the
  // panel speaks the card is already hidden by the `!isSpeaking` term in
  // `showCoachingTip`; clearing here would let a trailing/duplicate audio chunk
  // permanently kill an awaiting tip so it never reappears.
  useEffect(() => {
    if (isUserSpeaking) setAwaitingFounderTip(false);
  }, [isUserSpeaking]);

  // Diagnostics for the coaching layer. OFF by default — enable in the console
  // with `localStorage.setItem("pn_tips_debug","1")` then reload to see why a
  // card is/!isn't showing.
  const tipsDebug =
    typeof window !== "undefined" &&
    window.localStorage?.getItem("pn_tips_debug") === "1";
  useEffect(() => {
    if (!tipsDebug) return;
    console.log("[tips]", {
      coachingTipsEnabled,
      awaitingFounderTip,
      tip: currentTip?.term ?? null,
      isUserSpeaking,
      isSpeaking,
      isPitching,
    });
  }, [
    tipsDebug,
    coachingTipsEnabled,
    awaitingFounderTip,
    currentTip,
    isUserSpeaking,
    isSpeaking,
    isPitching,
  ]);
  const [isEvaluatingPitch, setIsEvaluatingPitch] = useState(false);
  const [isConcluding, setIsConcluding] = useState(false);
  const [isTurnComplete, setIsTurnComplete] = useState(false);
  const turnStartedRef = useRef(true);
  const [loadingStatus, setLoadingStatus] = useState(
    "Panel is grading your pitch...",
  );
  const sentReadyForSocketRef = useRef<WebSocket | null>(null);
  const sessionLockedRef = useRef(false);

  // ── Verdict phase state ──────────────────────────────────────────────────
  const [verdictPhase, setVerdictPhase] = useState(false);
  // Current values for the socket handler, which is not re-created on every
  // state change (reading the state there saw an old value).
  const verdictPhaseRef = useRef(false);
  const isConcludingRef = useRef(false);
  useEffect(() => {
    verdictPhaseRef.current = verdictPhase;
    isConcludingRef.current = isConcluding;
  }, [verdictPhase, isConcluding]);
  const [verdictCountdown, setVerdictCountdown] = useState(120);
  const [verdictMessages, setVerdictMessages] = useState<
    { speaker: string; text: string; verdict: "invest" | "pass" | "maybe" }[]
  >([]);
  const [verdictPreliminary, setVerdictPreliminary] = useState(false);
  const [preliminaryVerdictText, setPreliminaryVerdictText] = useState("");
  const verdictCountdownRef = useRef<NodeJS.Timeout | null>(null);
  const verdictMaxTimerRef = useRef<NodeJS.Timeout | null>(null);
  // Time-up safety net: when the clock hits 0 while a panelist is mid-turn we let
  // that turn finish (no silent cutoff), but if it hasn't ended within a few
  // seconds we force the close so time-up can never hang. Cleared by the terminal
  // transitions (triggerVerdictPhase / handleEndSession).
  const timeUpGraceRef = useRef<NodeJS.Timeout | null>(null);
  // Set by the server's time_up when a Free session reaches its 4 minutes:
  // the room then closes straight away (no verdict round) and shows the plans.
  const freeSessionEndRef = useRef<{ used: number | null; limit: number | null } | null>(null);
  const verdictCompleteReceivedRef = useRef(false);
  // ────────────────────────────────────────────────────────────────────────

  const [userData, setUserData] = useState<{
    name: string;
    email?: string;
    bio?: string;
    avatarUrl?: string;
  }>({
    name: "Founder",
  });

  const [activeMobileTab, setActiveMobileTab] = useState<
    "room" | "panelists" | "vitals"
  >("room");

  // ── "Unmute to speak." after ~10s of a muted mic (req 11) ──────────────────
  // Declared here rather than beside `isMicMuted` because it reads verdictPhase.
  // Any speech we detect resets it, so the hint only ever appears when the
  // founder is genuinely inaudible to the panel.
  useEffect(() => {
    if (!isPitching || !isMicMuted || verdictPhase) {
      setShowUnmuteHint(false);
      return;
    }
    setShowUnmuteHint(false);
    const timer = setTimeout(() => setShowUnmuteHint(true), 10_000);
    return () => clearTimeout(timer);
  }, [isPitching, isMicMuted, verdictPhase]);

  // ── Tell the server which slide the founder is presenting (req 6) ──────────
  // The backend already infers a slide from what the founder SAYS; this reports
  // what they are actually LOOKING AT, which the server prefers when present. It
  // is an additive message: an older server ignores an unknown type, so nothing
  // breaks if the two sides are deployed out of step.
  const lastSentSlideRef = useRef<number | null>(null);
  useEffect(() => {
    if (!socket || !isConnected || !isPitching) return;
    if (!deckIsPaginated) return;
    if (lastSentSlideRef.current === currentSlide) return;
    lastSentSlideRef.current = currentSlide;
    try {
      socket.send(
        JSON.stringify({
          type: "deck_slide",
          slide: currentSlide,
          total: deckPageCount,
        }),
      );
    } catch {
      // A closing socket must never break slide navigation.
      lastSentSlideRef.current = null;
    }
  }, [socket, isConnected, isPitching, currentSlide, deckPageCount, deckIsPaginated]);

  // ── Attempt state for this pitch (reqs 13/16/17) ───────────────────────────
  // Display only. The server is the authority — it re-derives the count from the
  // session chain and refuses a 6th attempt at the socket handshake regardless of
  // anything this component believes.
  const [attemptState, setAttemptState] = useState<{
    attemptsUsed: number;
    attemptsRemaining: number;
    maxAttempts: number;
    canStartNewAttempt: boolean;
  } | null>(null);
  const parentSessionIdForAttempts =
    (pitchConfig as any)?.parentSessionId ?? (pitchConfig as any)?.sessionId ?? null;
  useEffect(() => {
    let cancelled = false;
    if (!parentSessionIdForAttempts) {
      setAttemptState(null);
      return;
    }
    authFetch(`/api/sessions/${parentSessionIdForAttempts}/attempts`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`attempts ${res.status}`);
        const data = await res.json().catch(() => null);
        if (cancelled || !data) return;
        setAttemptState({
          attemptsUsed: Number(data.attemptsUsed) || 0,
          attemptsRemaining: Number(data.attemptsRemaining) || 0,
          maxAttempts: Number(data.maxAttempts) || 5,
          canStartNewAttempt: !!data.canStartNewAttempt,
        });
      })
      .catch(() => {
        // Non-fatal: the badge just doesn't render. The gate is server-side.
        if (!cancelled) setAttemptState(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parentSessionIdForAttempts]);

  // `attemptsUsed` counts COMPLETED attempts (a session row is only written when
  // a pitch ends), so the one being pitched right now is the next one up. A brand
  // new pitch has no parent and is therefore attempt 1.
  const liveAttemptMax = attemptState?.maxAttempts ?? 5;
  const liveAttemptNumber = attemptState
    ? Math.min(attemptState.attemptsUsed + 1, liveAttemptMax)
    : 1;

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const screenRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    chatInputRef.current = chatInput;
  }, [chatInput]);

  // ── Heartbeat Interval ───────────────────────────────────────────────────
  useEffect(() => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const interval = setInterval(() => {
      // If the user has typed anything, or the microphone thinks they are speaking, send a heartbeat
      if (
        chatInputRef.current.trim().length > 0 ||
        (isCapturing && !isMicMuted)
      ) {
        socket.send(JSON.stringify({ type: "heartbeat" }));
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [socket, isCapturing, isMicMuted]);
  // ────────────────────────────────────────────────────────────────────────

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const desktopScrollRef = useRef<HTMLDivElement>(null);
  const mobileEmbeddedScrollRef = useRef<HTMLDivElement>(null);
  const mobileFullScrollRef = useRef<HTMLDivElement>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef(0);
  const wakeLockRef = useRef<any>(null);
  const fallbackTimerRef = useRef<NodeJS.Timeout | null>(null);
  const statusIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const pitchStartTimeRef = useRef<number>(0);

  const ttsStreamBufferRef = useRef<string>("");
  const ttsStreamFlushTimerRef = useRef<number | null>(null);
  const ttsDidStreamSpeakRef = useRef(false);
  const isAiStreamingRef = useRef(false);
  const preferredVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const uploadPromiseRef = useRef<Promise<any> | null>(null);
  const savedSessionIdRef = useRef<string | number | null>(null);
  const pendingRecordingRef = useRef<string | null>(null);
  const attachingRecordingRef = useRef(false);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const pendingTimeoutsRef = useRef<number[]>([]);

  const attachPendingRecording = useCallback(async () => {
    const sessionId = savedSessionIdRef.current;
    const recording = pendingRecordingRef.current;
    if (!sessionId || !recording || attachingRecordingRef.current) return;
    attachingRecordingRef.current = true;
    try {
      const response = await authFetch(`/api/sessions/${sessionId}/recording`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recording }),
        keepalive: true,
      });
      if (response.ok) pendingRecordingRef.current = null;
      else console.error("Audio recording could not be attached:", response.status);
    } catch (error) {
      console.error("Audio recording attach failed:", error);
    } finally {
      attachingRecordingRef.current = false;
    }
  }, [authFetch]);

  // ── Audio streaming pipeline refs ──────────────────────────────────────
  const audioStreamContextRef = useRef<AudioContext | null>(null);
  const audioStreamProcessorRef = useRef<AudioWorkletNode | null>(null);
  const audioStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const userSpeakingStartRef = useRef<number | null>(null);
  // Adaptive VAD state (see VAD_* constants and the worklet handler below)
  const noiseFloorSamplesRef = useRef<number[]>([]);
  const vadThresholdRef = useRef<number>(VAD_MIN_THRESHOLD);
  const vadCalibratedRef = useRef(false);
  const vadLoudFrameCountRef = useRef(0);
  // Drives the "listening" glow on the user's avatar. Tracked via refs so we
  // only call setState on transitions, not on every audio frame.
  const lastLoudFrameRef = useRef(0);
  const userSpeakingUiRef = useRef(false);
  // ──────────────────────────────────────────────────────────────────────

  // ── Keep the screen awake while in the live pitch room ──────────────────
  // Pitching is hands-free (the founder is talking, not tapping), so the phone
  // would otherwise dim/lock mid-pitch. The Screen Wake Lock API holds the
  // display on. The OS auto-releases the lock when the tab is backgrounded, so
  // we re-acquire on visibilitychange. Scoped to this component only — it is
  // released on unmount, so no other screen is affected. No-ops where the API
  // is unsupported (older iOS, etc.).
  useEffect(() => {
    let cancelled = false;
    const nav = navigator as any;
    if (!nav?.wakeLock?.request) return;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        if (wakeLockRef.current) return;
        const lock = await nav.wakeLock.request("screen");
        if (cancelled) {
          lock.release().catch(() => {});
          return;
        }
        wakeLockRef.current = lock;
        lock.addEventListener?.("release", () => {
          // Cleared by the OS (e.g. tab hidden); allow re-acquiring later.
          if (wakeLockRef.current === lock) wakeLockRef.current = null;
        });
      } catch {
        // Permission/feature unavailable — silently fall back to default behavior.
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") acquire();
    };

    acquire();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      const lock = wakeLockRef.current;
      wakeLockRef.current = null;
      if (lock) lock.release?.().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const pickVoice = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      const isEn = (v: SpeechSynthesisVoice) =>
        (v.lang || "").toLowerCase().startsWith("en");
      preferredVoiceRef.current =
        voices.find((v) => isEn(v) && /google/i.test(v.name)) ||
        voices.find((v) => v.lang.toLowerCase() === TTS_LANG.toLowerCase()) ||
        voices.find(isEn) ||
        null;
    };
    pickVoice();
    window.speechSynthesis.onvoiceschanged = pickVoice;
    return () => {
      try {
        window.speechSynthesis.onvoiceschanged = null;
      } catch {}
    };
  }, []);

  useEffect(() => {
    const resumeAudio = async () => {
      if (
        audioContextRef.current &&
        audioContextRef.current.state === "suspended"
      ) {
        try {
          await audioContextRef.current.resume();
        } catch (e) {
          console.error("Audio Context resume failed:", e);
        }
      }
    };
    window.addEventListener("click", resumeAudio);
    window.addEventListener("touchstart", resumeAudio);
    return () => {
      window.removeEventListener("click", resumeAudio);
      window.removeEventListener("touchstart", resumeAudio);
    };
  }, []);

  useEffect(() => {
    const storedUser = getStoredUser();
    if (storedUser) {
      try {
        setUserData(JSON.parse(storedUser));
      } catch (e) {}
    }
  }, []);

  // const streamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    screenStreamRef.current = screenStream;
  }, [screenStream]);

  useEffect(() => {
    return () => {
      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
        }
        if (screenStreamRef.current) {
          screenStreamRef.current.getTracks().forEach((track) => track.stop());
        }
        stopStream();
        stopCapture();
        if (audioContextRef.current) {
          audioContextRef.current.close().catch(() => {});
          audioContextRef.current = null;
        }
        activeSourcesRef.current.forEach((src) => {
          try {
            src.stop();
          } catch (e) {}
        });
        activeSourcesRef.current = [];
        pendingTimeoutsRef.current.forEach((t) => clearTimeout(t));
        pendingTimeoutsRef.current = [];
        if (typeof window !== "undefined" && window.speechSynthesis) {
          window.speechSynthesis.cancel();
        }
        if (verdictCountdownRef.current)
          clearInterval(verdictCountdownRef.current);
        if (verdictMaxTimerRef.current)
          clearTimeout(verdictMaxTimerRef.current);
        // Cleanup audio capture pipeline
        if (audioStreamProcessorRef.current) {
          try {
            audioStreamProcessorRef.current.disconnect();
          } catch {}
          audioStreamProcessorRef.current = null;
        }
        if (audioStreamSourceRef.current) {
          try {
            audioStreamSourceRef.current.disconnect();
          } catch {}
          audioStreamSourceRef.current = null;
        }
        if (audioStreamContextRef.current) {
          try {
            audioStreamContextRef.current.close();
          } catch {}
          audioStreamContextRef.current = null;
        }
      } catch (e) {}
    };
  }, [stopStream, stopCapture]);

  useEffect(() => {
    if (desktopScrollRef.current) {
      desktopScrollRef.current.scrollTop =
        desktopScrollRef.current.scrollHeight;
    }
    if (mobileEmbeddedScrollRef.current) {
      mobileEmbeddedScrollRef.current.scrollTop =
        mobileEmbeddedScrollRef.current.scrollHeight;
    }
    if (mobileFullScrollRef.current) {
      mobileFullScrollRef.current.scrollTop =
        mobileFullScrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (!isPitching || isEvaluatingPitch || isConcluding || verdictPhase)
      return;
    if (timeLeft <= 0) {
      // The browser clock may reach zero before the server's skew window and
      // any explicitly granted speech grace have finished. Wait for the server
      // signal before ending; the bounded fallback below covers old servers or
      // a lost control message.
      if (!serverTimeUp) return;
      // A Free session closes at its limit: no verdict round, which would run
      // past the 4 minutes. The panel stops, the short report is prepared, and
      // the plans are offered on top of it.
      if (freeSessionEndRef.current) {
        if (isSpeakingRef.current || activeSourcesRef.current.length > 0) {
          turnGateRef.current.cut();
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "interrupt", turnId: turnGateRef.current.heardTurn }));
          }
        }
        handleEndSession();
        showUpgrade("free_ended", freeSessionEndRef.current);
        return;
      }
      // Time's up. Don't slam into the verdict phase on top of a panelist who is
      // still mid-turn — that overlapped the closing with an in-flight response
      // (the reported bug). Instead: start the evaluation now, mark the session
      // as concluding, and let any in-flight turn FINISH cleanly (no silent
      // cutoff). The `isConcluding && isTurnComplete && !isSpeaking` effect below
      // then transitions to verdicts/close once the panel stops speaking — the
      // same clean boundary the manual/voice End paths use. If nothing is
      // speaking right now, transition immediately.
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: "prepare_evaluation",
          }),
        );
      }
      setIsConcluding(true);
      const turnInFlight =
        isSpeakingRef.current || activeSourcesRef.current.length > 0;
      if (!turnInFlight) {
        if (pitchConfig?.mode === "panel") {
          triggerVerdictPhase();
        } else {
          handleEndSession();
        }
      } else {
        // Let the current turn land, but bound the wait so a stalled turn can't
        // hang the close. If it hasn't finished in time, cut over cleanly.
        if (timeUpGraceRef.current) clearTimeout(timeUpGraceRef.current);
        timeUpGraceRef.current = setTimeout(() => {
          if (
            isSpeakingRef.current ||
            activeSourcesRef.current.length > 0
          ) {
            turnGateRef.current.cut();
            stopAiAudio();
            if (socket && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: "interrupt", turnId: turnGateRef.current.heardTurn }));
            }
          }
          if (pitchConfig?.mode === "panel") {
            triggerVerdictPhase();
          } else {
            handleEndSession();
          }
        }, 9000);
      }
      return;
    }
    const timer = setInterval(() => setTimeLeft((prev) => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [isPitching, timeLeft, serverTimeUp, isEvaluatingPitch, isConcluding, verdictPhase]);

  useEffect(() => {
    if (!isPitching || timeLeft > 0 || serverTimeUp || timerGraceGranted) return;
    const fallback = window.setTimeout(() => setServerTimeUp(true), 12_000);
    return () => window.clearTimeout(fallback);
  }, [isPitching, timeLeft, serverTimeUp, timerGraceGranted]);

  useEffect(() => {
    if (!timerGraceGranted || serverTimeUp) return;
    const update = () => {
      const endsAt = timerGraceEndsAtRef.current;
      if (endsAt !== null) setTimerGraceSecondsLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    };
    update();
    const interval = window.setInterval(update, 250);
    const fallbackMs = Math.max(0, (timerGraceEndsAtRef.current ?? Date.now()) - Date.now()) + 8_000;
    const fallback = window.setTimeout(() => setServerTimeUp(true), fallbackMs);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(fallback);
    };
  }, [timerGraceGranted, serverTimeUp]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const stopTts = useCallback(() => {
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {}
    ttsStreamBufferRef.current = "";
    ttsDidStreamSpeakRef.current = false;
    isAiStreamingRef.current = false;
    if (ttsStreamFlushTimerRef.current) {
      window.clearTimeout(ttsStreamFlushTimerRef.current);
      ttsStreamFlushTimerRef.current = null;
    }
  }, []);

  const speakShort = useCallback((rawText: string) => {
    // Disabled to prevent double-voice bug and clash with server-streamed Azure TTS audio
    return;
  }, []);

  const flushTtsStreamBuffer = useCallback((): boolean => {
    const segment = normalizeWhitespace(ttsStreamBufferRef.current);
    if (!segment) return false;
    ttsStreamBufferRef.current = "";
    ttsDidStreamSpeakRef.current = true;
    speakShort(segment);
    return true;
  }, [speakShort]);

  const handleStartClick = async () => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (
          window.AudioContext || (window as any).webkitAudioContext
        )();
      }
      if (audioContextRef.current.state === "suspended") {
        await audioContextRef.current.resume();
      }
    } catch (e) {
      console.error("Audio Context Unlock Failed:", e);
    }
    setRoomState("countdown");
  };

  // Resume after a refresh: re-unlock the audio context (needs this user
  // gesture per browser autoplay policy), re-sync the clock against the saved
  // absolute end time, and continue the live session without restarting.
  const handleResumeClick = async () => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new (
          window.AudioContext || (window as any).webkitAudioContext
        )();
      }
      if (audioContextRef.current.state === "suspended") {
        await audioContextRef.current.resume();
      }
    } catch (e) {
      console.error("Audio Context Unlock Failed:", e);
    }
    setTimeLeft(
      Math.max(1, Math.round((sessionEndsAtRef.current - Date.now()) / 1000)),
    );
    setRoomState("live");
    handleAutoStart(true);
  };

  useEffect(() => {
    if (roomState === "countdown") {
      if (countdown > 0) {
        const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
        return () => clearTimeout(timer);
      } else {
        setRoomState("live");
        handleAutoStart();
      }
    }
  }, [roomState, countdown]);

  const handleAutoStart = async (isResume = false) => {
    let activeStream = streamRef.current || stream;
    if (!activeStream) {
      try {
        activeStream = await startStream();
      } catch (e) {
        console.error("Failed to start microphone stream:", e);
      }
    }
    if (!activeStream) {
      alert(
        "Microphone access is required for live pitch. Please allow mic permission and try again.",
      );
      setRoomState("waiting");
      return;
    }

    setIsPitching(true);
    if (!isResume) {
      pitchStartTimeRef.current = Date.now();
      sessionEndsAtRef.current =
        Date.now() + (pitchConfig?.duration || 15) * 60 * 1000;
    }
    persistActiveSession();
    if (pitchConfig?.screenShareEnabled && !isCapturing) {
      try {
        startCapture();
      } catch (e) {}
    }

    if (activeStream) {
      try {
        chunksRef.current = [];
        // AUDIO ONLY (req 1). `startStream` acquires the microphone with
        // `video: false`, so this stream carries no video track — but the audio
        // tracks are taken explicitly so that adding a camera preview later can
        // never silently begin recording the founder's video.
        const audioOnly = new MediaStream(activeStream.getAudioTracks());
        // Let the browser pick its default hardware-accelerated codec (fixes mobile stuttering/cracking)
        const recorder = new MediaRecorder(audioOnly);
        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            chunksRef.current.push(event.data);
          }
        };
        recorder.start(); // start recording without timeslice to prevent continuous encoder stutter on mobile
        mediaRecorderRef.current = recorder;
        if (AUDIO_DEBUG) console.log("🎙️ Audio recording started");
      } catch (recErr) {
        console.error("❌ Failed to start MediaRecorder:", recErr);
      }
    }
  };

  useEffect(() => {
    if (
      isPitching &&
      isConnected &&
      socket &&
      socket.readyState === WebSocket.OPEN &&
      sentReadyForSocketRef.current !== socket
    ) {
      socket.send(
        JSON.stringify({
          type: "client_ready",
          // browserLanguages lets the server pick a speech locale for founders
          // who have not chosen one in Settings (inferSttLocale).
          config: {
            ...pitchConfig,
            userId: user?.id,
            browserLanguages: Array.from(navigator.languages ?? []).slice(0, 5),
            // Whether practice hints are on at the start; changes follow as
            // tips_toggled. The server only records it, it never affects scores.
            tipsEnabled: coachingTipsEnabled,
          },
          ...(isResumeRef.current
            ? {
                resume: true,
              }
            : {}),
        }),
      );
      sentReadyForSocketRef.current = socket;
    }
  }, [isPitching, isConnected, socket, pitchConfig, user?.id]);

  // Tell the server when the founder turns practice hints on or off mid-session
  // (the starting value went with client_ready), so hint-aided answers can be
  // flagged in the report.
  const lastReportedTipsRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!isPitching || !socket || socket.readyState !== WebSocket.OPEN) return;
    if (lastReportedTipsRef.current === null) {
      lastReportedTipsRef.current = coachingTipsEnabled;
      return;
    }
    if (lastReportedTipsRef.current !== coachingTipsEnabled) {
      socket.send(JSON.stringify({ type: "tips_toggled", enabled: coachingTipsEnabled }));
      lastReportedTipsRef.current = coachingTipsEnabled;
    }
  }, [coachingTipsEnabled, isPitching, socket]);

  // ── Raw PCM audio streaming to backend (Azure STT transcribes the user) ───
  useEffect(() => {
    if (!isPitching || !socket || !isConnected || isMicMuted || verdictPhase) {
      // Cleanup audio pipeline
      if (audioStreamProcessorRef.current) {
        try {
          audioStreamProcessorRef.current.disconnect();
        } catch {}
        audioStreamProcessorRef.current = null;
      }
      if (audioStreamSourceRef.current) {
        try {
          audioStreamSourceRef.current.disconnect();
        } catch {}
        audioStreamSourceRef.current = null;
      }
      if (audioStreamContextRef.current) {
        try {
          audioStreamContextRef.current.close();
        } catch {}
        audioStreamContextRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const startAudioCapture = async () => {
      const activeStream = streamRef.current || stream;
      if (AUDIO_DEBUG) console.log("Stream tracks:", activeStream?.getTracks());
      if (cancelled || !activeStream) return;
      try {
      const ctx = new AudioContext({
        latencyHint: "interactive",
      });
      audioStreamContextRef.current = ctx;
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      await ctx.audioWorklet.addModule("/pcm-processor.js");
      const source = ctx.createMediaStreamSource(activeStream);
      audioStreamSourceRef.current = source;

      const worklet = new AudioWorkletNode(ctx, "pcm-processor");
      audioStreamProcessorRef.current = worklet as any;
      const bargeInPrebuffer = new PcmPrebuffer(BARGE_IN_PREBUFFER_MAX_FRAMES);
      let confirmedBargeIn = false;

      worklet.port.onmessage = ({ data }) => {
        const { pcm, rms } = data;
        if (!window.firstAudioSent) {
          window.firstAudioSent = performance.now();
          if (AUDIO_DEBUG) console.log("🎤 First audio sent:", window.firstAudioSent);
        }
        if (!window._pcmCount) window._pcmCount = 0;
        window._pcmCount++;

        if (AUDIO_DEBUG && window._pcmCount % 20 === 0) {
          const view = new Int16Array(pcm);
          const sample = Array.from(view.slice(0, 8)).join(", ");
          console.log(
            `🎙 PCM chunk #${window._pcmCount} | RMS: ${rms.toFixed(3)} | bytes: ${pcm.byteLength} | sample: [${sample}]`,
          );
        }
        if (!socket || socket.readyState !== WebSocket.OPEN || verdictPhase)
          return;

        const sinceAiSpoke = Date.now() - lastAiSpeakingEndedTimeRef.current;
        const echoGuarded =
          aiTurnActiveRef.current ||
          isSpeakingRef.current ||
          sinceAiSpoke < 700;
        if (VOICE_BARGE_IN_PREBUFFER_ENABLED && isMicMuted) {
          bargeInPrebuffer.clear();
          confirmedBargeIn = false;
        } else if (
          VOICE_BARGE_IN_PREBUFFER_ENABLED &&
          echoGuarded
        ) {
          bargeInPrebuffer.push(pcm);
        }

        // ── Adaptive VAD ─────────────────────────────────────────────────
        // Calibrate the noise floor from the first ~1.5s of ambient frames
        // (only while the AI isn't speaking, so its echo can't inflate the
        // floor), then set the barge-in threshold relative to it.
        if (!vadCalibratedRef.current && !isSpeakingRef.current) {
          noiseFloorSamplesRef.current.push(rms);
          if (noiseFloorSamplesRef.current.length >= VAD_CALIBRATION_FRAMES) {
            const samples = noiseFloorSamplesRef.current;
            const floor = samples.reduce((a, b) => a + b, 0) / samples.length;
            vadThresholdRef.current = Math.max(
              VAD_MIN_THRESHOLD,
              floor * VAD_THRESHOLD_MULTIPLIER,
            );
            vadCalibratedRef.current = true;
            if (AUDIO_DEBUG) {
              console.log(
                `🎚 VAD calibrated — noise floor ${floor.toFixed(3)}, threshold ${vadThresholdRef.current.toFixed(3)}`,
              );
            }
          }
        }

        // Require sustained loudness across consecutive frames (debounce) so a
        // single spike (cough, door slam) can't trigger a false barge-in.
        if (rms > vadThresholdRef.current && !isMicMuted) {
          vadLoudFrameCountRef.current++;
        } else {
          vadLoudFrameCountRef.current = 0;
        }

        // ── Intentional interruption of panel audio ──────────────────────
        // It must be louder than the speech threshold AND than the panel's
        // own voice leaking back from the speakers (learned while it plays),
        // for longer than a cough (BargeInDetector). Only the turn being heard
        // is cut; the next one plays normally.
        const panelAudible = isSpeakingRef.current || aiTurnActiveRef.current;
        if (
          !isMicMuted &&
          bargeInDetectorRef.current.frame(rms, {
            speechThreshold: vadThresholdRef.current,
            panelAudible,
            now: Date.now(),
          })
        ) {
          const cutTurn = turnGateRef.current.heardTurn;
          turnGateRef.current.cut(cutTurn);
          aiTurnActiveRef.current = false; // founder took the floor
          stopAiAudio();
          socket.send(JSON.stringify({ type: "interrupt", turnId: cutTurn }));
          if (VOICE_BARGE_IN_PREBUFFER_ENABLED && !isMicMuted) {
            for (const bufferedFrame of bargeInPrebuffer.drain()) {
              socket.send(bufferedFrame);
            }
            confirmedBargeIn = true;
          }
        }

        // ── "Listening" glow ──────────────────────────────────────────────
        // Drive the avatar glow from the same VAD signal. A ~350ms hangover
        // keeps the glow steady through the brief gaps between words, and we
        // only setState on the on/off transition to avoid per-frame renders.
        const loud = rms > vadThresholdRef.current && !isMicMuted;
        if (loud) lastLoudFrameRef.current = Date.now();
        const speakingNow = Date.now() - lastLoudFrameRef.current < 350;
        if (speakingNow !== userSpeakingUiRef.current) {
          userSpeakingUiRef.current = speakingNow;
          setIsUserSpeaking(speakingNow);
        }

        // ── Echo guard ──────────────────────────────────────────────────
        // Do NOT stream mic audio to the server STT while the AI is speaking
        // (or just finished). Otherwise the AI's own TTS leaks through the
        // speakers, gets transcribed, and is fed back as "user" input —
        // creating a self-talking loop. Barge-in still works via the RMS/VAD
        // interrupt above, which stops the AI audio and reopens the mic.
        // aiTurnActiveRef stays true across the silent gaps BETWEEN a turn's
        // sentences, so the mic never reopens to the server mid-turn.
        if (echoGuarded) {
          // The panel holds the floor: the founder is not "speaking" to the
          // server now (a pending report of it is withdrawn).
          const reset = vadReporterRef.current.reset();
          if (reset === false) socket.send(JSON.stringify({ type: "vad", speaking: false }));
          return;
        }

        // Founder speaking / quiet, debounced, for the server's end-of-turn
        // timing (it only ever waits longer because of this, never ends an
        // answer). Never sent while the panel's audio could be the sound.
        const vadChange = vadReporterRef.current.frame(loud, Date.now());
        if (vadChange !== null) socket.send(JSON.stringify({ type: "vad", speaking: vadChange }));

        if (VOICE_BARGE_IN_PREBUFFER_ENABLED) {
          if (confirmedBargeIn) {
            for (const bufferedFrame of bargeInPrebuffer.drain()) {
              socket.send(bufferedFrame);
            }
            confirmedBargeIn = false;
          } else {
            // Discard ordinary playback audio when its guard ends.
            bargeInPrebuffer.clear();
          }
        }

        // Send raw binary — no JSON, no base64
        socket.send(pcm); // ArrayBuffer sent as binary frame
      };

      const silentSink = ctx.createGain();
      silentSink.gain.value = 0;
      source.connect(worklet);
      worklet.connect(silentSink);
      silentSink.connect(ctx.destination);
      if (AUDIO_DEBUG) {
        console.log(
          `🎙 Audio capture started (${ctx.sampleRate}Hz → 16kHz PCM for Azure STT)`,
        );
      }
      } catch (err) {
        console.error("Failed to start audio capture pipeline:", err);
      }
    };

    startAudioCapture();

    return () => {
      cancelled = true;
      if (audioStreamProcessorRef.current) {
        try {
          audioStreamProcessorRef.current.disconnect();
        } catch {}
        audioStreamProcessorRef.current = null;
      }
      if (audioStreamSourceRef.current) {
        try {
          audioStreamSourceRef.current.disconnect();
        } catch {}
        audioStreamSourceRef.current = null;
      }
      if (audioStreamContextRef.current) {
        try {
          audioStreamContextRef.current.close();
        } catch {}
        audioStreamContextRef.current = null;
      }
    };
  }, [isPitching, socket, isConnected, isMicMuted, verdictPhase, stream]);

  useEffect(() => {
    if (!socket) return;
    if (AUDIO_DEBUG) {
      console.log(
        "WS state:",
        socket.readyState,
        "Is open:",
        socket.readyState === WebSocket.OPEN,
      );
    }

    const handleMessage = async (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data);
        if (AUDIO_DEBUG && typeof event.data === "string") {
          console.log(
            "📨 Incoming:",
            data.type,
            data.speaker ?? "",
          );
        }

        if (
          sessionLockedRef.current &&
          data.type !== "report"
        ) {
          return;
        }

        // Defensive guard: solo (practice) mode has no live AI, so the server
        // never generates a greeting, panel/coach turn, or verdict. If any AI
        // audio/transcript/verdict message ever arrives anyway (e.g. a future
        // server-side regression), drop it so the practice session stays silent.
        // The founder's own transcript bubble (chat_message role "user") and
        // report/score messages are intentionally left untouched.
        if (
          pitchConfig?.mode === "solo" &&
          (data.type === "audio" ||
            data.type === "transcript" ||
            data.type === "greeting" ||
            data.type === "verdict_message" ||
            data.type === "verdict_complete")
        ) {
          return;
        }

        // The server's view of the floor (conversation orchestrator): drives
        // the status the founder sees and the "Finish answer" control.
        if (data.type === "conversation_state") {
          const snapshot = readConversationState(data);
          if (snapshot) setConversation(snapshot);
          return;
        }
        if (data.type === "stop_audio" || data.type === "interrupt") {
          if (verdictPhaseRef.current) return;
          // Only honor a stop if the AI is actually mid-turn (speaking now or
          // with audio still queued). A stray stop while the panel is idle —
          // e.g. a noise/echo-triggered STT partial between turns — must not
          // cut anything.
          if (
            !isSpeakingRef.current &&
            !aiTurnActiveRef.current &&
            activeSourcesRef.current.length === 0
          ) {
            return;
          }
          // Server-initiated stop: drop the rest of THAT turn only.
          turnGateRef.current.cut(data.turnId);
          aiTurnActiveRef.current = false;
          stopAiAudio();
          return;
        }
        if (data.type === "turn_aborted") {
          // Clean boundary after a barge-in (or a reply withdrawn before it was
          // heard) — safe to play the next turn.
          turnGateRef.current.boundary();
          if (data.withdrawn === true) return; // nothing of it reached the founder
          aiTurnActiveRef.current = false; // turn over — mic may reopen
          setIsTurnComplete(true);
          turnStartedRef.current = true;
          return;
        }
        if (data.type === "turn_complete") {
          turnGateRef.current.boundary(); // new turn boundary
          // Tell the server once this turn has finished playing here.
          const playedTurn = playbackRef.current.turnComplete(data.turnId);
          if (playedTurn !== null) socket.send(JSON.stringify({ type: "playback_done", turnId: playedTurn }));
          const markTurnComplete = () => {
            aiTurnActiveRef.current = false; // turn fully spoken — mic may reopen
            setIsTurnComplete(true);
            turnStartedRef.current = true;
            // ── Answer-Tips: the floor is now the founder's. Prefer the
            // AI-generated card for THIS question (server `answer_tip`, aligned
            // to the actual discussion); if it hasn't arrived (slow/failed),
            // fall back to the local keyword card so a tip is always present.
            // Read-only — it never signals the panel.
            const lastAi = [...messagesRef.current]
              .reverse()
              .find(
                (m) =>
                  m.type === "ai" &&
                  m.speaker !== "System" &&
                  !m.text.startsWith("[Verdict]"),
              );
            const aiTip = pendingAiTipRef.current;
            pendingAiTipRef.current = null; // consumed for this turn
            const matched = aiTip || matchAnswerTip(lastAi?.text);
            if (window.localStorage?.getItem("pn_tips_debug") === "1") {
              console.log("[tips] turn_complete → awaiting", {
                tip: matched.term,
                source: aiTip ? "ai" : "keyword",
              });
            }
            setCurrentTip(matched);
            setAwaitingFounderTip(true);
            // A NEW question means a new hint, so the founder's show/hide choice
            // for the previous one no longer applies — hand control back to the
            // automatic rhythm. (An `answer_tip` arriving later refines the card
            // for THIS question and deliberately leaves the choice alone.)
            setTipVisibilityOverride(null);
          };
          if (
            !audioContextRef.current ||
            activeSourcesRef.current.length === 0
          ) {
            markTurnComplete();
            return;
          }
          const remainingMs = Math.max(
            0,
            (nextStartTimeRef.current - audioContextRef.current.currentTime) *
              1000 +
              150,
          );
          window.setTimeout(markTurnComplete, remainingMs);
          return;
        }

        // ── AI-powered answer tip for the current question ─────────────
        // Arrives (usually) while the panel is still speaking. Stash it so the
        // upcoming turn_complete prefers it over the keyword card. If the
        // founder's floor is already open (tip arrived late), upgrade the
        // visible card in place. Purely additive — never blocks anything.
        if (data.type === "answer_tip" && (data.term || data.tip)) {
          const aiTip: AnswerTip = {
            term: data.term || "Answer Tip",
            definition: data.definition || "",
            tip: data.tip || "",
            patterns: [],
          };
          if (awaitingFounderTipRef.current) {
            setCurrentTip(aiTip);
          } else {
            pendingAiTipRef.current = aiTip;
          }
          return;
        }

        // ── Live panel interest states (panel mode only) ─────────────────
        if (data.type === "panel_interest" && data.states) {
          setPanelInterest(data.states);
          return;
        }

        // ── Server clock sync — corrects drift from background-tab
        // throttling. Server clock is authoritative for AI time metadata;
        // this keeps the visible countdown within a few seconds of it. ──
        if (data.type === "time_sync") {
          const serverLeft = Number(data.timeLeftSeconds);
          if (Number.isFinite(serverLeft) && serverLeft >= 0) {
            setTimeLeft((prev) =>
              Math.abs(prev - serverLeft) > 3 ? serverLeft : prev,
            );
          }
          return;
        }

        // A grace banner is shown only when the server explicitly reports that
        // its deadline policy granted one for speech already underway.
        if (data.type === "time_grace") {
          const seconds = Number(data.secondsRemaining);
          if (Number.isInteger(seconds) && seconds > 0 && seconds <= 30) {
            timerGraceEndsAtRef.current = Date.now() + seconds * 1000;
            setTimerGraceTotalSeconds(seconds);
            setTimerGraceSecondsLeft(seconds);
            setTimerGraceGranted(true);
            setTimeLeft(0);
          }
          return;
        }

        // The server's `time_up` closes the talking window after any granted
        // grace. The client then follows its normal end-of-session flow.
        if (data.type === "time_up") {
          if (data.freeSessionEnded === true) {
            freeSessionEndRef.current = {
              used: typeof data.used === "number" ? data.used : null,
              limit: typeof data.limit === "number" ? data.limit : null,
            };
          }
          timerGraceEndsAtRef.current = null;
          setTimerGraceGranted(false);
          setTimerGraceSecondsLeft(null);
          setServerTimeUp(true);
          setTimeLeft(0);
          return;
        }

        // ── Handle verdict_message from server ─────────────────────────

        if (data.type === "verdict_message" && data.speaker && data.text) {
          if (data.preliminary === true) {
            setVerdictPreliminary(true);
            setPreliminaryVerdictText(String(data.text));
            setMessages((prev) => [
              ...prev,
              {
                id: nextMessageId("verdict-preliminary"),
                text: "Preliminary panel reactions: " + String(data.text),
                type: "ai",
                speaker: "Panel",
              },
            ]);
            return;
          }
          const verdictValue: "invest" | "pass" | "maybe" =
            data.verdict === "invest"
              ? "invest"
              : data.verdict === "pass"
                ? "pass"
                : "maybe";
          setVerdictMessages((prev) => [
            ...prev,
            { speaker: data.speaker, text: data.text, verdict: verdictValue },
          ]);
          setMessages((prev) => [
            ...prev,
            {
              id: nextMessageId("verdict"),
              text: `[Verdict] ${data.text}`,
              type: "ai",
              speaker: data.speaker,
            },
          ]);
          return;
        }

        // ── All verdicts done — wait for audio to finish, then end session ─
        if (data.type === "verdict_complete") {
          if (data.preliminary === true) setVerdictPreliminary(true);
          verdictCompleteReceivedRef.current = true;
          if (activeSourcesRef.current.length === 0) {
            setTimeout(() => {
              setVerdictPhase(false);
              handleEndSession();
            }, 1500);
          }
          return;
        }

        if (data.type === "chat_message") {
          setMessages((prev) => [
            ...prev,
            {
              id: `chat-${Date.now()}`,
              text: data.text,
              type: data.role === "user" ? "user" : "ai",
              speaker:
                data.speaker ||
                (data.role === "user" ? userData.name : "System"),
              inputMethod: data.inputMethod || "voice",
            },
          ]);
          return;
        }

        if (data.type === "transcript" && data.text) {
          const speaker = data.speaker || "Marcus";
          setActiveSpeakerName(speaker);
          setMessages((prev) => {
            if (prev.length > 0 && !turnStartedRef.current) {
              const last = prev[prev.length - 1];
              if (last.type === "ai" && last.speaker === speaker) {
                const updated = [...prev];
                const needsSpace =
                  last.text.length > 0 &&
                  !last.text.endsWith(" ") &&
                  !data.text.startsWith(" ");
                updated[updated.length - 1] = {
                  ...last,
                  text: last.text + (needsSpace ? " " : "") + data.text,
                };
                return updated;
              }
            }
            turnStartedRef.current = false;
            return [
              ...prev,
              {
                id: `ai-transcript-${Date.now()}`,
                text: data.text,
                type: "ai",
                speaker,
              },
            ];
          });
          return;
        }

        if (data.type === "error") {
          console.error("PitchNest server error:", data.message);

          // Paywall rejection. The server closes the socket straight after
          // this, so a chat bubble in a room that is about to disconnect would
          // never be read. Leave the room and raise the upgrade prompt instead.
          // Not enough minutes for a session paid with credits (close 4010):
          // back to setup, where a shorter length or more minutes can be chosen.
          if (data.code === "CREDITS_INSUFFICIENT") {
            void refreshBilling();
            navigate("/setup", { replace: true });
            showUpgrade("credits", {
              needed: typeof data.needed === "number" ? data.needed : null,
              balance: typeof data.balance === "number" ? data.balance : null,
            });
            return;
          }

          if (data.code === "PLAN_QUOTA_EXCEEDED") {
            navigate("/dashboard", { replace: true });
            showUpgrade("sessions", {
              used: typeof data.used === "number" ? data.used : null,
              limit: typeof data.limit === "number" ? data.limit : null,
            });
            return;
          }

          // Req 14: attempt limit (close code 4006, authoritative server-side —
          // see pitchAttemptService). The founder cannot start another live
          // session for this pitch, but the pitch itself, its report, its audio
          // replay and its transcript all remain — the archive row becomes
          // read/replay/report-only. Leave the room and say exactly that (an
          // alert, matching the room's other hard-failure prompts, because the
          // chat bubble would die with the socket). The server's own message
          // distinguishes the attempt limit from an expired practice window.
          if (data.code === "PITCH_ATTEMPT_LIMIT") {
            navigate("/dashboard", { replace: true });
            alert(
              data.message ||
                "This pitch has used all its attempts. You can still replay it and read the report.",
            );
            return;
          }

          setMessages((prev) => [
            ...prev,
            {
              id: `error-${Date.now()}`,
              text: data.message || "Something went wrong with the AI session.",
              type: "ai",
              speaker: "System",
            },
          ]);
          if (
            data.code === "TTS_NOT_CONFIGURED" ||
            data.code === "TTS_FAILED" ||
            data.code === "AI_FAILED" ||
            data.code === "AI_NOT_CONFIGURED"
          ) {
            aiTurnActiveRef.current = false; // failed turn — don't strand the mic
            setSpeakingState(false);
            setIsTurnComplete(true);
          }
          return;
        }

        if (data.type === "audio") {
          // Drop late-arriving chunks from a turn that was cut — only that one.
          if (!turnGateRef.current.accept(data)) return;
          const sourceTurnId = typeof data.turnId === "number" ? data.turnId : null;
          // The panel now holds the floor for this turn. Keep it held across
          // the inter-sentence gaps (see aiTurnActiveRef) so the echo guard
          // stays closed until the turn's clean boundary.
          aiTurnActiveRef.current = true;
          if (AUDIO_DEBUG) {
            console.log("received audio", {
              speaker: data.speaker ?? "",
              hasAudio: !!data.data,
              hasText: !!data.text,
            });
          }
          if (!window.firstAudioReceived) {
            window.firstAudioReceived = performance.now();

            if (AUDIO_DEBUG) {
              console.log("🔊 First audio received:", window.firstAudioReceived);
              if (typeof window.firstAudioSent === "number") {
                console.log(
                  "⏱ Total latency:",
                  window.firstAudioReceived - window.firstAudioSent,
                  "ms",
                );
              } else {
                console.log("⏱ Total latency: firstAudioSent is undefined");
              }
            }
          }
          const hasAudio = !!data.data;
          const hasText = !!data.text;
          const speaker = data.speaker || activeSpeakerName || "Marcus";

          if (hasAudio) {
            if (!audioContextRef.current) {
              try {
                audioContextRef.current = new (
                  window.AudioContext || (window as any).webkitAudioContext
                )();
              } catch (e) {
                console.error("Failed to create AudioContext:", e);
                setMessages((prev) => [
                  ...prev,
                  {
                    id: `audio-error-${Date.now()}`,
                    text: "Audio playback is unavailable. Refresh the page and allow sound to hear the investor panel.",
                    type: "ai",
                    speaker: "System",
                  },
                ]);
                return;
              }
            }
            if (audioContextRef.current.state === "suspended") {
              await audioContextRef.current.resume();
            }

            const binaryString = atob(data.data);
            const len = binaryString.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) bytes[i] = binaryString.charCodeAt(i);

            const pcmData = new Int16Array(bytes.buffer);
            const floatData = new Float32Array(pcmData.length);
            for (let i = 0; i < pcmData.length; i++)
              floatData[i] = pcmData[i] / 32768;

            const audioBuffer = audioContextRef.current.createBuffer(
              1,
              floatData.length,
              TTS_OUTPUT_SAMPLE_RATE,
            );
            audioBuffer.getChannelData(0).set(floatData);

            const source = audioContextRef.current.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(audioContextRef.current.destination);

            const currentTime = audioContextRef.current.currentTime;
            let startTime = nextStartTimeRef.current;
            if (startTime < currentTime) {
              startTime = currentTime + 0.05;
            }

            activeSourcesRef.current.push(source);
            source.start(startTime);
            nextStartTimeRef.current = startTime + audioBuffer.duration;
            setSpeakingState(true);
            playbackRef.current.sourceStarted(sourceTurnId);

            source.onended = () => {
              activeSourcesRef.current = activeSourcesRef.current.filter(
                (s) => s !== source,
              );
              const playedTurn = playbackRef.current.sourceEnded(sourceTurnId);
              if (playedTurn !== null && socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: "playback_done", turnId: playedTurn }));
              }
              if (
                activeSourcesRef.current.length === 0 ||
                (audioContextRef.current &&
                  audioContextRef.current.currentTime >=
                    nextStartTimeRef.current)
              ) {
                setSpeakingState(false);
                setActiveSpeakerName("");

                if (verdictCompleteReceivedRef.current) {
                  setVerdictPhase(false);
                  handleEndSession();
                }
              }
            };

            if (hasText) {
              const delayMs = Math.max(0, (startTime - currentTime) * 1000);
              const textTimeout = window.setTimeout(() => {
                setActiveSpeakerName(speaker);
                setMessages((prev) => {
                  if (prev.length > 0) {
                    const last = prev[prev.length - 1];
                    if (last.type === "ai" && last.speaker === speaker) {
                      const updated = [...prev];
                      const needsSpace =
                        last.text.length > 0 &&
                        !last.text.endsWith(" ") &&
                        !data.text.startsWith(" ");
                      updated[updated.length - 1] = {
                        ...last,
                        text: last.text + (needsSpace ? " " : "") + data.text,
                      };
                      return updated;
                    }
                  }
                  return [
                    ...prev,
                    {
                      id: Date.now().toString(),
                      text: data.text,
                      type: "ai",
                      speaker,
                    },
                  ];
                });
                pendingTimeoutsRef.current = pendingTimeoutsRef.current.filter(
                  (t) => t !== textTimeout,
                );
              }, delayMs);
              pendingTimeoutsRef.current.push(textTimeout);
            }
          } else if (hasText) {
            setActiveSpeakerName(speaker);
            setMessages((prev) => {
              if (prev.length > 0) {
                const last = prev[prev.length - 1];
                if (last.type === "ai" && last.speaker === speaker) {
                  const updated = [...prev];
                  const needsSpace =
                    last.text.length > 0 &&
                    !last.text.endsWith(" ") &&
                    !data.text.startsWith(" ");
                  updated[updated.length - 1] = {
                    ...last,
                    text: last.text + (needsSpace ? " " : "") + data.text,
                  };
                  return updated;
                }
              }
              return [
                ...prev,
                {
                  id: Date.now().toString(),
                  text: data.text,
                  type: "ai",
                  speaker,
                },
              ];
            });
          }
        }

        // ── Voice-triggered end of session ───────────────────────────────
        // The founder asked to end out loud and the lead panelist confirmed;
        // the panel's closing remark has just finished. Run the EXACT same
        // conclusion flow as the manual End Session button (triggerConclusion),
        // so the verdict/report path is reused, never duplicated. Guarded so a
        // stray/duplicate signal can't double-trigger once we're already
        // concluding, in the verdict phase, or after the session is locked.
        if (data.type === "voice_end_session") {
          if (
            !isConcludingRef.current &&
            !verdictPhaseRef.current &&
            !sessionLockedRef.current &&
            pitchConfig?.mode !== "solo"
          ) {
            triggerConclusion();
          }
          return;
        }

        if (data.type === "idle_end") {
          setMessages((prev) => [
            ...prev,
            {
              id: `idle-${Date.now()}`,
              text: data.message || "Session ended due to inactivity.",
              type: "ai",
              speaker: "System",
            },
          ]);
          setTimeout(() => handleEndSession(), 1500);
        }

        if (data.type === "session_saved") {
          const savedId = Number(data.sessionId);
          if (!Number.isSafeInteger(savedId) || savedId <= 0) return;
          savedSessionIdRef.current = savedId;
          if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
          if (statusIntervalRef.current) clearInterval(statusIntervalRef.current);
          void attachPendingRecording();
          void refreshBilling();
          navigate(`/report?session=${encodeURIComponent(String(savedId))}`, { replace: true });
          return;
        }

        if (data.type === "report") {
          if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
          if (statusIntervalRef.current)
            clearInterval(statusIntervalRef.current);

          const reportSessionId = Number(data.sessionId);
          const hasSavedSessionId = Number.isSafeInteger(reportSessionId) && reportSessionId > 0;
          savedSessionIdRef.current = hasSavedSessionId ? reportSessionId : null;
          void attachPendingRecording();
          void refreshBilling();
          if (hasSavedSessionId) {
            navigate(`/report?session=${encodeURIComponent(String(reportSessionId))}`, { replace: true });
          } else {
            // This route state explains the save failure; it never searches for
            // or opens the user's latest session.
            navigate("/report", { replace: true, state: { session: { persistence_failed: data.persisted === false } } });
          }
        }
      } catch (err) {}
    };

    socket.addEventListener("message", handleMessage);
    return () => socket.removeEventListener("message", handleMessage);
  }, [socket, navigate, pitchConfig, activeSpeakerName, attachPendingRecording]);
  const setVideoRefThumb = useCallback(
    (el: HTMLVideoElement | null) => {
      if (el && el.srcObject !== stream) {
        el.srcObject = stream;
      }
    },
    [stream],
  );

  const setVideoRef = useCallback(
    (el: HTMLVideoElement | null) => {
      if (el) {
        if (el.srcObject !== stream) {
          el.srcObject = stream;
        }
        (videoRef as any).current = el;
      }
    },
    [stream],
  );

  const setScreenRef = useCallback(
    (el: HTMLVideoElement | null) => {
      if (el) {
        el.srcObject = screenStream;
        (screenRef as any).current = el;
      }
    },
    [screenStream],
  );

  const wakeAudio = () => {
    if (audioContextRef.current?.state === "suspended")
      audioContextRef.current.resume();
  };

  const toggleCamera = () => {
    wakeAudio();
    const newMuted = !isCameraMuted;
    setIsCameraMuted(newMuted);
    if (stream) {
      stream.getVideoTracks().forEach((track) => (track.enabled = !newMuted));
    }
  };

  const toggleMic = () => {
    wakeAudio();
    const newMuted = !isMicMuted;
    setIsMicMuted(newMuted);
    if (stream) {
      stream.getAudioTracks().forEach((track) => (track.enabled = !newMuted));
    }
  };

  const toggleScreenShare = async () => {
    wakeAudio();
    if (!canScreenShare) {
      alert(
        "Screen sharing is not supported on mobile browsers. Please use a desktop browser to share your screen.",
      );
      return;
    }
    isCapturing ? stopCapture() : await startCapture();
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    wakeAudio();
    if (!chatInput.trim() || !socket || !isConnected || verdictPhase) return;

    setIsTurnComplete(false);
    setAwaitingFounderTip(false); // founder is answering via chat — retire the tip
    // Sending while the panel is speaking takes the floor (the server cuts
    // that turn too); stop it here at once.
    if (isSpeakingRef.current || activeSourcesRef.current.length > 0) {
      turnGateRef.current.cut(turnGateRef.current.heardTurn);
      aiTurnActiveRef.current = false;
      stopAiAudio();
    }
    pendingTimeoutsRef.current.forEach((t) => clearTimeout(t));
    pendingTimeoutsRef.current = [];

    setMessages((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        text: chatInput,
        type: "user",
        speaker: userData.name,
        inputMethod: "chat",
      },
    ]);
    socket.send(
      JSON.stringify({
        type: "chat_message",
        text: chatInput,
        timeLeft,
        inputMethod: "chat",
        // A resent frame with the same id is answered once.
        clientMsgId: nextMessageId("chat"),
      }),
    );
    setChatInput("");
  };

  // "Finish answer": an optional fallback when speech detection keeps the
  // answer open (a noisy room, a long pause). The server commits what was said.
  const handleFinishAnswer = () => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "finish_answer", clientMsgId: nextMessageId("finish") }));
  };

  // ── Verdict phase logic ──────────────────────────────────────────────────
  const startVerdictCountdownToClose = useCallback(() => {
    // Start a 15-second countdown then auto-close after verdicts done
    let secs = 15;
    setVerdictCountdown(secs);
    if (verdictCountdownRef.current) clearInterval(verdictCountdownRef.current);
    verdictCountdownRef.current = setInterval(() => {
      secs -= 1;
      setVerdictCountdown(secs);
      if (secs <= 0) {
        if (verdictCountdownRef.current)
          clearInterval(verdictCountdownRef.current);
        setVerdictPhase(false);
        handleEndSession();
      }
    }, 1000);
  }, []);

  const triggerVerdictPhase = useCallback(() => {
    if (verdictPhase) return;
    // A clean transition happened — cancel the time-up safety fallback if armed.
    if (timeUpGraceRef.current) {
      clearTimeout(timeUpGraceRef.current);
      timeUpGraceRef.current = null;
    }
    timerGraceEndsAtRef.current = null;
    setTimerGraceGranted(false);
    setTimerGraceSecondsLeft(null);
    setVerdictPhase(true);
    setIsConcluding(false);
    setVerdictMessages([]);
    setVerdictPreliminary(false);
    setPreliminaryVerdictText("");
    setVerdictCountdown(45);
    wakeAudio();

    // Tell server to trigger sequential verdict speeches from all panelists
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: "verdict_request",
          personas: pitchConfig
            ? getPersonas(pitchConfig.investorArchetype, pitchConfig.mode)
            : [],
          timeLeft: 0,
        }),
      );
    }

    // Hard max: if server never sends verdict_complete, close after 2 min
    if (verdictMaxTimerRef.current) clearTimeout(verdictMaxTimerRef.current);
    verdictMaxTimerRef.current = setTimeout(() => {
      if (verdictCountdownRef.current)
        clearInterval(verdictCountdownRef.current);
      setVerdictPhase(false);
      handleEndSession();
    }, 45000);
  }, [verdictPhase, socket, pitchConfig]);

  // Trigger verdict when isConcluding + turn is complete (manual End Session)
  const triggerConclusion = async () => {
    if (isConcluding || verdictPhase) return;

    // Cut the panel off the instant End Session is pressed. If the AI is
    // mid-sentence, silence local playback, drop its remaining buffered audio,
    // and tell the server to abort the in-flight turn — so the verdicts start
    // immediately instead of after the current point finishes. (Only latch
    // bargedIn when actually speaking; the server's turn_aborted clears it again
    // before the verdict audio, and an idle conclusion must not drop that audio.)
    if (isSpeakingRef.current || activeSourcesRef.current.length > 0) {
      const cutTurn = turnGateRef.current.heardTurn;
      turnGateRef.current.cut(cutTurn);
      stopAiAudio();
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "interrupt", turnId: cutTurn }));
      }
    }

    setIsConcluding(true);
    setIsTurnComplete(false);
    wakeAudio();
    // Kick off the evaluation NOW so it runs in parallel with the verdict
    // phase — by the time the panel finishes its verdicts, the report is
    // usually already done and the post-pitch screen appears instantly.
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: "prepare_evaluation",
        }),
      );
    }
    // Panel mode only shows the verdict phase; coach/solo go straight to evaluation
    if (pitchConfig?.mode === "panel") {
      triggerVerdictPhase();
    } else {
      handleEndSession();
    }
  };
  const stopAiAudio = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop(0);
      } catch {}
    });
    activeSourcesRef.current = [];
    pendingTimeoutsRef.current.forEach(clearTimeout);
    pendingTimeoutsRef.current = [];
    nextStartTimeRef.current = 0;
    setSpeakingState(false);
    setActiveSpeakerName("");
  }, [setSpeakingState]);

  useEffect(() => {
    if (isConcluding && isTurnComplete && !isSpeaking && !verdictPhase) {
      const timer = setTimeout(() => {
        if (!isSpeaking && !verdictPhase) {
          if (pitchConfig?.mode === "panel") {
            triggerVerdictPhase();
          } else {
            handleEndSession();
          }
        }
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [isConcluding, isTurnComplete, isSpeaking, verdictPhase]);
  // ────────────────────────────────────────────────────────────────────────

  const handleEndSession = async () => {
    if (sessionLockedRef.current) return;
    sessionLockedRef.current = true;
    // A terminal transition — cancel the time-up safety fallback if armed.
    if (timeUpGraceRef.current) {
      clearTimeout(timeUpGraceRef.current);
      timeUpGraceRef.current = null;
    }
    // Ending for real (End button / timer / verdict) — drop the resume snapshot
    // so a later reload (e.g. on the report screen) can't resume a finished pitch.
    try {
      sessionStorage.removeItem(RESUME_KEY);
    } catch {}

    // Ensure evaluation is started (no-op on the backend if already running) —
    // covers end paths that skip triggerConclusion (e.g. time-up, idle).
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: "prepare_evaluation",
        }),
      );
    }

    // Stop all audio playback instantly
    stopTts();
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch (e) {}
    });
    activeSourcesRef.current = [];
    pendingTimeoutsRef.current.forEach((t) => clearTimeout(t));
    pendingTimeoutsRef.current = [];
    nextStartTimeRef.current = 0;
    setSpeakingState(false);
    setActiveSpeakerName("");

    wakeAudio();
    setIsPitching(false);
    setVerdictPhase(false);
    setIsConcluding(false);
    setIsEvaluatingPitch(true);
    setLoadingStatus("Stopping recording...");

    if (verdictCountdownRef.current) clearInterval(verdictCountdownRef.current);
    if (verdictMaxTimerRef.current) clearTimeout(verdictMaxTimerRef.current);

    const isSoloReview = pitchConfig?.mode === "solo";
    const isCoachOrSolo =
      pitchConfig?.mode === "coach" || pitchConfig?.mode === "solo";
    const statusMessages = isCoachOrSolo
      ? [
          isSoloReview
            ? "Riley is reviewing your recording..."
            : "Riley is reviewing your session...",
          "Analyzing communication and clarity...",
          "Identifying areas for improvement...",
          isSoloReview
            ? "Finalizing your practice report..."
            : "Finalizing your coaching report...",
        ]
      : [
          "Panel is grading your pitch...",
          "Analyzing delivery and clarity...",
          "Calculating investor readiness...",
          "Finalizing your report...",
        ];
    let msgIndex = 0;
    statusIntervalRef.current = setInterval(() => {
      msgIndex = (msgIndex + 1) % statusMessages.length;
      setLoadingStatus(statusMessages[msgIndex]);
    }, 4000);

    fallbackTimerRef.current = setTimeout(() => {
      if (statusIntervalRef.current) clearInterval(statusIntervalRef.current);
      navigate("/dashboard", { replace: true });
    }, 300000);

    const stopAndEvaluate = async () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stopStream();
      }
      if (screenStream) {
        screenStream.getTracks().forEach((track) => track.stop());
      }
      if (isCapturing) stopCapture();

      setLoadingStatus("Panel is grading your pitch while audio uploads...");
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: "end_session",
          }),
        );
      }

      if (chunksRef.current && chunksRef.current.length > 0) {
        const firstChunk = chunksRef.current[0] as any;
        // AUDIO ONLY (req 1). The default is an audio container now, not
        // 'video/webm' — that old fallback made a perfectly good audio recording
        // arrive at storage labelled as a video, which is what the replay page
        // then failed to play.
        const mimeType = firstChunk.type || "audio/webm";
        const extension = mimeType.includes("mp4")
          ? "m4a"
          : mimeType.includes("ogg")
            ? "ogg"
            : "webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const formData = new FormData();
        // The field name, the route and the `videoUrl` response key are all
        // historical and deliberately unchanged — the mobile client and the
        // account-purge cleanup both still speak this contract. See
        // uploadController.uploadVideo for the same note.
        formData.append("video", blob, `pitch_${Date.now()}.${extension}`);

        uploadPromiseRef.current = new Promise<void>(async (resolve) => {
          try {
            const res = await authFetch("/api/upload-video", {
              method: "POST",
              body: formData,
            });
            const data = await res.json();
            if (data.videoUrl) {
              pendingRecordingRef.current = data.videoUrl;
              void attachPendingRecording();
            }
          } catch (err) {
            console.error("Audio upload failed:", err);
          } finally {
            resolve();
          }
        });
      }

      chunksRef.current = [];
    };

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.onstop = stopAndEvaluate;
      mediaRecorderRef.current.stop();
    } else {
      stopAndEvaluate();
    }
  };

  const visiblePersonas = pitchConfig
    ? getPersonas(pitchConfig.investorArchetype, pitchConfig.mode)
    : [];

  // ── Hint card visibility (req 12) ──────────────────────────────────────────
  // AUTOMATIC: between questions the card appears on its own, and the
  // `!isUserSpeaking` term ties the hide to the same VAD signal as the glow so it
  // vanishes the instant the founder answers (no separate timer/animation delay).
  // MANUAL: a press of the hint button overrides that in either direction and
  // keeps working for the rest of the question — see toggleTipVisibility.
  const tipAutoVisible =
    coachingTipsEnabled &&
    awaitingFounderTip &&
    !!currentTip &&
    !isUserSpeaking &&
    !isSpeaking;

  const showCoachingTip =
    isPitching &&
    !verdictPhase &&
    (tipVisibilityOverride === null
      ? tipAutoVisible
      : tipVisibilityOverride && coachingTipsEnabled);

  // The card the overlay renders. Falls back to the generic hint so the button is
  // never a no-op before the panel's first question.
  const visibleTip = currentTip || fallbackTip;

  // Ending is two taps: the first arms the button for a few seconds, the second
  // ends. A stray tap can't end a session. (Time-up still ends it on its own;
  // that path calls triggerConclusion directly.)
  const [endArmed, setEndArmed] = useState(false);
  useEffect(() => {
    if (!endArmed) return;
    const timer = window.setTimeout(() => setEndArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [endArmed]);
  const handleEndClick = () => {
    if (!endArmed) { setEndArmed(true); return; }
    setEndArmed(false);
    void triggerConclusion();
  };
  const endLabel = verdictPhase
    ? verdictPreliminary ? "Final feedback in report" : "Getting views…"
    : isConcluding ? "Ending…" : endArmed ? "Tap again to end" : "End session";

  // Who has the floor right now, from the server's conversation state (local
  // playback and the microphone refine it; an older server falls back to them).
  const floorStatus = conversationStatus({
    server: conversation,
    connected: isConnected,
    mode: pitchConfig?.mode,
    panelAudible: isSpeaking,
    speakerName: activeSpeakerName,
    founderSpeaking: isUserSpeaking,
    micMuted: isMicMuted,
  });
  const showFinishAnswer = floorStatus.canFinish && isPitching && !verdictPhase && !isConcluding;
  const floorTone = {
    panel: "text-brand-300",
    founder: "text-spot-300",
    working: "text-ink-300",
    idle: "text-ink-400",
  }[floorStatus.tone];
  // One sentence for screen readers about who has the floor right now.
  const voiceStatus = `${floorStatus.label}.`;

  if (!pitchConfig) {
    return (
      <div className="dark stage flex h-screen flex-col items-center justify-center px-6 text-center text-white">
        <AlertTriangle size={40} className="mb-5 text-spot-400" aria-hidden="true" />
        <h1 className="mb-2 font-display text-3xl font-semibold tracking-[-0.02em]">Set up your room first</h1>
        <p className="mb-7 max-w-sm text-ink-400">Choose a mode and tell the investors what you’re pitching, then come back in.</p>
        <Link to="/setup" className="btn-accent px-6 py-3">
          Go to setup
        </Link>
      </div>
    );
  }

  // ── Deck viewer component — scrollable, touch-friendly ───────────────────

  return (
    <div
      ref={rootRef}
      // The rehearsal room is a stage: dark in both themes on purpose, so the
      // founder's attention stays on the panel. `dark` here switches every
      // dark: variant below on, whatever the app theme is.
      className="dark stage relative flex h-screen max-h-screen flex-col overflow-hidden font-sans text-ink-50"
    >
      <p className="sr-only" role="status" aria-live="polite">{voiceStatus}</p>
      <FirstTimeTour
        tourKey="live-room"
        steps={[
          { title: "You're in the room", body: "Once you start, the simulated panel listens as you pitch. Speak naturally — they'll jump in with questions, for practice." },
          { title: "Practice hints", body: "When enabled in setup, a short practice hint can appear between Coach or Panel questions. Hints are recorded when shown and never change your score." },
          { title: "End when you're done", body: "Hit End Session to wrap up. Any live reactions are preliminary; your validated feedback appears in the report." },
        ]}
      />
      {timerGraceGranted && timerGraceSecondsLeft !== null && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-90 -translate-x-1/2 rounded-2xl border border-spot-300/40 bg-ink-950/90 px-4 py-3 text-white shadow-xl" role="status" aria-live="assertive">
          <div className="flex items-center gap-3">
            <svg className="h-12 w-12 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
              <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="3" />
              <circle
                cx="22" cy="22" r="18" fill="none" stroke="var(--color-spot-400)" strokeWidth="3" strokeLinecap="round"
                strokeDasharray="113.1"
                strokeDashoffset={113.1 * (1 - Math.max(0, timerGraceSecondsLeft) / Math.max(1, timerGraceTotalSeconds))}
              />
            </svg>
            <div>
              <p className="font-semibold">Time’s up — finish your thought</p>
              <p className="font-mono text-sm text-spot-200">{formatTime(timerGraceSecondsLeft)} remaining</p>
            </div>
          </div>
        </div>
      )}
      <AnimatePresence>
        {roomState !== "live" && (
          <motion.div
            exit={{ opacity: 0, scale: 1.1 }}
            className="stage absolute inset-0 z-100 flex flex-col items-center justify-center overflow-y-auto"
          >
            <ArcField rings={9} tone="light" className="pointer-events-none absolute -bottom-px left-1/2 w-[1100px] max-w-none -translate-x-1/2 opacity-[0.12]" />
            {roomState === "waiting" ? (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="relative flex max-w-lg flex-col items-center px-6 py-10 text-center"
              >
                <div className="mb-7 flex items-end gap-4" aria-hidden="true">
                  {pitchConfig.mode === "solo" ? (
                    <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-spot-300"><Mic size={28} /></span>
                  ) : (
                    visiblePersonas.map((persona) => (
                      <VoiceArcs key={persona.name} state="idle">
                        <InvestorAvatar name={persona.name} size="lg" />
                      </VoiceArcs>
                    ))
                  )}
                </div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-spot-300">
                  {MODE_LABELS[(pitchConfig.mode as keyof typeof MODE_LABELS) || "panel"] ?? "Rehearsal"}
                  {pitchConfig.mode !== "solo" && ` · ${getArchetypeLabel(pitchConfig.investorArchetype)}`}
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-[-0.03em] text-white md:text-4xl">
                  Take the stage when you’re ready
                </h2>
                <p className="mt-3 text-sm text-ink-300 md:text-base">
                  Your microphone will activate securely when you start the
                  session.
                </p>
                <div className="mt-6 flex max-w-md items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left">
                  <Volume2 size={17} className="mt-0.5 shrink-0 text-spot-300" aria-hidden="true" />
                  <p className="text-xs leading-relaxed text-ink-300 md:text-sm">
                    Find a quiet place before you begin. Background voices and
                    noise can interfere with how the AI hears your pitch.
                  </p>
                </div>
                <button
                  onClick={handleStartClick}
                  className="btn-accent mt-8 px-8 py-3.5 text-base"
                >
                  <Mic size={18} aria-hidden="true" /> Start the session
                </button>
                <Link to="/setup" className="mt-4 text-sm font-medium text-ink-400 hover:text-white">
                  Back to setup
                </Link>
              </motion.div>
            ) : roomState === "resume" ? (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="relative flex max-w-lg flex-col items-center px-6 text-center"
              >
                <span className="mb-6 flex h-16 w-16 items-center justify-center rounded-full border border-spot-400/30 bg-spot-400/10 text-spot-300" aria-hidden="true">
                  <Mic size={28} />
                </span>
                <h2 className="font-display text-3xl font-semibold tracking-[-0.03em] text-white md:text-4xl">
                  Resume your pitch
                </h2>
                <p className="mt-3 text-sm text-ink-300 md:text-base">
                  The page reloaded, but your session is still live. Your
                  transcript and timer were saved, so you can pick up right
                  where you left off.
                </p>
                <p className="tabular mt-4 font-display text-2xl font-semibold text-spot-200">
                  {formatTime(timeLeft)} <span className="font-sans text-sm font-normal text-ink-400">remaining</span>
                </p>
                <button
                  onClick={handleResumeClick}
                  className="btn-accent mt-7 px-8 py-3.5 text-base"
                >
                  Resume session
                </button>
              </motion.div>
            ) : (
              <div className="relative flex flex-col items-center px-4 text-center" role="status" aria-live="assertive">
                <p className="mb-6 text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-400">
                  The panel is taking their seats
                </p>
                <motion.div
                  key={countdown}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.2 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="tabular font-display text-8xl font-semibold tracking-[-0.04em] text-spot-300 md:text-9xl"
                >
                  {countdown === 0 ? "Pitch" : countdown}
                </motion.div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="relative flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] px-3 py-2.5 md:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <LogoMark size="sm" />
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-sm font-semibold text-white">
              {MODE_LABELS[(pitchConfig.mode as keyof typeof MODE_LABELS) || "panel"] ?? "Rehearsal"}
            </p>
            <p className="truncate text-xs text-ink-400">
              {pitchConfig.mode === "solo" ? "No interruptions" : getArchetypeLabel(pitchConfig.investorArchetype)}
            </p>
          </div>
          <div className="mx-1 hidden h-6 w-px bg-white/10 md:block" aria-hidden="true" />
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
              isConnected ? "bg-positive-500/10 text-positive-300" : "bg-clay-500/15 text-clay-300",
            )}
          >
            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", isConnected ? "bg-positive-400" : "bg-clay-400")} aria-hidden="true" />
            <span className="hidden sm:inline">{isConnected ? "Connected" : "Not connected"}</span>
            <span className="sr-only sm:hidden">{isConnected ? "Connected" : "Not connected"}</span>
          </div>

          {/* Attempt position for this pitch (req 13). Server-derived. */}
          <div className="hidden items-center gap-1.5 rounded-full bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-ink-300 md:flex">
            <Layers size={12} className="shrink-0 text-ink-400" aria-hidden="true" />
            <span className="tabular">Attempt {liveAttemptNumber} of {liveAttemptMax}</span>
          </div>
        </div>

        {(() => {
          // The last 3 minutes, or the last minute of a short (Free) session.
          const ending = timeLeft < ((pitchConfig?.duration || 15) <= 5 ? 60 : 180);
          return (
            <div
              className={cn(
                "absolute left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-xl px-3 py-1.5 transition-colors",
                ending ? "bg-clay-500/15 text-clay-200" : "bg-white/[0.06] text-white",
              )}
              role="timer"
              aria-label={`${formatTime(timeLeft)} remaining`}
            >
              {ending ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-clay-400" aria-hidden="true" /> : <Timer size={14} className="shrink-0 text-ink-400" aria-hidden="true" />}
              <span className="tabular font-display text-base font-semibold tracking-tight md:text-lg">{formatTime(timeLeft)}</span>
            </div>
          );
        })()}

        <div className="flex shrink-0 items-center gap-2.5">
          <div className="hidden text-right md:block">
            <p className="max-w-30 truncate text-sm font-semibold text-white">
              {userData.name}
            </p>
            <p className="text-xs text-ink-400">Founder</p>
          </div>
          <UserAvatar
            name={userData.name}
            avatarUrl={userData.avatarUrl}
            className="h-8 w-8 border-2 border-white/10 text-xs md:h-9 md:w-9 md:text-sm"
          />
        </div>
      </header>

      {/* ============================================================== */}
      {/* DESKTOP LAYOUT                                                  */}
      {/* ============================================================== */}
      <div className="hidden min-h-0 flex-1 flex-row gap-4 overflow-hidden p-4 lg:flex">
        {/* LEFT COLUMN: AI Panelists */}
        <div className="flex min-h-0 w-72 shrink-0 flex-col rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
          <div className="mb-3 shrink-0 px-1">
            <h3 className="text-sm font-semibold text-white">
              {pitchConfig.mode === "solo"
                ? "Solo practice"
                : pitchConfig.mode === "coach" ? "Your coach" : "The panel"}
            </h3>
            {pitchConfig.mode === "panel" && (
              <p className="mt-1 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
                Simulated practice feedback; no affiliation or endorsement.
              </p>
            )}
          </div>
          <div className="flex flex-1 flex-col gap-1 overflow-y-auto pr-1 custom-scrollbar">
            {pitchConfig.mode !== "solo" &&
              visiblePersonas.map((persona, idx) => (
                <AIPanelist
                  key={idx}
                  name={persona.name}
                  role={persona.role}
                  isActive={
                    isSpeaking &&
                    activeSpeakerName
                      .toLowerCase()
                      .includes(persona.name.toLowerCase())
                  }
                  interest={
                    pitchConfig.mode === "panel"
                      ? panelInterest[persona.name]
                      : undefined
                  }
                />
              ))}
            {pitchConfig.mode === "solo" && (
              <div className="mt-2 rounded-xl border border-dashed border-white/10 p-4 text-center text-sm leading-relaxed text-ink-400">
                No interruptions in this mode.
                <br /> Deliver your pitch end to end.
              </div>
            )}
          </div>
        </div>

        {/* CENTER COLUMN */}
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Main Viewing Area */}
          <div className="group/deck relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-950">
            {/* Verdict status indicator (inline, not overlay) */}
            {verdictPhase && (
              <div className="absolute right-4 top-4 z-30 flex items-center gap-2 rounded-full border border-spot-400/30 bg-ink-950/80 px-3.5 py-1.5 backdrop-blur-md" role="status">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-spot-400" aria-hidden="true" />
                <span className="text-xs font-semibold text-spot-100">
                  {activeSpeakerName
                    ? `${activeSpeakerName}: final view`
                    : "Panel deliberating…"}
                </span>
              </div>
            )}

            {effectiveMainView === "slide" ? (
              <div className="w-full h-full relative flex items-center justify-center rounded-3xl overflow-hidden">
                <DeckViewer
                  className="rounded-3xl"
                  isCapturing={isCapturing}
                  screenRef={setScreenRef}
                  deckUrl={resolvedDeckUrl}
                  pageCount={deckPageCount}
                  slide={currentSlide}
                  onSlideChange={setCurrentSlide}
                  /* Only the main, full-size instance owns the arrow keys —
                     the thumbnail must not react to them as well. */
                  captureKeyboard
                />
              </div>
            ) : (
              <div className="w-full h-full relative flex items-center justify-center rounded-3xl overflow-hidden">
                <CameraViewer
                  videoRef={setVideoRef}
                  stream={stream}
                  isCameraMuted={isCameraMuted}
                  isPitching={isPitching}
                  avatarUrl={userData.avatarUrl}
                  userName={userData.name}
                  isUserSpeaking={isUserSpeaking}
                />
              </div>
            )}

            {/* AWAITING_FOUNDER — Tip Card pops large over the main area
                regardless of deck/camera view. Conditionally mounted (no exit
                animation) so it vanishes the instant the founder speaks. */}
            {showCoachingTip && visibleTip && <TipCard tip={visibleTip} />}

            {/* "Unmute to speak." — the mic is muted and has been for ~10s, so
                the panel is hearing nothing (req 11). Pinned to the top edge,
                clear of the slide's fitted area. */}
            {showUnmuteHint && (
              <div className="absolute left-1/2 top-4 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-clay-600 px-4 py-2 text-white shadow-lg" role="status">
                <MicOff size={14} className="shrink-0" aria-hidden="true" />
                <span className="text-sm font-semibold">
                  Your mic is muted. Unmute to speak.
                </span>
              </div>
            )}
          </div>

          {/*
            SESSION CONTROLS — a sibling ROW below the slide, never an overlay.
            They used to be absolutely positioned inside the main area, where on a
            smaller laptop the bar sat squarely on top of the bottom third of the
            slide. Out here they cannot cover deck content at any window size, and
            the slide keeps the whole area it is given.
          */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-2">
            {/* Left group: view controls */}
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                onClick={() =>
                  setMainView((v) => (v === "slide" ? "camera" : "slide"))
                }
                disabled={isDeckHidden}
                title={
                  isDeckHidden
                    ? "Show the deck to swap views"
                    : "Swap the main view between your deck and your camera"
                }
                aria-label="Swap the main view"
                className={cn(roomCtrl, "w-auto gap-2 px-3")}
              >
                <ArrowRightLeft size={16} aria-hidden="true" />
                <span className="hidden text-xs font-medium xl:inline">Swap view</span>
              </button>

              {/* Deck panel hide/show (req 8) */}
              <button
                onClick={() => setIsDeckHidden((v) => !v)}
                title={
                  isDeckHidden
                    ? "Show the deck panel"
                    : "Hide the deck panel and give the space to the conversation"
                }
                aria-pressed={isDeckHidden}
                aria-label={isDeckHidden ? "Show deck" : "Hide deck"}
                className={cn(roomCtrl, "w-auto gap-2 px-3", isDeckHidden && "bg-white/[0.12] text-white")}
              >
                {isDeckHidden ? (
                  <PanelRightOpen size={16} aria-hidden="true" />
                ) : (
                  <PanelRightClose size={16} aria-hidden="true" />
                )}
                <span className="hidden text-xs font-medium xl:inline">
                  {isDeckHidden ? "Show deck" : "Hide deck"}
                </span>
              </button>

              {/* Slide position + arrows (req 5). Lives out here with the other
                  controls so the readout never sits over the slide itself. */}
              {!isDeckHidden &&
                effectiveMainView === "slide" &&
                deckIsPaginated &&
                !isCapturing && (
                  <SlideDeckControls
                    slide={currentSlide}
                    total={deckPageCount}
                    onSlideChange={setCurrentSlide}
                    className="pl-1"
                  />
                )}
            </div>

            {/* Right group: media + session controls */}
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                onClick={toggleCamera}
                aria-label={stream && !isCameraMuted ? "Turn camera off" : "Turn camera on"}
                aria-pressed={!!(stream && !isCameraMuted)}
                className={cn(roomCtrl, !(stream && !isCameraMuted) && "text-ink-400")}
              >
                {stream && !isCameraMuted ? (
                  <Video size={19} aria-hidden="true" />
                ) : (
                  <VideoOff size={19} aria-hidden="true" />
                )}
              </button>
              <button
                onClick={toggleMic}
                title={
                  isMicMuted
                    ? "Mic muted — the panel hears nothing. Unmute to speak."
                    : "Mute your mic (stays on this device — the panel is not told)"
                }
                aria-label={isMicMuted ? "Unmute microphone" : "Mute microphone"}
                aria-pressed={isMicMuted}
                className={cn(
                  roomCtrl,
                  !isMicMuted
                    ? "bg-spot-400 text-ink-950 hover:bg-spot-300"
                    : "bg-clay-500/20 text-clay-300 hover:bg-clay-500/30",
                  isUserSpeaking && !isMicMuted && "ring-4 ring-spot-400/30",
                )}
              >
                {!isMicMuted ? <Mic size={19} aria-hidden="true" /> : <MicOff size={19} aria-hidden="true" />}
              </button>
              {canScreenShare && (
                <button
                  onClick={toggleScreenShare}
                  aria-label={isCapturing ? "Stop sharing your screen" : "Share your screen"}
                  aria-pressed={isCapturing}
                  className={cn(roomCtrl, isCapturing && "bg-positive-500 text-white hover:bg-positive-600")}
                >
                  {isCapturing ? (
                    <Monitor size={19} aria-hidden="true" />
                  ) : (
                    <MonitorOff size={19} aria-hidden="true" />
                  )}
                </button>
              )}
              {pitchConfig.mode !== "solo" && (
                <button
                  onClick={toggleTipVisibility}
                  title={showCoachingTip ? "Hide practice hints" : "Show a practice hint for the current question"}
                  aria-label="Practice hints"
                  aria-pressed={showCoachingTip}
                  className={cn(
                    roomCtrl,
                    showCoachingTip
                      ? "bg-spot-400/25 text-spot-200 ring-2 ring-spot-400/40"
                      : coachingTipsEnabled
                        ? "text-spot-300"
                        : "text-ink-500 dark:text-ink-400",
                  )}
                >
                  <Lightbulb size={19} aria-hidden="true" />
                </button>
              )}

              {/* Full-screen presentation mode (req 9) */}
              <button
                onClick={toggleFullscreen}
                title={
                  isFullscreen
                    ? "Exit full screen"
                    : "Full screen — deck and panel only"
                }
                aria-label={isFullscreen ? "Exit full screen" : "Full screen"}
                aria-pressed={isFullscreen}
                className={cn(roomCtrl, isFullscreen && "bg-white/[0.12] text-white")}
              >
                {isFullscreen ? (
                  <Minimize2 size={19} aria-hidden="true" />
                ) : (
                  <Maximize2 size={19} aria-hidden="true" />
                )}
              </button>

              <div className="mx-1 h-8 w-px bg-white/10" aria-hidden="true" />
              <button
                onClick={handleEndClick}
                disabled={
                  (!isConnected && !isPitching) || isConcluding || verdictPhase
                }
                aria-live="polite"
                className={cn(
                  "flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 xl:px-5",
                  endArmed ? "bg-clay-500 text-white hover:bg-clay-600" : "bg-clay-500/15 text-clay-200 hover:bg-clay-500/25",
                )}
              >
                <VolumeX size={17} aria-hidden="true" />
                <span className="whitespace-nowrap">{endLabel}</span>
              </button>
            </div>
          </div>

          {/*
            Transcript / Chat Area.
            • Full-screen (req 9) hides it entirely — the brief lists the chat box
              and transcript panel among the things NOT to show.
            • With the deck hidden (req 8) it takes the freed space instead of
              leaving a gap: `flex-1` rather than a fixed 12rem.
          */}
          {!isFullscreen && (
            <div
              className={cn(
                "flex flex-col rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4",
                isDeckHidden ? "min-h-0 flex-1" : "h-52 shrink-0",
              )}
            >
              <div className="mb-2 flex shrink-0 items-center gap-2 text-xs font-semibold text-ink-400">
                <MessageSquare size={14} aria-hidden="true" /> Conversation
                {isPitching && !verdictPhase && (
                  <span className={cn("ml-auto flex items-center gap-1.5 font-medium", floorTone)}>
                    {isSpeaking ? (
                      <VoiceWaveform isActive />
                    ) : (
                      <span
                        className={cn("h-1.5 w-1.5 rounded-full bg-current", floorStatus.tone === "working" && "animate-pulse")}
                        aria-hidden="true"
                      />
                    )}
                    {floorStatus.label}
                    {showFinishAnswer && (
                      <button
                        type="button"
                        onClick={handleFinishAnswer}
                        className="ml-1 cursor-pointer rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/15"
                      >
                        Finish answer
                      </button>
                    )}
                  </span>
                )}
              </div>
              <div
                ref={desktopScrollRef}
                className="mb-3 flex-1 space-y-3.5 overflow-y-auto pr-2 custom-scrollbar"
                aria-label="Conversation transcript"
                aria-live="polite"
                aria-relevant="additions"
              >
                {messages.length === 0 ? (
                  <p className="mt-6 text-center text-sm text-ink-500 dark:text-ink-400">
                    {pitchConfig?.mode === "coach"
                      ? "Riley is ready. Start your pitch."
                      : pitchConfig?.mode === "solo"
                        ? "Practice mode is ready. Start your pitch."
                        : "The panel is ready. Start your pitch."}
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={cn(
                        "flex w-full",
                        m.type === "user" ? "justify-end" : "justify-start",
                      )}
                    >
                      <div
                        className={cn(
                          "flex max-w-[80%] flex-col",
                          m.type === "user" ? "items-end" : "items-start",
                        )}
                      >
                        <span className={cn("mb-1 px-1 text-[11px] font-semibold", m.type === "user" ? "text-spot-300" : investorTone(m.speaker).text)}>
                          {m.speaker ||
                            (m.type === "user" ? userData.name : "Panelist")}
                        </span>
                        <div
                          className={cn(
                            "px-3.5 py-2.5 text-sm leading-relaxed",
                            m.type === "user"
                              ? "rounded-2xl rounded-tr-md border border-spot-400/20 bg-spot-400/10 text-ink-50"
                              : "rounded-2xl rounded-tl-md bg-white/[0.06] text-ink-100",
                          )}
                        >
                          {m.text}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleSendChat}
                className={cn(
                  "mt-auto flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-ink-950/60 p-1.5",
                  verdictPhase && "pointer-events-none opacity-50",
                )}
              >
                <label htmlFor="room-chat-desktop" className="sr-only">Type a message to the panel</label>
                <input
                  id="room-chat-desktop"
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    verdictPhase
                      ? verdictPreliminary
                        ? "Live reactions are preliminary…"
                        : "The panel is preparing feedback…"
                      : "Type instead of speaking…"
                  }
                  disabled={verdictPhase}
                  className="flex-1 border-none bg-transparent px-3 text-sm text-white outline-none placeholder:text-ink-500 focus:ring-0 disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={!isConnected || verdictPhase}
                  aria-label="Send message"
                  className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send size={14} aria-hidden="true" /> Send
                </button>
              </form>
            </div>
          )}
        </div>

        {/*
          RIGHT COLUMN — secondary panels.
          Full-screen mode (req 9) drops the whole column: the live session
          monitor and the data chart are exactly the "secondary/live session
          monitor" the brief says not to show while presenting. The center column
          then expands into the width on its own (it is `flex-1`).
        */}
        {!isFullscreen && (
          <div className="flex min-h-0 w-80 shrink-0 flex-col gap-3 overflow-y-auto pr-1 custom-scrollbar xl:w-96">
            {/* Deck/Camera Preview (thumbnail, swaps on click). Hidden along with
                the deck panel (req 8) — with no deck there is nothing to swap. */}
            {!isDeckHidden && (
              <div
                role="button"
                tabIndex={0}
                aria-label="Swap the main view"
                className="group relative h-40 shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-950"
                onClick={() =>
                  setMainView((v) => (v === "slide" ? "camera" : "slide"))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setMainView((v) => (v === "slide" ? "camera" : "slide"));
                  }
                }}
              >
                {mainView === "camera" ? (
                  <div className="w-full h-full pointer-events-none">
                    {/* Thumbnail: same slide as the main view, no arrows and no
                        keyboard — it mirrors, it does not navigate. */}
                    <DeckViewer
                      className="rounded-3xl"
                      isCapturing={isCapturing}
                      screenRef={setScreenRef}
                      deckUrl={resolvedDeckUrl}
                      pageCount={deckPageCount}
                      slide={currentSlide}
                      showControls={false}
                    />
                  </div>
                ) : (
                  <div className="w-full h-full pointer-events-none">
                    <CameraViewer
                      videoRef={setVideoRef}
                      stream={stream}
                      isCameraMuted={isCameraMuted}
                      isPitching={isPitching}
                      avatarUrl={userData.avatarUrl}
                      userName={userData.name}
                      isUserSpeaking={isUserSpeaking}
                    />
                  </div>
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <span className="flex items-center gap-2 text-sm font-medium text-white">
                    <ArrowRightLeft size={16} aria-hidden="true" /> Show in main view
                  </span>
                </div>
              </div>
            )}

            {/* Session status, in plain words */}
            <div className="shrink-0 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <Activity size={15} className="text-ink-400" aria-hidden="true" /> Session
              </h4>
              <dl className="space-y-2.5">
                {[
                  { label: "Panel connection", val: isConnected ? "Connected" : "Not connected", tone: isConnected ? "ok" : "bad" },
                  { label: "Microphone", val: stream && !isMicMuted ? "On" : "Muted", tone: stream && !isMicMuted ? "ok" : "bad" },
                  { label: "Camera", val: stream ? "On" : "Off", tone: stream ? "ok" : "off" },
                  { label: "Screen share", val: isCapturing ? "Sharing" : "Off", tone: isCapturing ? "ok" : "off" },
                ].map(({ label, val, tone }) => (
                  <div key={label} className="flex items-center justify-between text-sm">
                    <dt className="text-ink-400">{label}</dt>
                    <dd className={cn("flex items-center gap-1.5 font-medium", tone === "ok" ? "text-positive-300" : tone === "bad" ? "text-clay-300" : "text-ink-500 dark:text-ink-400")}>
                      <span className={cn("h-1.5 w-1.5 rounded-full", tone === "ok" ? "bg-positive-400" : tone === "bad" ? "bg-clay-400" : "bg-ink-600")} aria-hidden="true" />
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* MOBILE & TABLET LAYOUT                                         */}
      {/* ============================================================== */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden">
        {/* Tab 1: Room */}
        {activeMobileTab === "room" && (
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2">
            {/* Video + Controls card */}
            <div className="flex shrink-0 flex-col rounded-2xl border border-white/[0.07] bg-white/[0.025] p-2">
              {/* Screen container */}
              <div className="relative flex h-[42vh] w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.07] bg-ink-950">
                {/* Verdict status badge on mobile */}
                {verdictPhase && (
                  <div className="absolute right-2 top-2 z-30 flex items-center gap-1.5 rounded-full border border-spot-400/30 bg-ink-950/80 px-3 py-1 backdrop-blur-md" role="status">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-spot-400" aria-hidden="true" />
                    <span className="text-[11px] font-semibold text-spot-100">
                      {activeSpeakerName
                        ? `${activeSpeakerName}: final view`
                        : "Deliberating…"}
                    </span>
                  </div>
                )}

                {/* Mobile keeps `mainView` directly: there is no side-by-side
                    deck panel here, so there is no hide-deck control either, and
                    the swap button must always mean something. */}
                {mainView === "slide" ? (
                  <div className="w-full h-full relative group/deck">
                    <DeckViewer
                      className="rounded-xl"
                      isCapturing={isCapturing}
                      screenRef={setScreenRef}
                      deckUrl={resolvedDeckUrl}
                      pageCount={deckPageCount}
                      slide={currentSlide}
                      onSlideChange={setCurrentSlide}
                    />
                    {/* Camera PIP */}
                    <div
                      onClick={() => setMainView("camera")}
                      className="absolute bottom-2 right-2 w-20 h-14 sm:w-28 rounded-lg border border-white/20 shadow-xl overflow-hidden cursor-pointer z-20 hover:scale-105 transition-all bg-black/80 flex items-center justify-center"
                    >
                      <video
                        ref={setVideoRef}
                        autoPlay
                        muted
                        playsInline
                        className={cn(
                          "w-full h-full object-cover transition-opacity duration-300",
                          stream && !isCameraMuted
                            ? "opacity-100"
                            : "opacity-0 absolute pointer-events-none",
                        )}
                      />
                      {(!stream || isCameraMuted) && (
                        <div className="flex flex-col items-center justify-center text-white/40">
                          <VideoOff size={12} />
                          <span className="text-[6px] font-bold uppercase tracking-wider mt-0.5">
                            Off
                          </span>
                        </div>
                      )}
                      {isPitching && stream && !isCameraMuted && (
                        <div className="absolute top-1 right-1 bg-clay-500 w-1.5 h-1.5 rounded-full animate-pulse" />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="w-full h-full relative">
                    <CameraViewer
                      videoRef={setVideoRef}
                      stream={stream}
                      isCameraMuted={isCameraMuted}
                      isPitching={isPitching}
                      avatarUrl={userData.avatarUrl}
                      userName={userData.name}
                      isUserSpeaking={isUserSpeaking}
                    />
                    {/* Slides PIP */}
                    <div
                      onClick={() => setMainView("slide")}
                      className="absolute bottom-2 right-2 w-20 h-14 sm:w-28 rounded-lg border border-white/20 shadow-xl overflow-hidden cursor-pointer z-20 hover:scale-105 transition-all bg-black/80 flex items-center justify-center"
                    >
                      {isCapturing ? (
                        <video
                          ref={setScreenRef}
                          autoPlay
                          muted
                          playsInline
                          className="w-full h-full object-contain pointer-events-none"
                        />
                      ) : pitchConfig.selectedDeck ? (
                        // Mirrors the main view's slide rather than showing the
                        // whole scrolling document at thumbnail size.
                        <div className="w-full h-full pointer-events-none opacity-80">
                          <DeckViewer
                            deckUrl={resolvedDeckUrl}
                            pageCount={deckPageCount}
                            slide={currentSlide}
                            showControls={false}
                          />
                        </div>
                      ) : (
                        <MonitorOff size={14} className="text-white/40" />
                      )}
                    </div>
                  </div>
                )}

                {/* AWAITING_FOUNDER — Tip Card over the mobile main area. */}
                {showCoachingTip && visibleTip && <TipCard tip={visibleTip} />}

                {/* Req 11: the mic mute is local, so nothing tells the panel the
                    founder is muted. This is what tells the FOUNDER. */}
                {showUnmuteHint && (
                  <div className="absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-clay-600 px-3 py-1.5 text-white shadow-lg" role="status">
                    <MicOff size={12} className="shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold">
                      Mic muted. Unmute to speak.
                    </span>
                  </div>
                )}

                <button
                  onClick={() =>
                    setMainView((v) => (v === "slide" ? "camera" : "slide"))
                  }
                  aria-label="Swap the main view"
                  className="absolute left-2 top-2 z-20 flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-black/60 px-2.5 py-1.5 text-white backdrop-blur-md transition-colors hover:bg-black/80"
                >
                  <ArrowRightLeft size={12} aria-hidden="true" />
                  <span className="text-[11px] font-medium">Swap</span>
                </button>
              </div>

              {/*
                Slide position + arrows, OUTSIDE the slide surface (req 7). On a
                phone the surface is small enough that an overlaid control would
                cover a meaningful part of the slide, so the canonical readout
                lives in its own strip under it.
              */}
              {mainView === "slide" && deckIsPaginated && !isCapturing && (
                <SlideDeckControls
                  slide={currentSlide}
                  total={deckPageCount}
                  onSlideChange={setCurrentSlide}
                  className="mt-2"
                  compact
                />
              )}

              {/* Controls row */}
              <div className="mt-2 flex w-full items-center justify-center gap-1.5">
                <button
                  onClick={toggleCamera}
                  aria-label={stream && !isCameraMuted ? "Turn camera off" : "Turn camera on"}
                  aria-pressed={!!(stream && !isCameraMuted)}
                  className={cn(roomCtrl, !(stream && !isCameraMuted) && "text-ink-400")}
                >
                  {stream && !isCameraMuted ? (
                    <Video size={18} aria-hidden="true" />
                  ) : (
                    <VideoOff size={18} aria-hidden="true" />
                  )}
                </button>
                <button
                  onClick={toggleMic}
                  title={
                    isMicMuted
                      ? "Microphone muted (local only — the panel is not told)"
                      : "Mute microphone (local only)"
                  }
                  aria-label={isMicMuted ? "Unmute microphone" : "Mute microphone"}
                  aria-pressed={isMicMuted}
                  className={cn(
                    roomCtrl,
                    !isMicMuted
                      ? "bg-spot-400 text-ink-950 hover:bg-spot-300"
                      : "bg-clay-500/20 text-clay-300",
                    isUserSpeaking && !isMicMuted && "ring-4 ring-spot-400/30",
                  )}
                >
                  {!isMicMuted ? <Mic size={18} aria-hidden="true" /> : <MicOff size={18} aria-hidden="true" />}
                </button>
                <button
                  onClick={toggleScreenShare}
                  aria-label={isCapturing ? "Stop sharing your screen" : "Share your screen"}
                  aria-pressed={isCapturing}
                  className={cn(roomCtrl, isCapturing && "bg-positive-500 text-white")}
                >
                  {isCapturing ? (
                    <Monitor size={18} aria-hidden="true" />
                  ) : (
                    <MonitorOff size={18} aria-hidden="true" />
                  )}
                </button>
                {pitchConfig.mode !== "solo" && (
                  <>
                    {/* Same practice-hint control as desktop. */}
                    <button
                      onClick={toggleTipVisibility}
                      title={showCoachingTip ? "Hide practice hints" : "Show a practice hint"}
                      aria-label="Practice hints"
                      aria-pressed={showCoachingTip}
                      className={cn(
                        roomCtrl,
                        showCoachingTip
                          ? "bg-spot-400/25 text-spot-200 ring-2 ring-spot-400/40"
                          : coachingTipsEnabled
                            ? "text-spot-300"
                            : "text-ink-500 dark:text-ink-400",
                      )}
                    >
                      <Lightbulb size={18} aria-hidden="true" />
                    </button>
                    <div className="mx-0.5 h-6 w-px shrink-0 bg-white/10" aria-hidden="true" />
                  </>
                )}
                <button
                  onClick={handleEndClick}
                  disabled={
                    (!isConnected && !isPitching) ||
                    isConcluding ||
                    verdictPhase
                  }
                  aria-live="polite"
                  className={cn(
                    "flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                    endArmed ? "bg-clay-500 text-white" : "bg-clay-500/15 text-clay-200",
                  )}
                >
                  <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{endLabel}</span>
                </button>
              </div>

              <p className="mt-1.5 text-center text-[11px] text-ink-500 dark:text-ink-400">
                {mainView === "slide"
                  ? "Tap the small preview to swap views"
                  : "Tap the small preview to see your deck"}
              </p>
            </div>

            {/* Chat messages */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
              <div className="mb-2 flex shrink-0 items-center gap-2 text-xs font-semibold text-ink-400">
                <MessageSquare size={13} aria-hidden="true" /> Conversation
                {/* Attempt position (req 13) — server-derived, same numbers as
                    the desktop header badge. */}
                <span className="tabular flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-ink-300">
                  <Layers size={10} className="shrink-0 text-ink-400" aria-hidden="true" />
                  Attempt {liveAttemptNumber} of {liveAttemptMax}
                </span>
                {isPitching && !verdictPhase && (
                  <span className={cn("ml-auto flex items-center gap-1 text-[11px] font-medium", floorTone)}>
                    {isSpeaking ? (
                      <VoiceWaveform isActive />
                    ) : (
                      <span
                        className={cn("h-1.5 w-1.5 rounded-full bg-current", floorStatus.tone === "working" && "animate-pulse")}
                        aria-hidden="true"
                      />
                    )}
                    {floorStatus.label}
                    {showFinishAnswer && (
                      <button
                        type="button"
                        onClick={handleFinishAnswer}
                        className="ml-1 cursor-pointer rounded-lg bg-white/10 px-2 py-0.5 font-semibold text-white"
                      >
                        Finish
                      </button>
                    )}
                  </span>
                )}
              </div>
              <div
                ref={mobileEmbeddedScrollRef}
                className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1 custom-scrollbar"
                aria-label="Conversation transcript"
                aria-live="polite"
                aria-relevant="additions"
              >
                {messages.length === 0 ? (
                  <p className="mt-4 text-center text-sm text-ink-500 dark:text-ink-400">
                    {pitchConfig?.mode === "coach"
                      ? "Riley is ready. Start your pitch."
                      : pitchConfig?.mode === "solo"
                        ? "Practice mode is ready. Start your pitch."
                        : "The panel is ready. Start your pitch."}
                  </p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={cn(
                        "flex w-full",
                        m.type === "user" ? "justify-end" : "justify-start",
                      )}
                    >
                      <div
                        className={cn(
                          "flex flex-col max-w-[85%]",
                          m.type === "user" ? "items-end" : "items-start",
                        )}
                      >
                        <span className={cn("mb-0.5 px-1 text-[11px] font-semibold", m.type === "user" ? "text-spot-300" : investorTone(m.speaker).text)}>
                          {m.speaker ||
                            (m.type === "user" ? userData.name : "Panelist")}
                        </span>
                        <div
                          className={cn(
                            "px-3 py-2 text-sm leading-relaxed",
                            m.type === "user"
                              ? "rounded-xl rounded-tr-md border border-spot-400/20 bg-spot-400/10 text-ink-50"
                              : "rounded-xl rounded-tl-md bg-white/[0.06] text-ink-100",
                          )}
                        >
                          {m.text}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleSendChat}
                className="mt-2 flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-ink-950/60 p-1"
              >
                <label htmlFor="room-chat-mobile" className="sr-only">Type a message to the panel</label>
                <input
                  id="room-chat-mobile"
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Type instead of speaking…"
                  className="min-w-0 flex-1 border-none bg-transparent px-2 text-sm text-white outline-none placeholder:text-ink-500 focus:ring-0"
                />
                <button
                  type="submit"
                  disabled={!isConnected}
                  aria-label="Send message"
                  className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/15 disabled:opacity-40"
                >
                  <Send size={14} aria-hidden="true" /> Send
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Tab 2: Panelists */}
        {activeMobileTab === "panelists" && (
          <div className="m-2 flex h-[60vh] min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
            <div className="mb-3 shrink-0">
              <h3 className="text-sm font-semibold text-white">
                {pitchConfig.mode === "solo"
                  ? "Solo practice"
                  : pitchConfig.mode === "coach" ? "Your coach" : "The panel"}
              </h3>
              <p className="mt-0.5 text-xs text-ink-400">
                {pitchConfig.mode === "solo"
                  ? "No interruptions"
                  : getArchetypeLabel(pitchConfig.investorArchetype)}
              </p>
              {pitchConfig.mode === "panel" && (
                <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
                  Simulated practice feedback; no affiliation or endorsement.
                </p>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1 custom-scrollbar">
              {pitchConfig.mode !== "solo" ? (
                <div className="flex flex-col gap-1 pb-4">
                  {visiblePersonas.map((persona, idx) => (
                    <AIPanelist
                      key={idx}
                      name={persona.name}
                      role={persona.role}
                      isActive={
                        isSpeaking &&
                        activeSpeakerName
                          .toLowerCase()
                          .includes(persona.name.toLowerCase())
                      }
                      interest={
                        pitchConfig.mode === "panel"
                          ? panelInterest[persona.name]
                          : undefined
                      }
                    />
                  ))}
                </div>
              ) : (
                <div className="mt-6 rounded-xl border border-dashed border-white/10 p-8 text-center text-sm leading-relaxed text-ink-400">
                  No interruptions in this mode.
                  <br /> Deliver your pitch end to end.
                </div>
              )}
            </div>
            {/* Verdict messages in panelists tab when verdict phase active */}
            {verdictPhase && (verdictMessages.length > 0 || verdictPreliminary) && (
              <div className="mt-3 shrink-0">
                <p className="mb-2 text-xs font-semibold text-spot-200">
                  {verdictPreliminary ? "Live reactions · preliminary" : "Simulated panel views"}
                </p>
                {verdictPreliminary && preliminaryVerdictText && (
                  <div className="mb-2 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-xs text-ink-300">
                    <span className="mr-1 font-semibold text-spot-200">Preliminary:</span>
                    {preliminaryVerdictText}
                  </div>
                )}
                <div className="max-h-36 space-y-2 overflow-y-auto">
                  {verdictMessages.map((vm, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2.5 rounded-xl bg-white/[0.05] p-2.5"
                    >
                      <InvestorAvatar name={vm.speaker} size="xs" />
                      <div className="text-xs leading-relaxed">
                        <span
                          className={cn(
                            "mr-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold capitalize",
                            vm.verdict === "invest"
                              ? "bg-positive-500/20 text-positive-300"
                              : vm.verdict === "pass"
                                ? "bg-clay-500/20 text-clay-300"
                                : "bg-spot-500/20 text-spot-200",
                          )}
                        >
                          {vm.verdict}
                        </span>
                        <span className="text-ink-300">
                          {vm.text}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Session status */}
        {activeMobileTab === "vitals" && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2 custom-scrollbar">
            <div className="shrink-0 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <Activity size={15} className="text-ink-400" aria-hidden="true" /> Session
              </h4>
              <dl className="space-y-3">
                {[
                  { label: "Panel connection", val: isConnected ? "Connected" : "Not connected", tone: isConnected ? "ok" : "bad" },
                  { label: "Microphone", val: stream && !isMicMuted ? "On" : "Muted", tone: stream && !isMicMuted ? "ok" : "bad" },
                  { label: "Camera", val: stream ? "On" : "Off", tone: stream ? "ok" : "off" },
                  { label: "Screen share", val: isCapturing ? "Sharing" : "Off", tone: isCapturing ? "ok" : "off" },
                  { label: "Attempt", val: `${liveAttemptNumber} of ${liveAttemptMax}`, tone: "off" },
                ].map(({ label, val, tone }) => (
                  <div key={label} className="flex items-center justify-between text-sm">
                    <dt className="text-ink-400">{label}</dt>
                    <dd className={cn("tabular flex items-center gap-1.5 font-medium", tone === "ok" ? "text-positive-300" : tone === "bad" ? "text-clay-300" : "text-ink-300")}>
                      {tone !== "off" && <span className={cn("h-1.5 w-1.5 rounded-full", tone === "ok" ? "bg-positive-400" : "bg-clay-400")} aria-hidden="true" />}
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* MOBILE BOTTOM TAB BAR                                          */}
      {/* ============================================================== */}
      <nav className="z-30 flex shrink-0 items-center justify-around border-t border-white/[0.07] bg-ink-950/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden" aria-label="Room views">
        {[
          { tab: "room", icon: <Video size={19} aria-hidden="true" />, label: "Room" },
          { tab: "panelists", icon: <Users size={19} aria-hidden="true" />, label: pitchConfig.mode === "coach" ? "Coach" : "Panel" },
          { tab: "vitals", icon: <Activity size={19} aria-hidden="true" />, label: "Session" },
        ].map(({ tab, icon, label }) => (
          <button
            key={tab}
            onClick={() => setActiveMobileTab(tab as any)}
            aria-current={activeMobileTab === tab ? "page" : undefined}
            className={cn(
              "flex min-h-12 min-w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-[11px] font-medium transition-colors",
              activeMobileTab === tab ? "text-white" : "text-ink-500 dark:text-ink-400",
            )}
          >
            <span className={cn(activeMobileTab === tab && "text-spot-300")}>{icon}</span>
            {label}
          </button>
        ))}
      </nav>

      <AnimatePresence>
        {isEvaluatingPitch && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="stage absolute inset-0 z-100 flex flex-col items-center justify-center p-6 text-center"
            role="status"
            aria-live="polite"
          >
            <ArcField rings={7} tone="light" draw className="mb-8 w-56 opacity-60" />
            <h2 className="mb-3 font-display text-2xl font-semibold tracking-[-0.02em] text-white md:text-3xl">
              {loadingStatus}
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-ink-300">
              Hang tight while the panel reviews your answers and prepares your
              feedback.
            </p>
            <Loader2 className="mt-6 animate-spin text-spot-300" size={20} aria-hidden="true" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
