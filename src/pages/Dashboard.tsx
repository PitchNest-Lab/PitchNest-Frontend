import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ChevronRight,
  Play,
  RotateCcw,
  Trash2,
  Loader2,
  Users,
  Target,
  User,
  FileText,
  Mic,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "../lib/utils";
import { Skeleton } from "../components/Skeleton";
import { useAuth } from "../contexts/AuthContext";
import { FirstTimeTour } from "../components/FirstTimeTour";
import { TrialEndedNotice } from "../components/TrialEndedNotice";
import { getSessionMode, MODE_BADGE_CLASSES, MODE_LABELS, type SessionMode } from "../lib/sessionMode";
import { legacyOverall } from "../lib/sessionScores";
import { comparableScoreDeltas, sessionVersionOf, v2Headline } from "../lib/sessionComparisons";
import { buildRepitchState } from "../lib/repitch";
import { ArcField, ScoreArc } from "../components/brand/Arcs";

const DASHBOARD_TOUR_STEPS = [
  {
    title: "Welcome to PitchNest",
    body: "This is your home base. A 30-second tour of where everything lives; you can skip any time.",
  },
  {
    title: "Start a rehearsal here",
    body: "Set up a session and pitch live to the AI investors, in Panel, Coach or Solo mode.",
    target: '[data-tour="dashboard-start"]',
  },
  {
    title: "Your practice at a glance",
    body: "How often you've rehearsed and your latest result, so you can see yourself improving.",
    target: '[data-tour="dashboard-stats"]',
  },
  {
    title: "Revisit past pitches",
    body: "Every session lands here. Open one to read the full report or replay the conversation.",
    target: '[data-tour="dashboard-recent"]',
  },
];

const MODE_ICON: Record<SessionMode, typeof Users> = { panel: Users, coach: Target, solo: User };

// The v1 overall from the shared definition; 0 (shown as "no score") when the
// session has none (failed, too short, or scored with Evaluation V2).
function getOverallScore(report: any): number {
  return legacyOverall(report) ?? 0;
}

function formatDate(timestamp: string): string {
  try {
    return new Date(timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return "Unknown";
  }
}

function relativeDay(timestamp: string | undefined): string {
  if (!timestamp) return "—";
  const then = new Date(timestamp);
  if (Number.isNaN(then.getTime())) return "—";
  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return then.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

type ScoreSummary =
  | { kind: "v2"; pp: number | null; ir: number | null }
  | { kind: "v1"; overall: number }
  | { kind: "none" };

function scoreSummary(session: any): ScoreSummary {
  const version = sessionVersionOf(session);
  if (version === "v2") {
    const h = v2Headline(session);
    return { kind: "v2", pp: h.pp, ir: h.ir };
  }
  if (version === "v1") {
    const overall = getOverallScore(session.evaluation_report);
    return overall > 0 ? { kind: "v1", overall } : { kind: "none" };
  }
  return { kind: "none" };
}

// --- Components ---
const RecentPitchRow = ({
  session,
  isSelected,
  onSelectToggle,
}: {
  session: any;
  isSelected: boolean;
  onSelectToggle: (id: number) => void;
  key?: React.Key;
}) => {
  const id = session.id as number;
  const name = session.business_name || "Untitled pitch";
  const mode = getSessionMode(session);
  const ModeIcon = MODE_ICON[mode];
  const summary = scoreSummary(session);
  const version = sessionVersionOf(session);
  // Server-attached attempt state; fallback keeps old cached rows rendering.
  // The limit itself is enforced server-side.
  const att = session.attempts || { attemptsUsed: 1, maxAttempts: 5, attemptsExhausted: false };
  const attemptsUsed = Number(att.attemptsUsed) || 1;
  const maxAttempts = Number(att.maxAttempts) || 5;
  const pending = version === "v2" && summary.kind === "v2" && summary.pp === null && summary.ir === null;

  return (
    <li className="group relative flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-ink-50/80 dark:hover:bg-ink-800/40 sm:gap-4 sm:px-5">
      <input
        type="checkbox"
        checked={isSelected}
        onChange={() => onSelectToggle(id)}
        aria-label={`Select ${name}`}
        className="relative z-10 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand-600"
      />

      <span className={cn("hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border sm:flex", MODE_BADGE_CLASSES[mode])} aria-hidden="true">
        <ModeIcon size={18} />
      </span>

      <div className="min-w-0 flex-1">
        <Link to={`/report?session=${id}`} className="block truncate text-sm font-semibold text-ink-950 after:absolute after:inset-0 dark:text-ink-50">
          {name}
        </Link>
        <p className="mt-0.5 truncate text-xs text-ink-500 dark:text-ink-400">
          {formatDate(session.created_at)} · {MODE_LABELS[mode]} · Attempt {attemptsUsed} of {maxAttempts}
        </p>
      </div>

      <div className="hidden shrink-0 text-right sm:block">
        {summary.kind === "v2" && !pending ? (
          <div className="tabular flex gap-4 text-xs text-ink-500 dark:text-ink-400">
            <span>Pitch <strong className="ml-0.5 text-sm font-semibold text-ink-950 dark:text-ink-50">{summary.pp ?? "—"}</strong></span>
            <span>Readiness <strong className="ml-0.5 text-sm font-semibold text-ink-950 dark:text-ink-50">{summary.ir ?? "—"}</strong></span>
          </div>
        ) : summary.kind === "v1" ? (
          <span className="tabular text-xs text-ink-500 dark:text-ink-400">Score <strong className="ml-0.5 text-sm font-semibold text-ink-950 dark:text-ink-50">{summary.overall}</strong></span>
        ) : pending ? (
          <span className="chip border-spot-200 bg-spot-50 text-spot-800 dark:border-spot-400/25 dark:bg-spot-400/10 dark:text-spot-300">Assessment pending</span>
        ) : (
          <span className="text-xs text-ink-500 dark:text-ink-400">No score</span>
        )}
      </div>

      {att.attemptsExhausted && (
        <Link
          to={`/replay?session=${id}`}
          className="relative z-10 hidden shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-700 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800 md:inline-flex"
        >
          <Play size={12} fill="currentColor" aria-hidden="true" /> Replay
        </Link>
      )}

      <ChevronRight size={16} className="shrink-0 text-ink-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </li>
  );
};

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-xs font-medium text-ink-500 dark:text-ink-400">{label}</p>
      <p className="tabular mt-1.5 font-display text-2xl font-semibold tracking-tight text-ink-950 dark:text-ink-50">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-500 dark:text-ink-400">{hint}</p>}
    </div>
  );
}

