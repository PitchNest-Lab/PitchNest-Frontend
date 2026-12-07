import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FirstTimeTour } from '../components/FirstTimeTour';
import { 
  BarChart3, 
  ArrowUpRight,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { motion } from 'framer-motion';
import * as Tabs from '@radix-ui/react-tabs';
import * as Tooltip from '@radix-ui/react-tooltip';
import * as Progress from '@radix-ui/react-progress';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';
import { cn } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { Skeleton } from '../components/Skeleton';
import { ChartFrame } from '../components/ChartFrame';
import { legacyOverall } from '../lib/sessionScores';
import { sameComparableV2Cohort, sessionModeOf, sessionVersionOf, v2Headline } from '../lib/sessionComparisons';
import { MODE_LABELS } from '../lib/sessionMode';

const StatCard = ({ title, value, subtitle, trend, progress, tooltip, isLoading }: { title: string, value: string, subtitle?: string, trend?: string, progress?: number, tooltip?: string, isLoading?: boolean }) => (
  <motion.div 
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    className="card p-6 flex flex-col gap-4 relative group dark:bg-ink-900 dark:border-ink-800"
  >
    {isLoading ? (
      <div className="space-y-4">
        <div className="flex justify-between items-start">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="w-4 h-4 rounded-full" />
        </div>
        <div className="flex items-baseline gap-2">
          <Skeleton className="h-10 w-16" />
          <Skeleton className="h-4 w-12" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
      </div>
    ) : (
      <>
        <div className="flex justify-between items-start">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-ink-500 dark:text-ink-400">{title}</span>
            {tooltip && (
              <Tooltip.Root>
                <Tooltip.Trigger asChild>
                  <div className="w-4 h-4 rounded-full bg-ink-100 dark:bg-ink-800 flex items-center justify-center cursor-help">
                    <span className="text-[10px] font-bold text-ink-500 dark:text-ink-400">?</span>
                  </div>
                </Tooltip.Trigger>
                <Tooltip.Portal>
                  <Tooltip.Content 
                    className="bg-ink-900 dark:bg-ink-800 text-white text-xs px-3 py-2 rounded-lg shadow-xl z-50 max-w-xs border border-white/10"
                    sideOffset={5}
                  >
                    {tooltip}
                    <Tooltip.Arrow className="fill-ink-900 dark:fill-ink-800" />
                  </Tooltip.Content>
                </Tooltip.Portal>
              </Tooltip.Root>
            )}
          </div>
          {trend && (
            <span className="flex items-center gap-1 text-xs font-bold text-positive-500 bg-positive-50 dark:bg-positive-900/20 px-2 py-1 rounded-full">
              <ArrowUpRight size={12} />
              {trend}
            </span>
          )}
        </div>
        <div className="flex items-baseline gap-1">
          <span className="text-4xl font-bold text-ink-900 dark:text-ink-100">{value}</span>
          {subtitle && <span className="text-ink-500 dark:text-ink-400 font-medium">{subtitle}</span>}
        </div>
        {progress !== undefined && (
          <div className="mt-2">
            <Progress.Root className="relative overflow-hidden bg-ink-100 dark:bg-ink-800 rounded-full w-full h-2">
              <Progress.Indicator 
                className="bg-brand-500 w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.65, 0, 0.35, 1)]"
                style={{ transform: `translateX(-${100 - progress}%)` }}
              />
            </Progress.Root>
          </div>
        )}
      </>
    )}
  </motion.div>
);

const InsightItem = ({ category, time, content, type, isLoading }: { category?: string, time?: string, content?: string, type?: 'vocal' | 'visual' | 'engagement' | string, isLoading?: boolean }) => {
  const colors: Record<string, string> = {
    vocal: "bg-dusk-50 dark:bg-dusk-900/20 text-dusk-600 dark:text-dusk-400",
    visual: "bg-brand-50 dark:bg-brand-900/20 text-brand-600 dark:text-brand-400",
    engagement: "bg-positive-50 dark:bg-positive-900/20 text-positive-600 dark:text-positive-400"
  };

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 py-4 border-b border-ink-100 dark:border-ink-800 last:border-0">
        <div className="flex justify-between items-center">
          <Skeleton className="h-5 w-20 rounded" />
          <Skeleton className="h-3 w-12" />
        </div>
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 py-4 border-b border-ink-100 dark:border-ink-800 last:border-0">
      <div className="flex justify-between items-center">
        <span className={cn("text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded", type && colors[type] ? colors[type] : colors.vocal)}>
          {category}
        </span>
        <span className="text-[10px] text-ink-500 dark:text-ink-400">{time}</span>
      </div>
      <p className="text-sm text-ink-600 dark:text-ink-400 leading-relaxed">
        {content}
      </p>
    </div>
  );
};

