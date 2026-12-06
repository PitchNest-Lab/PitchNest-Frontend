import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Play,
  BarChart3,
  Target,
  Sparkles,
  ChevronRight,
  Clock,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Loader2,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "../lib/utils";
import { Skeleton } from "../components/Skeleton";
import { useAuth } from "../contexts/AuthContext";
import { LogoMark } from "../components/Logo";
import { FirstTimeTour } from "../components/FirstTimeTour";
import { TrialEndedNotice } from "../components/TrialEndedNotice";
import { getSessionMode, MODE_LABELS } from "../lib/sessionMode";
import { legacyOverall } from "../lib/sessionScores";
import { sessionVersionOf, v2Headline } from "../lib/sessionComparisons";

const DASHBOARD_TOUR_STEPS = [
  {
    title: "Welcome to PitchNest 👋",
    body: "This is your home base. Quick 30-second tour of where everything lives — you can skip any time.",
  },
  {
    title: "Start a pitch here",
    body: "Click this to set up a session and pitch live to the AI panel — Panel, Coach, or Solo practice modes.",
    target: '[data-tour="dashboard-start"]',
  },
  {
    title: "Track your progress",
    body: "Your scores roll up here — average, best, and total pitches — so you can see yourself improving over time.",
    target: '[data-tour="dashboard-stats"]',
  },
  {
    title: "Revisit past pitches",
    body: "Every session lands here with its score. Open one to read the full report or replay the conversation.",
    target: '[data-tour="dashboard-recent"]',
  },
];

// --- Components ---
const RecentPitchItem = ({
  id,
  name,
  date,
  modeLabel,
  score,
  assessmentVersion,
  ppScore,
  irScore,
  status,
  attemptsUsed,
  maxAttempts,
  attemptsExhausted,
  isSelected,
  onSelectToggle,
}: {
  id: number;
  name: string;
  date: string;
  modeLabel: string;
  score: number;
  assessmentVersion: "v1" | "v2" | "none";
  ppScore: number | null;
  irScore: number | null;
  status: string;
  /** Server-attached attempt state — same numbers the session-start gate uses. */
  attemptsUsed: number;
  maxAttempts: number;
  attemptsExhausted: boolean;
  isSelected: boolean;
  onSelectToggle: (id: number) => void;
  key?: React.Key;
}) => {
  const isIncomplete = assessmentVersion === "v1" && score === 0;

  return (
    <div className="flex items-center gap-3 p-4 card-hover group">
      {/* Checkbox */}
      <input
        type="checkbox"
        checked={isSelected}
        onChange={() => onSelectToggle(id)}
        className="w-4 h-4 rounded border-ink-300 dark:border-ink-700 text-brand-500 focus:ring-brand-500/25 cursor-pointer accent-brand-500 shrink-0"
      />

      {/* Play icon */}
      <Link
        to={`/report?session=${id}`}
        className="w-10 h-10 shrink-0 bg-ink-50 dark:bg-ink-800 rounded-xl flex items-center justify-center text-ink-400 dark:text-ink-500 group-hover:bg-brand-50 dark:group-hover:bg-brand-900/20 group-hover:text-brand-500 transition-colors"
      >
        <Play size={18} fill="currentColor" />
      </Link>

      {/* Name + date — grows to fill space */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-ink-900 dark:text-ink-100 truncate">
          {name}
        </p>
        {/* Req 13: attempt status visible at a glance on the dashboard too. */}
        <p className="text-[10px] text-ink-400 dark:text-ink-500 font-medium">
          {date} · {modeLabel} · {assessmentVersion === "v2" ? "Evaluation V2" : assessmentVersion === "v1" ? "Evaluation V1" : "Unscored"} · {attemptsUsed} of {maxAttempts} attempts used
        </p>
      </div>

      {/* Score bar — hidden on smallest screens */}
      <div className="hidden sm:flex flex-col items-end shrink-0">
        {assessmentVersion === "v2" ? (
          <div className="text-[10px] text-ink-500 dark:text-ink-400 text-right leading-5 whitespace-nowrap">
            <div>PP <strong className="text-ink-800 dark:text-ink-200">{ppScore ?? "—"}</strong></div>
            <div>IR <strong className="text-ink-800 dark:text-ink-200">{irScore ?? "—"}</strong></div>
          </div>
        ) : isIncomplete ? (
          <div className="flex items-center gap-1.5 text-ink-400">
            <AlertCircle size={14} />
            <span className="text-[10px] font-bold uppercase tracking-widest">
              N/A
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="w-14 h-1.5 bg-ink-100 dark:bg-ink-800 rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full transition-all duration-1000",
                  score >= 80
                    ? "bg-positive-500"
                    : score >= 60
                      ? "bg-brand-500"
                      : "bg-spot-500",
                )}
                style={{ width: `${score}%` }}
              />
            </div>
            <span className="text-xs font-bold text-ink-700 dark:text-ink-300">
              {score}
            </span>
          </div>
        )}
      </div>

      {/*
        Req 16: unavailability is obvious before clicking in. An exhausted pitch
        swaps its status badge for the "Replay Report" affordance — the pitch is
        read/replay/report-only now, so that is its real status.
      */}
      {attemptsExhausted ? (
        <Link
          to={`/replay?session=${id}`}
          className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-spot-50 dark:bg-spot-900/20 text-spot-600 dark:text-spot-400 text-[10px] font-bold whitespace-nowrap hover:bg-spot-100 dark:hover:bg-spot-900/40 transition-colors"
        >
          <Play size={10} fill="currentColor" /> Replay Report
        </Link>
      ) : (
        <span
          className={cn(
            "shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap",
            status === "Investor Ready"
              ? "bg-positive-50 dark:bg-positive-900/20 text-positive-600 dark:text-positive-400"
              : status === "Good Progress"
                ? "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400"
                : status === "Incomplete"
                  ? "bg-ink-100 dark:bg-ink-800 text-ink-500 dark:text-ink-400"
                  : "bg-spot-50 dark:bg-spot-900/20 text-spot-600 dark:text-spot-400",
          )}
        >
          {status}
        </span>
      )}

      {/* Arrow link */}
      <Link
        to={`/report?session=${id}`}
        className="shrink-0 p-1.5 text-ink-300 dark:text-ink-600 hover:text-brand-500 dark:hover:text-brand-400 transition-colors"
      >
        <ChevronRight size={16} />
      </Link>
    </div>
  );
};