function Delta({ value }: { value: number | null }) {
  if (value === null || value === 0) return null;
  return (
    <span className={cn("tabular text-xs font-semibold", value > 0 ? "text-positive-700 dark:text-positive-400" : "text-clay-600 dark:text-clay-400")}>
      {value > 0 ? `+${value}` : value}
    </span>
  );
}

// --- Main Dashboard Component ---
export default function Dashboard() {
  const { user, authFetch } = useAuth();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleSelectToggle = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete the ${selectedIds.length} selected pitch sessions?`)) return;

    setIsDeleting(true);
    try {
      await Promise.all(selectedIds.map((id) => authFetch(`/api/sessions/${id}`, { method: "DELETE" })));
      setSessions((prev) => prev.filter((s) => !selectedIds.includes(s.id)));
      setSelectedIds([]);
    } catch (err) {
      console.error("Failed to delete sessions:", err);
    } finally {
      setIsDeleting(false);
    }
  };

  useEffect(() => {
    const fetchSessions = async () => {
      try {
        const res = await authFetch("/api/sessions");
        if (res.ok) {
          const data = await res.json();
          setSessions(data);
        }
      } catch (err) {
        console.error("Failed to fetch sessions:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchSessions();
  }, []);

  const recentSessions = sessions.slice(0, 5);
  const totalPitches = sessions.length;
  const now = new Date();
  const thisMonth = sessions.filter((s) => {
    const d = new Date(s.created_at);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }).length;

  const latest = sessions[0];
  const latestSummary: ScoreSummary = latest ? scoreSummary(latest) : { kind: "none" };
  const latestReport = latest?.evaluation_report;
  const latestAttempts = latest?.attempts;
  const canRepitch = Boolean(latest && latestAttempts?.canStartNewAttempt);
  // Compare with the previous session only when it is the same business and the
  // engine says the two are comparable (same version, mode and evidence cohort).
  const previous = sessions[1];
  const deltas = latest && previous && (latest.business_name || "") === (previous.business_name || "")
    ? comparableScoreDeltas(latest, previous)
    : { overall: null, pitchPerformance: null, investmentReadiness: null };

  const firstName = (user?.name || "Founder").trim().split(/\s+/)[0];
  const latestResult =
    latestSummary.kind === "v2" && (latestSummary.pp !== null || latestSummary.ir !== null)
      ? <span className="text-xl">{latestSummary.pp ?? "—"}<span className="mx-1 text-ink-400">/</span>{latestSummary.ir ?? "—"}</span>
      : latestSummary.kind === "v1"
        ? latestSummary.overall
        : "—";
  const latestResultHint =
    latestSummary.kind === "v2" && (latestSummary.pp !== null || latestSummary.ir !== null)
      ? "Pitch / Readiness"
      : latestSummary.kind === "v1" ? "Out of 100" : totalPitches > 0 ? "Not scored yet" : "After your first session";

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16">
      <FirstTimeTour tourKey="dashboard" steps={DASHBOARD_TOUR_STEPS} />

      {/* Welcome */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="stage relative overflow-hidden rounded-3xl px-6 py-8 sm:px-10 sm:py-11"
        aria-labelledby="dashboard-title"
      >
        <ArcField rings={7} tone="light" className="absolute -bottom-px -right-24 hidden w-[560px] max-w-none opacity-25 md:block" />
        <div className="relative max-w-xl">
          <p className="text-sm text-ink-300">Good to see you, {firstName}.</p>
          <h1 id="dashboard-title" className="mt-2 font-display text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-[2.6rem]">
            Ready for your next big pitch?
          </h1>
          <p className="mt-3 max-w-lg leading-relaxed text-ink-300">
            {totalPitches > 0
              ? `You've rehearsed ${totalPitches} time${totalPitches !== 1 ? "s" : ""}. Pick up where you left off, or set up a fresh room.`
              : "Pick a mode, choose your investors and pitch out loud. Your feedback is ready minutes after you finish."}
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link to="/setup" data-tour="dashboard-start" className="btn-accent px-5 py-3">
              <Mic size={17} aria-hidden="true" /> Start a rehearsal
            </Link>
            {canRepitch && (
              <button
                type="button"
                onClick={() => navigate("/setup", { state: { repitch: buildRepitchState(latest) } })}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span className="truncate">Pitch “{latest.business_name || "your last pitch"}” again</span>
              </button>
            )}
          </div>
        </div>
      </motion.section>

      {/* Says what happened when the trial lapses. Renders nothing at any other
          time — see the component for why it is a card and not a modal. */}
      <TrialEndedNotice />

      {/* Practice at a glance: only counts and the latest real result. */}
      <section
        data-tour="dashboard-stats"
        aria-label="Your practice at a glance"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-ink-200/80 bg-ink-200/70 shadow-xs dark:border-ink-800 dark:bg-ink-800 lg:grid-cols-4 [&>*]:bg-white dark:[&>*]:bg-ink-900"
      >
        {isLoading ? (
          Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-3 px-5 py-4"><Skeleton className="h-3 w-20" /><Skeleton className="h-7 w-14" /></div>
          ))
        ) : (
          <>
            <Stat label="Rehearsals" value={totalPitches} hint={totalPitches === 1 ? "session" : "sessions"} />
            <Stat label="This month" value={thisMonth} hint={now.toLocaleDateString("en-US", { month: "long" })} />
            <Stat label="Last rehearsal" value={<span className="text-xl">{relativeDay(latest?.created_at)}</span>} hint={latest ? MODE_LABELS[getSessionMode(latest)] : "None yet"} />
            <Stat label="Latest result" value={latestResult} hint={latestResultHint} />
          </>
        )}
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Recent pitches */}
        <section data-tour="dashboard-recent" className="space-y-4 lg:col-span-2" aria-labelledby="recent-title">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 id="recent-title" className="text-lg font-semibold text-ink-950 dark:text-ink-50">Recent rehearsals</h2>
              {selectedIds.length > 0 && (
                <button
                  onClick={handleDeleteSelected}
                  disabled={isDeleting}
                  className="btn-danger px-3 py-1.5 text-xs"
                >
                  {isDeleting ? <Loader2 className="animate-spin" size={12} aria-hidden="true" /> : <Trash2 size={12} aria-hidden="true" />}
                  Delete selected ({selectedIds.length})
                </button>
              )}
            </div>
            {totalPitches > 0 && (
              <Link to="/archive" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-300">
                View all <ChevronRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>

          {isLoading ? (
            <div className="card space-y-3 p-4">
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          ) : recentSessions.length === 0 ? (
            <div className="card relative overflow-hidden px-6 py-12 text-center sm:px-10">
              <ArcField rings={5} tone="ink" draw className="mx-auto mb-6 w-48" />
              <h3 className="text-xl font-semibold text-ink-950 dark:text-ink-50">Your first rehearsal starts here</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600 dark:text-ink-400">
                Every session you run is saved here with its feedback, so you can see what changed from one attempt to the next.
              </p>
              <Link to="/setup" className="btn-primary mt-6">
                Set up your first rehearsal <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <ul className="card divide-y divide-ink-100 overflow-hidden dark:divide-ink-800">
              {recentSessions.map((session: any) => (
                <RecentPitchRow
                  key={session.id}
                  session={session}
                  isSelected={selectedIds.includes(session.id)}
                  onSelectToggle={handleSelectToggle}
                />
              ))}
            </ul>
          )}
        </section>

        {/* Latest result, or how a rehearsal works for new founders */}
        <aside className="space-y-4" aria-labelledby="latest-title">
          <h2 id="latest-title" className="text-lg font-semibold text-ink-950 dark:text-ink-50">
            {latest ? "Your latest result" : "How a rehearsal works"}
          </h2>

          {isLoading ? (
            <Skeleton className="h-64 w-full rounded-2xl" />
          ) : latest ? (
            <div className="card p-5">
              <p className="truncate text-sm font-semibold text-ink-950 dark:text-ink-50">{latest.business_name || "Untitled pitch"}</p>
              <p className="mt-0.5 text-xs text-ink-500 dark:text-ink-400">{formatDate(latest.created_at)} · {MODE_LABELS[getSessionMode(latest)]}</p>

              {latestSummary.kind === "v2" && (latestSummary.pp !== null || latestSummary.ir !== null) ? (
                <div className="mt-5 grid grid-cols-2 gap-2 border-t border-ink-100 pt-5 dark:border-ink-800">
                  <div className="flex flex-col items-center gap-1">
                    <ScoreArc value={latestSummary.pp} size="sm" label="Pitch" emptyText="—" />
                    <Delta value={deltas.pitchPerformance} />
                  </div>
                  <div className="flex flex-col items-center gap-1">
                    <ScoreArc value={latestSummary.ir} size="sm" label="Readiness" emptyText="—" />
                    <Delta value={deltas.investmentReadiness} />
                  </div>
                </div>
              ) : latestSummary.kind === "v1" ? (
                <div className="mt-5 flex flex-col items-center gap-1 border-t border-ink-100 pt-5 dark:border-ink-800">
                  <ScoreArc value={latestSummary.overall} size="md" label="Overall" />
                  <Delta value={deltas.overall} />
                </div>
              ) : (
                <p className="mt-5 border-t border-ink-100 pt-5 text-sm leading-relaxed text-ink-600 dark:border-ink-800 dark:text-ink-400">
                  This session doesn’t have scores yet. Open the report to see where the assessment stands.
                </p>
              )}

              {(deltas.pitchPerformance !== null || deltas.investmentReadiness !== null || deltas.overall !== null) && (
                <p className="mt-3 text-center text-[11px] text-ink-500 dark:text-ink-400">Change since your previous comparable rehearsal</p>
              )}

              {latestSummary.kind === "v1" && latestReport?.summary && (
                <blockquote className="mt-5 border-l-2 border-spot-400 pl-3 text-sm leading-relaxed text-ink-700 dark:text-ink-300">
                  {latestReport.summary}
                </blockquote>
              )}

              <div className="mt-5 flex gap-2">
                <Link to={`/report?session=${latest.id}`} className="btn-secondary flex-1 py-2">
                  <FileText size={15} aria-hidden="true" /> Open report
                </Link>
                <Link to={`/replay?session=${latest.id}`} className="btn-ghost px-3 py-2" aria-label="Replay the conversation">
                  <Play size={15} fill="currentColor" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <ol className="card divide-y divide-ink-100 dark:divide-ink-800">
              {[
                { title: "Set the room", body: "Panel, Coach or Solo, the investors you expect, and your deck if you have one." },
                { title: "Pitch out loud", body: "The investors listen, ask follow-ups and test what you claim." },
                { title: "Review and go again", body: "See what landed and what was missing, then re-pitch." },
              ].map((step, i) => (
                <li key={step.title} className="flex gap-3 p-4">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-ink-200 text-xs font-semibold text-ink-700 dark:border-ink-700 dark:text-ink-300">{i + 1}</span>
                  <div>
                    <p className="text-sm font-semibold text-ink-950 dark:text-ink-50">{step.title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-600 dark:text-ink-400">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  );
}