// The v1 overall (mean of the four categories), 0 when the session has none:
// failed or too-short sessions, and sessions scored with Evaluation V2, which
// never share a trend line with v1 numbers.
function getOverallScore(report: any): number {
  return legacyOverall(report) ?? 0;
}

function formatDate(timestamp: string): string {
  try {
    return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch { return "Unknown"; }
}

export default function Analytics() {
  const { authFetch } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [sessions, setSessions] = useState<any[]>([]);

  useEffect(() => {
    const fetchSessions = async () => {
      try {
        const res = await authFetch('/api/sessions');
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

  // Derive analytics from real session data
  const v1Sessions = sessions
    .filter(s => sessionVersionOf(s) === "v1")
    .map(s => ({ ...s, overallScore: getOverallScore(s.evaluation_report) }))
    .filter(s => s.overallScore > 0);
  const currentV1Mode = v1Sessions.length ? sessionModeOf(v1Sessions[0]) : null;
  const scoredSessions = currentV1Mode
    ? v1Sessions.filter(s => sessionModeOf(s) === currentV1Mode)
    : [];

  const v2Sessions = sessions.filter((s) =>
    sessionVersionOf(s) === "v2" && s.assessment_v2?.status === "complete");
  const currentV2Cohort = v2Sessions.find((s) => {
    const scores = v2Headline(s);
    return scores.pp !== null || scores.ir !== null;
  }) ?? null;
  const comparableV2Sessions = currentV2Cohort
    ? v2Sessions.filter((s) => sameComparableV2Cohort(currentV2Cohort, s))
    : [];
  const v2Scores = comparableV2Sessions.map((session) => ({ session, ...v2Headline(session) }));
  const v2TrendData = [...comparableV2Sessions].reverse().slice(-8).map((session, index) => {
    const scores = v2Headline(session);
    return {
      name: session.business_name?.substring(0, 12) || `Pitch ${index + 1}`,
      pitchPerformance: scores.pp,
      investmentReadiness: scores.ir,
    };
  });
  const mean = (values: Array<number | null>) => {
    const present = values.filter((value): value is number => value !== null);
    return present.length ? Math.round(present.reduce((sum, value) => sum + value, 0) / present.length) : null;
  };
  const averagePP = mean(v2Scores.map((item) => item.pp));
  const averageIR = mean(v2Scores.map((item) => item.ir));

  const avgReadiness = scoredSessions.length > 0
    ? Math.round(scoredSessions.reduce((a, b) => a + b.overallScore, 0) / scoredSessions.length)
    : 0;

  const totalSessions = sessions.length;

  // Chart data from real sessions (most recent 8, reversed to show oldest-to-newest)
  const chartSessions = [...scoredSessions].reverse().slice(-8);
  const displayChartData = chartSessions.map((s, i) => {
    const report = s.evaluation_report || {};
    const scores = report.scores || {};
    return {
      name: s.business_name?.substring(0, 12) || `Pitch ${i + 1}`,
      readiness: s.overallScore,
      confidence: Math.round(Number(scores.delivery) || 0),
      market: Math.round(Number(scores.scalability) || 0),
      tech: Math.round(Number(scores.clarity) || 0),
    };
  });

  // Market and tech score arrays for the bar charts
  const marketScores = chartSessions.map(s => Math.round(Number(s.evaluation_report?.scores?.scalability) || 0));
  const techScores = chartSessions.map(s => Math.round(Number(s.evaluation_report?.scores?.clarity) || 0));

  // Most improved metric
  let mostImproved = "N/A";
  if (chartSessions.length >= 2) {
    const first = chartSessions[0].evaluation_report?.scores || {};
    const last = chartSessions[chartSessions.length - 1].evaluation_report?.scores || {};
    const diffs = [
      { name: "Delivery", diff: (Number(last.delivery) || 0) - (Number(first.delivery) || 0) },
      { name: "Clarity", diff: (Number(last.clarity) || 0) - (Number(first.clarity) || 0) },
      { name: "Market Scalability", diff: (Number(last.scalability) || 0) - (Number(first.scalability) || 0) },
      { name: "Readiness", diff: (Number(last.readiness) || 0) - (Number(first.readiness) || 0) },
    ];
    const best = diffs.reduce((a, b) => b.diff > a.diff ? b : a, diffs[0]);
    if (best.diff > 0) mostImproved = best.name;
  }

  // Derive insights from real session reports
  const insights: any[] = [];
  for (const session of sessions.filter((item) => sessionVersionOf(item) === "v1").slice(0, 3)) {
    const report = session.evaluation_report;
    if (report?.summary) {
      insights.push({
        category: session === sessions[0] ? "Latest Feedback" : "Past Review",
        time: formatDate(session.created_at),
        content: report.summary,
        type: session === sessions[0] ? "engagement" : "vocal"
      });
    }
  }

  const hasData = scoredSessions.length > 0;
  const hasAnyScoredData = hasData || v2Scores.length > 0;

  return (
    <Tooltip.Provider>
      <div className="space-y-8 pb-20">
        <FirstTimeTour
          tourKey="analytics"
          steps={[
            { title: "Your performance, at a glance", body: "These cards roll up every session — your average readiness, total pitches, and where you've improved most.", target: '[data-tour="analytics-stats"]' },
            { title: "Spot patterns over time", body: "Use the trends to see what's improving and which areas keep tripping you up, so you know what to practice next.", target: '[data-tour="analytics-trends"]' },
          ]}
        />
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-ink-900 dark:text-ink-100 mb-2 tracking-tight">Analytics</h1>
            <p className="text-ink-500 dark:text-ink-400">Comprehensive review of your pitching performance and investor readiness.</p>
          </div>
          
          <Tabs.Root defaultValue="30d" className="flex flex-col">
            <Tabs.List className="flex bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 p-1 rounded-xl shadow-sm transition-colors">
              <Tabs.Trigger value="30d" className="px-4 py-2 text-sm font-bold data-[state=active]:bg-brand-500 data-[state=active]:text-white rounded-lg transition-all cursor-pointer">
                All Time
              </Tabs.Trigger>
            </Tabs.List>
          </Tabs.Root>
        </div>

        <div data-tour="analytics-stats" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <StatCard isLoading={isLoading} title={`Average score (v1${currentV1Mode ? ` · ${MODE_LABELS[currentV1Mode]}` : ""})`} value={hasData ? avgReadiness.toString() : "—"} subtitle={hasData ? "/100" : ""} progress={hasData ? avgReadiness : undefined} trend={hasData && avgReadiness >= 70 ? "Strong" : undefined} tooltip="V1 average is calculated only from completed V1 sessions in the latest V1 mode. V2 sessions are shown separately." />
          <StatCard isLoading={isLoading} title="Total Sessions" value={totalSessions.toString()} subtitle="pitches" tooltip="Total number of recorded pitches sent to the AI panel." />
          <StatCard isLoading={isLoading} title="Most Improved (v1)" value={mostImproved} tooltip={`The V1 metric with the largest gain in the latest V1 mode: ${currentV1Mode ? MODE_LABELS[currentV1Mode] : "no scored sessions"}.`} />
          <StatCard isLoading={isLoading} title="Data Status" value={hasAnyScoredData ? "Live" : "Waiting"} trend={hasAnyScoredData ? "Synced" : undefined} tooltip="Completed V1 and V2 assessments are shown in separate trend groups." />
        </div>

        <section className="card p-8 dark:bg-ink-900 dark:border-ink-800">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
            <div>
              <h2 className="text-lg font-bold text-ink-900 dark:text-ink-100">Evaluation V2 trends</h2>
              <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
                {currentV2Cohort
                  ? `Same mode, rubric, stage and evidence coverage · ${MODE_LABELS[sessionModeOf(currentV2Cohort)]} · ${String(currentV2Cohort.assessment_v2?.stageBand || "")}`
                  : "No completed V2 assessments yet."}
              </p>
            </div>
            {currentV2Cohort && (
              <span className="text-xs text-ink-400">{comparableV2Sessions.length} comparable session{comparableV2Sessions.length === 1 ? "" : "s"}</span>
            )}
          </div>
          {!currentV2Cohort ? (
            <p className="py-12 text-center text-sm text-ink-500 dark:text-ink-400">Complete a V2 assessment to see its separate PP and IR trends.</p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                <div className="rounded-xl bg-ink-50 dark:bg-ink-800 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">Average Pitch Performance</p>
                  <p className="mt-2 text-2xl font-bold text-ink-900 dark:text-ink-100">{averagePP ?? "—"}{averagePP !== null && <span className="ml-1 text-sm text-ink-400">/100</span>}</p>
                </div>
                <div className="rounded-xl bg-ink-50 dark:bg-ink-800 p-4">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">Average Investment Readiness</p>
                  <p className="mt-2 text-2xl font-bold text-ink-900 dark:text-ink-100">{averageIR ?? "—"}{averageIR !== null && <span className="ml-1 text-sm text-ink-400">/100</span>}</p>
                </div>
              </div>
              <div className="h-64">
                <ChartFrame>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={v2TrendData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-ink-100)" className="dark:stroke-ink-800" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 600, fill: "var(--color-ink-400)" }} />
                      <YAxis hide domain={[0, 100]} />
                      <RechartsTooltip />
                      <Area type="monotone" dataKey="pitchPerformance" name="Pitch Performance" stroke="var(--color-brand-500)" fill="var(--color-brand-500)" fillOpacity={0.08} connectNulls={false} />
                      <Area type="monotone" dataKey="investmentReadiness" name="Investment Readiness" stroke="var(--color-spot-500)" fill="var(--color-spot-500)" fillOpacity={0.06} connectNulls={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartFrame>
              </div>
            </>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <motion.div data-tour="analytics-trends" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="lg:col-span-2 card p-8 dark:bg-ink-900 dark:border-ink-800">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-10 gap-4">
              <h3 className="text-lg font-bold text-ink-900 dark:text-ink-100">Pitch score trends · V1{currentV1Mode ? ` · ${MODE_LABELS[currentV1Mode]}` : ""}</h3>
              <div className="flex items-center gap-6">
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-brand-500" /><span className="text-xs font-medium text-ink-500 dark:text-ink-400">Overall (v1)</span></div>
                <div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-brand-400" /><span className="text-xs font-medium text-ink-500 dark:text-ink-400">Delivery (v1)</span></div>
              </div>
            </div>

            <div className="h-[340px] w-full">
              {isLoading ? (
                <div className="w-full h-full flex items-end gap-4 pb-8">
                  {[40, 70, 50, 90, 60, 80, 45, 75].map((h, i) => <Skeleton key={i} className="flex-1 rounded-t-lg" style={{ height: `${h}%` }} />)}
                </div>
              ) : displayChartData.length === 0 ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-ink-400 dark:text-ink-600">
                  <LogoMark size="xl" className="mb-4 opacity-50" />
                  <p className="text-sm font-medium">Complete pitches to see your score trends</p>
                </div>
              ) : (
                <ChartFrame>
                  <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={displayChartData}>
                    <defs>
                      <linearGradient id="colorReadiness" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-brand-500)" stopOpacity={0.1}/><stop offset="95%" stopColor="var(--color-brand-500)" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-ink-100)" className="dark:stroke-ink-800" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 600, fill: 'var(--color-ink-400)' }} dy={10} />
                    <YAxis hide domain={[0, 100]} />
                    <RechartsTooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }} />
                    <Area type="monotone" dataKey="readiness" stroke="var(--color-brand-500)" strokeWidth={3} fillOpacity={1} fill="url(#colorReadiness)" />
                    <Area type="monotone" dataKey="confidence" stroke="var(--color-spot-500)" strokeWidth={2} strokeDasharray="5 5" fill="transparent" />
                  </AreaChart>
                  </ResponsiveContainer>
                </ChartFrame>
              )}
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="card p-8 dark:bg-ink-900 dark:border-ink-800 flex flex-col h-[440px]">
            <div className="flex items-center gap-2 mb-6"><Sparkles className="text-dusk-500" size={20} /><h3 className="text-lg font-bold text-ink-900 dark:text-ink-100">AI Insights & Trends</h3></div>
            <div className="flex flex-col overflow-y-auto flex-1 pr-2 custom-scrollbar">
              {isLoading ? (
                <><InsightItem isLoading /><InsightItem isLoading /></>
              ) : insights.length === 0 ? (
                <div className="py-8 text-center text-ink-400 dark:text-ink-600">
                  <Sparkles size={32} className="mx-auto mb-3 opacity-50" />
                  <p className="text-sm font-medium">No insights yet. Complete a pitch to get AI feedback.</p>
                </div>
              ) : (
                insights.map((insight: any, i: number) => <InsightItem key={i} {...insight} />)
              )}
            </div>
          </motion.div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="card p-8 dark:bg-ink-900 dark:border-ink-800">
            <h3 className="text-sm font-bold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400 mb-6">Market Understanding (Scalability · V1)</h3>
            <div className="flex items-end gap-3 h-40 overflow-visible">
              {isLoading ? (
                [40, 60, 30, 80, 50].map((_, i) => <Skeleton key={i} className="flex-1 w-full h-full rounded-t-lg" />)
              ) : marketScores.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-ink-500 dark:text-ink-400 text-xs font-medium">No data yet</div>
              ) : (
                marketScores.map((h: number, i: number) => (
                  <div key={i} className="flex-1 bg-ink-100 dark:bg-ink-800 rounded-t-lg relative group cursor-pointer h-full flex items-end">
                    <motion.div initial={{ height: 0 }} animate={{ height: `${h}%` }} transition={{ delay: 0.4 + (i * 0.05), duration: 0.8 }} className={cn("w-full rounded-t-lg transition-all duration-300", i === marketScores.length - 1 ? "bg-brand-500" : "bg-ink-200 dark:bg-ink-700 group-hover:bg-ink-300")} />
                    <span className="absolute -top-7 left-1/2 -translate-x-1/2 bg-ink-900 dark:bg-ink-800 text-white text-[10px] font-bold px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 shadow-md whitespace-nowrap">{h}/100</span>
                  </div>
                ))
              )}
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="card p-8 dark:bg-ink-900 dark:border-ink-800">
            <h3 className="text-sm font-bold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400 mb-6">Technical Depth (Clarity · V1)</h3>
            <div className="flex items-end gap-3 h-40 overflow-visible">
               {isLoading ? (
                [40, 60, 30, 80, 50].map((_, i) => <Skeleton key={i} className="flex-1 w-full h-full rounded-t-lg" />)
              ) : techScores.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-ink-500 dark:text-ink-400 text-xs font-medium">No data yet</div>
              ) : (
                techScores.map((h: number, i: number) => (
                  <div key={i} className="flex-1 bg-ink-100 dark:bg-ink-800 rounded-t-lg relative group cursor-pointer h-full flex items-end">
                    <motion.div initial={{ height: 0 }} animate={{ height: `${h}%` }} transition={{ delay: 0.5 + (i * 0.05), duration: 0.8 }} className={cn("w-full rounded-t-lg transition-all duration-300", i === techScores.length - 1 ? "bg-brand-500" : "bg-ink-200 dark:bg-ink-700 group-hover:bg-ink-300")} />
                    <span className="absolute -top-7 left-1/2 -translate-x-1/2 bg-ink-900 dark:bg-ink-800 text-white text-[10px] font-bold px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10 shadow-md whitespace-nowrap">{h}/100</span>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      </div>
    </Tooltip.Provider>
  );
}