const InsightCard = ({
  title,
  content,
  icon: Icon,
  color,
  darkColor,
}: {
  title: string;
  content: string;
  icon: any;
  color: string;
  darkColor: string;
  key?: React.Key;
}) => (
  <div
    className={cn(
      "p-6 rounded-2xl border-l-4 transition-colors",
      color,
      darkColor,
    )}
  >
    <div className="flex items-center gap-2 mb-3">
      <Icon size={18} className="dark:text-ink-400" />
      <h4 className="text-sm font-bold text-ink-900 dark:text-ink-100">
        {title}
      </h4>
    </div>
    <p className="text-xs text-ink-600 dark:text-ink-400 leading-relaxed">
      "{content}"
    </p>
  </div>
);

// Helper to compute session status from score
function getStatus(score: number): string {
  if (score === 0) return "Incomplete";
  if (score >= 80) return "Investor Ready";
  if (score >= 60) return "Good Progress";
  return "Needs Work";
}

// The v1 overall from the shared definition; 0 (shown as "no score") when the
// session has none (failed, too short, or scored with Evaluation V2).
function getOverallScore(report: any): number {
  return legacyOverall(report) ?? 0;
}

// Helper to format date
function formatDate(timestamp: string): string {
  try {
    return new Date(timestamp).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "Unknown";
  }
}

// --- Main Dashboard Component ---
export default function Dashboard() {
  const { user, authFetch } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleSelectToggle = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (
      !window.confirm(
        `Are you sure you want to delete the ${selectedIds.length} selected pitch sessions?`,
      )
    )
      return;

    setIsDeleting(true);
    try {
      await Promise.all(
        selectedIds.map((id) =>
          authFetch(`/api/sessions/${id}`, { method: "DELETE" }),
        ),
      );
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

  // Compute stats from real data
  const recentSessions = sessions.slice(0, 4);
  const sessionScores = sessions
    .map((s) => getOverallScore(s.evaluation_report))
    .filter((s) => s > 0);
  const avgScore =
    sessionScores.length > 0
      ? Math.round(
          sessionScores.reduce((a, b) => a + b, 0) / sessionScores.length,
        )
      : 0;
  const bestScore = sessionScores.length > 0 ? Math.max(...sessionScores) : 0;
  const totalPitches = sessions.length;

  // Derive insights from the latest session's evaluation report
  const latestSession = sessions[0];
  const latestReport = latestSession?.evaluation_report;
  const insights = [];
  if (latestReport?.summary) {
    insights.push({
      title: "Latest AI Feedback",
      content: latestReport.summary,
      icon: Sparkles,
      color: "border-brand-500 bg-brand-50/30",
      darkColor: "dark:border-brand-500 dark:bg-brand-500/5",
    });
  }
  if (latestReport?.strengths?.[0]) {
    insights.push({
      title: "Key Strength",
      content: latestReport.strengths[0],
      icon: Target,
      color: "border-brand-500 bg-brand-50/30",
      darkColor: "dark:border-brand-500 dark:bg-brand-500/5",
    });
  }

  const userName = user?.name || "Founder";

  return (
    <div className="space-y-8 pb-20">
      <FirstTimeTour tourKey="dashboard" steps={DASHBOARD_TOUR_STEPS} />

      {/* Welcome Hero */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="app-hero-banner"
      >
        <div className="relative z-10 max-w-2xl">
          <h2 className="text-xl sm:text-2xl font-semibold mb-1.5 tracking-tight">
            Welcome back, {userName}
          </h2>
          <p className="text-white/75 text-sm mb-4 leading-relaxed">
            {totalPitches > 0
              ? `You've completed ${totalPitches} pitch${totalPitches !== 1 ? "es" : ""}. Ready to refine your next big idea with our AI panel?`
              : "Ready to practice your first pitch with our AI investor panel?"}
          </p>
          <Link
            to="/setup"
            data-tour="dashboard-start"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-white text-brand-600 text-sm font-semibold rounded-xl shadow-lg hover:bg-white/95 transition-all"
          >
            <LogoMark size="xs" className="w-4 h-4" />
            Start New Pitch
          </Link>
        </div>
        <div className="absolute right-8 top-1/2 -translate-y-1/2 opacity-20 pointer-events-none">
          <LogoMark className="w-32 h-32" />
        </div>
      </motion.div>

      {/* Says what happened when the trial lapses. Renders nothing at any other
          time — see the component for why it is a card and not a modal. */}
      <TrialEndedNotice />

      {/* Dynamic Stats Overview */}
      <div
        data-tour="dashboard-stats"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6"
      >
        {[
          {
            label: "Average Pitch Score (v1)",
            value: sessionScores.length > 0 ? avgScore.toString() : "—",
            suffix: sessionScores.length > 0 ? "/100" : "",
            trend: "",
            icon: BarChart3,
            color: "text-brand-500",
          },
          {
            label: "Total Pitches",
            value: totalPitches.toString(),
            suffix: "Sessions",
            trend: "",
            icon: Target,
            color: "text-brand-500",
          },
          {
            label: "Best Score (v1)",
            value: sessionScores.length > 0 ? bestScore.toString() : "—",
            suffix: "",
            trend: "",
            icon: CheckCircle2,
            color: "text-positive-500",
          },
          {
            label: "AI Improvements",
            value: totalPitches > 0 ? "Ready" : "Start",
            suffix: totalPitches > 0 ? "Pending Action" : "Your first pitch",
            trend: "",
            icon: Sparkles,
            color: "text-spot-500",
          },
        ].map((stat, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.1 }}
            className="app-stat-card"
          >
            {isLoading ? (
              <div className="space-y-4">
                <div className="flex justify-between items-start">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="w-5 h-5 rounded" />
                </div>
                <div className="flex items-baseline gap-2">
                  <Skeleton className="h-8 w-12" />
                  <Skeleton className="h-3 w-16" />
                </div>
              </div>
            ) : (
              <>
                <div className="flex justify-between items-start mb-4">
                  <span className="text-xs font-semibold text-ink-400 dark:text-ink-500 uppercase tracking-wider">
                    {stat.label}
                  </span>
                  <stat.icon className={stat.color} size={20} />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-semibold text-ink-900 dark:text-ink-100">
                    {stat.value}
                  </span>
                  <span className="text-xs font-bold text-ink-400 dark:text-ink-500">
                    {stat.suffix}
                  </span>
                  {stat.trend && (
                    <span className="text-[10px] font-bold text-positive-500 ml-auto">
                      {stat.trend}
                    </span>
                  )}
                </div>
              </>
            )}
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Recent Pitches List */}
        <div data-tour="dashboard-recent" className="lg:col-span-2 space-y-6">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-4">
              <h3 className="text-xl font-semibold text-ink-900 dark:text-ink-100 tracking-tight">
                Recent Pitches
              </h3>
              {selectedIds.length > 0 && (
                <button
                  onClick={handleDeleteSelected}
                  disabled={isDeleting}
                  className="px-3.5 py-1.5 bg-clay-600 hover:bg-clay-700 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
                >
                  {isDeleting ? (
                    <Loader2 className="animate-spin" size={12} />
                  ) : (
                    <Trash2 size={12} />
                  )}
                  Delete Selected ({selectedIds.length})
                </button>
              )}
            </div>
            <Link
              to="/archive"
              className="text-sm font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 flex items-center gap-1"
            >
              View All
              <ChevronRight size={16} />
            </Link>
          </div>
          <div className="space-y-3">
            {isLoading ? (
              <>
                <Skeleton className="h-20 w-full rounded-2xl" />
                <Skeleton className="h-20 w-full rounded-2xl" />
              </>
            ) : recentSessions.length === 0 ? (
              <div className="p-12 text-center border-2 border-dashed border-ink-200 dark:border-ink-800 rounded-2xl">
                <LogoMark size="xl" className="mx-auto mb-4 opacity-40" />
                <p className="text-ink-500 dark:text-ink-500 font-medium mb-4">
                  No pitches yet. Start your first session!
                </p>
                <Link
                  to="/setup"
                  className="btn-primary text-sm px-6 py-2.5"
                >
                  <LogoMark size="xs" className="w-4 h-4" />
                  Start Pitching
                </Link>
              </div>
            ) : (
              recentSessions.map((session: any) => {
                const assessmentVersion = sessionVersionOf(session);
                const headline = v2Headline(session);
                const score = assessmentVersion === "v1" ? getOverallScore(session.evaluation_report) : 0;
                // Server-attached attempt state; fallback keeps old cached rows
                // rendering. The limit itself is enforced server-side.
                const att = session.attempts || {
                  attemptsUsed: 1,
                  maxAttempts: 5,
                  attemptsExhausted: false,
                };
                return (
                  <RecentPitchItem
                    key={session.id}
                    id={session.id}
                    name={session.business_name || "Untitled Pitch"}
                    date={formatDate(session.created_at)}
                    modeLabel={MODE_LABELS[getSessionMode(session)]}
                    score={score}
                    assessmentVersion={assessmentVersion}
                    ppScore={headline.pp}
                    irScore={headline.ir}
                    status={assessmentVersion === "v2" ? (headline.pp !== null || headline.ir !== null ? "V2 assessed" : "Assessment pending") : getStatus(score)}
                    attemptsUsed={Number(att.attemptsUsed) || 1}
                    maxAttempts={Number(att.maxAttempts) || 5}
                    attemptsExhausted={!!att.attemptsExhausted}
                    isSelected={selectedIds.includes(session.id)}
                    onSelectToggle={handleSelectToggle}
                  />
                );
              })
            )}
          </div>
        </div>

        {/* Dynamic AI Insights */}
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <Sparkles className="text-brand-500" size={20} />
            <h3 className="text-xl font-semibold text-ink-900 dark:text-ink-100 tracking-tight">
              AI Insights
            </h3>
          </div>
          <div className="space-y-4">
            {isLoading ? (
              <>
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-32 w-full rounded-2xl" />
              </>
            ) : insights.length === 0 ? (
              <div className="p-8 text-center border-2 border-dashed border-ink-200 dark:border-ink-800 rounded-2xl">
                <Sparkles
                  size={32}
                  className="mx-auto text-ink-300 dark:text-ink-700 mb-3"
                />
                <p className="text-ink-500 dark:text-ink-500 text-sm font-medium">
                  Complete your first pitch to see AI insights here.
                </p>
              </div>
            ) : (
              <>
                {insights.map((insight, i) => (
                  <InsightCard
                    key={i}
                    title={insight.title}
                    content={insight.content}
                    icon={insight.icon}
                    color={insight.color}
                    darkColor={insight.darkColor}
                  />
                ))}
              </>
            )}

            {/* MVP: analytics coming soon — restore Link to /analytics when re-enabled */}
            <div className="w-full py-4 bg-ink-50 dark:bg-ink-800/30 text-ink-400 dark:text-ink-500 font-semibold rounded-2xl flex items-center justify-between px-6 select-none cursor-default">
              <span className="flex items-center gap-2">
                <BarChart3 size={16} />
                Deep analytics — coming soon
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
