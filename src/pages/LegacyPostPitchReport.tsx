import React, { useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FileDown, Calendar, Users, Target, Activity,
  CheckCircle2, AlertTriangle, Play, Zap, Star, TrendingUp, ShieldAlert, Loader2, RotateCcw, Lock
} from 'lucide-react';
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, ResponsiveContainer } from 'recharts';
import { cn } from '../lib/utils';
import { useAuth } from '../contexts/AuthContext';
import { ChartFrame } from '../components/ChartFrame';
import { getSessionMode, MODE_LABELS, MODE_BADGE_CLASSES, verdictLabel, SENTIMENT_HEADING, SENTIMENT_ROLE_LABEL } from '../lib/sessionMode';
import { buildRepitchState } from '../lib/repitch';
import { downloadPdf, PdfDownloadError } from '../lib/downloadFile';
import { useUpgrade } from '../components/ui/UpgradeModal';
import { meanOfV1Categories } from '../lib/sessionScores';

export default function LegacyPostPitchReport({ session: initialSession, persistenceFailed = false }: { session: any; persistenceFailed?: boolean }) {
  const { authFetch } = useAuth();
  const { showUpgrade } = useUpgrade();
  const navigate = useNavigate();
  const [session, setSession] = useState<any>(initialSession);
  const [isDownloading, setIsDownloading] = useState(false);
  const canPdf = session?.reportAccess?.pdfDownload === true;

  const handleDownloadPDF = useCallback(async () => {
    if (!session?.id || isDownloading) return;
    // Free users never reach the request — but the server enforces this too,
    // so a bypassed button still gets a 402 rather than a report.
    if (!canPdf) { showUpgrade('pdf'); return; }
    setIsDownloading(true);
    try {
      await downloadPdf(
        () => authFetch(`/api/sessions/${session.id}/pdf`),
        `PitchNest_Report_${(session.business_name || "Pitch").replace(/\s+/g, "_")}.pdf`,
      );
    } catch (err) {
      console.error("PDF download error:", err);
      // 402 means the plan changed under us (or the button was bypassed) —
      // sell rather than showing a scary failure.
      if (err instanceof PdfDownloadError && err.status === 402) {
        showUpgrade('pdf');
      } else {
        alert("Failed to download PDF report. Please try again.");
      }
    } finally {
      setIsDownloading(false);
    }
  }, [session, authFetch, isDownloading, canPdf, showUpgrade]);

  // The founder can withdraw a session from their program at any time. It is
  // prospective: it cannot recall what the organization already viewed.
  const [isStoppingShare, setIsStoppingShare] = useState(false);
  const stopOrganizationSharing = useCallback(async (scope: 'all' | 'replay') => {
    if (!session?.id || isStoppingShare) return;
    const question = scope === 'replay'
      ? "Stop sharing this recording with your program? It will no longer appear in the organization's Replays."
      : "Stop sharing this session with your program? The organization will no longer see its scores or recording. This can't undo anything they have already viewed.";
    if (!window.confirm(question)) return;
    setIsStoppingShare(true);
    try {
      const res = await authFetch(`/api/sessions/${session.id}/organization-sharing/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const result = await res.json();
      setSession((current: any) => current && ({
        ...current,
        visibility: result.shared ? 'organization' : 'private',
        org_id: result.shared ? current.org_id : null,
        organization_replay_shared: result.replayShared,
      }));
    } catch (err) {
      console.error("Stop sharing failed:", err);
      alert("Couldn't update sharing. Please try again.");
    } finally {
      setIsStoppingShare(false);
    }
  }, [session, authFetch, isStoppingShare]);


  if (!session) {
    return (
      <div className="p-16 text-center border-2 border-dashed border-ink-200 dark:border-ink-800 rounded-2xl max-w-2xl mx-auto my-12">
        <Star size={48} className="mx-auto text-ink-300 dark:text-ink-700 mb-4 animate-pulse" />
        <h3 className="text-xl font-bold mb-2">No Pitch Report Found</h3>
        <p className="text-ink-500 dark:text-ink-400 font-medium mb-6">Complete your first pitch session to unlock real-time feedback, investor sentiment, and readiness scoring!</p>
        <Link to="/setup" className="px-6 py-2.5 bg-brand-500 text-white font-bold rounded-xl hover:bg-brand-600 transition-all inline-flex items-center gap-2 text-sm shadow-lg shadow-brand-500/25">
          <Play size={16} fill="currentColor" />
          Start Pitching
        </Link>
      </div>
    );
  }

  const report = session?.evaluation_report || {};
  const reportAccess = session?.reportAccess || {};
  const canResearch = reportAccess.liveResearch === true;
  const canFullImprovementPlan = reportAccess.fullImprovementPlan === true;
  const lockedNextSteps = Number(reportAccess.lockedNextSteps) || 0;
  const roomReadNoteLocked = reportAccess.roomReadNoteLocked === true;
  const rawScores = report.scores || {};
  
  const evaluationStatus = report.evaluationStatus as string | undefined;
  const isInsufficientData =
    evaluationStatus === "insufficient_data" ||
    evaluationStatus === "failed" ||
    !rawScores ||
    Object.keys(rawScores).length === 0 ||
    Object.values(rawScores).every((v) => v === 0);
  
  const scores = {
    delivery: Number(rawScores.delivery) || 0,
    clarity: Number(rawScores.clarity) || 0,
    scalability: Number(rawScores.scalability) || 0,
    readiness: Number(rawScores.readiness) || 0,
  };
  
  const overallScore = isInsufficientData ? 0 : meanOfV1Categories(scores);

  // Re-pitch: previous attempt snapshot written by the server at end_session.
  const previousAttempt = report.previous_attempt || null;
  const previousOverall = previousAttempt ? Math.round(Number(previousAttempt.overallScore) || 0) : null;
  const scoreDelta = previousOverall !== null && !isInsufficientData ? overallScore - previousOverall : null;
  const isWeakReport = isInsufficientData || overallScore < 60;

  const strengths = Array.isArray(report.strengths) ? report.strengths : [];
  const risks = Array.isArray(report.risks) ? report.risks : [];
  const nextSteps = Array.isArray(report.next_steps) ? report.next_steps : [];
  const visibleNextSteps = canFullImprovementPlan ? nextSteps : nextSteps.slice(0, 3);
  const sentiments = Array.isArray(report.sentiments) ? report.sentiments : [];

  // ── Engagement figures ────────────────────────────────────────────────
  // Every number in the AI Engagement card is counted from the stored
  // transcript or read from the stored report. None of it is modelled, scaled,
  // or inferred. This card previously showed `risks.length + nextSteps.length + 2`
  // as "Questions Asked", `scores.readiness` relabelled as "Confidence Score",
  // and `delivery * 0.15` presented as a "Sentiment Trend" — three pieces of
  // arithmetic on unrelated fields, wearing the names of measurements.
  const transcript = Array.isArray(report.transcript) ? report.transcript : [];

  // The live-turn prompt allows AT MOST ONE question per panel turn
  // (OUTPUT_RULES in aiService), so a panel turn containing "?" is exactly one
  // question asked — this counts questions, not question marks.
  const questionsAsked = isInsufficientData
    ? 0
    : transcript.filter(
        (m: any) =>
          m && m.type !== "user" && /\?/.test(String(m.fullText || m.text || "")),
      ).length;

  // Not shown: "Topics covered" (the model's per-topic percentages ignore the
  // founder's stage, so an idea-stage pitch reads as missing traction) and
  // "Confidence over the session" (a model-invented curve, not a measurement).

  // Panel talks like investors; coach/solo talk like practice. Resolved once here.
  const sessionMode = getSessionMode(session);

  // Rows are assembled rather than hardcoded so a metric the session never
  // produced is omitted, instead of appearing as a zero it did not earn. Solo
  // has no other speaker, so it has no question count.
  const engagementRows: {
    label: string;
    value: string;
    tone?: "up" | "down" | "flat";
  }[] = [];
  if (!isInsufficientData && sessionMode !== "solo") {
    engagementRows.push({
      label: sessionMode === "coach" ? "Coach questions" : "Panel questions",
      value: String(questionsAsked),
    });
  }

  // The four v1 categories under their own names: the radar used to call them
  // "market fit", "tech moat", "financials" and "team", which they never measured.
  const RADAR_DATA = [
    { subject: 'DELIVERY', A: scores.delivery, fullMark: 100 },
    { subject: 'CLARITY', A: scores.clarity, fullMark: 100 },
    { subject: 'SCALABILITY', A: scores.scalability, fullMark: 100 },
    { subject: 'READINESS', A: scores.readiness, fullMark: 100 },
  ];

  const circumference = 2 * Math.PI * 40;
  const strokeDashoffset = circumference * (1 - overallScore / 100);
  const formattedDate = session?.created_at ? new Date(session.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown Date';
  const businessName = session?.business_name || "My Startup";

  return (
    <div className="max-w-7xl mx-auto pb-20 font-sans text-ink-900 dark:text-ink-100">
      {(persistenceFailed || session.persistence_failed) && (
        <div role="alert" className="mb-6 flex gap-3 rounded-2xl border border-spot-300 bg-spot-50 p-4 text-spot-950 dark:border-spot-800 dark:bg-spot-950/30 dark:text-spot-200">
          <AlertTriangle className="mt-0.5 shrink-0" size={20} />
          <div>
            <p className="font-bold">This session could not be fully saved</p>
            <p className="mt-1 text-sm leading-relaxed">
              The run checkpoint is being retried automatically. This report may be incomplete until the saved session is available in My Pitches.
            </p>
          </div>
        </div>
      )}
      <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-8 gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-brand-500 font-bold text-[10px] uppercase tracking-[0.12em] mb-2">
            <Activity size={14} /> Post-Pitch Report
          </div>
          <h1 className="text-4xl font-semibold mb-3 tracking-tight">{businessName}</h1>
          <div className="flex items-center gap-3 text-sm text-ink-500 dark:text-ink-400 font-medium flex-wrap">
            <span className="flex items-center gap-1.5"><Calendar size={16} /> Pitch Date: {formattedDate}</span>
            <span className="w-1.5 h-1.5 bg-ink-300 rounded-full" />
            <span className={cn("px-3 py-0.5 border rounded-full text-xs font-bold", MODE_BADGE_CLASSES[getSessionMode(session)])}>
              {MODE_LABELS[getSessionMode(session)]}
            </span>
            <span className="w-1.5 h-1.5 bg-ink-300 rounded-full" />
            <span className={cn("px-3 py-0.5 rounded-full text-xs font-bold", isInsufficientData ? "bg-ink-100 text-ink-500" : overallScore >= 80 ? "bg-positive-100 text-positive-700" : overallScore >= 60 ? "bg-brand-100 text-brand-700" : "bg-clay-100 text-clay-700")}>
              Verdict: {isInsufficientData ? 'Incomplete' : verdictLabel(sessionMode, overallScore)}
            </span>
          </div>
        </div>
        {/* One straight row from sm up: below xl it sits under the title at
            full width; at xl it moves beside the title. Never wraps. */}
        <div className="flex flex-col sm:flex-row gap-3 w-full xl:w-auto shrink-0">
          <button
            onClick={handleDownloadPDF}
            disabled={isDownloading}
            className="w-full sm:w-auto sm:flex-auto xl:flex-none justify-center whitespace-nowrap px-4 md:px-6 py-2.5 bg-brand-500 text-white font-bold rounded-xl hover:bg-brand-600 transition-all flex items-center gap-2 text-sm shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {canPdf
              ? <>{isDownloading ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />} {isDownloading ? "Generating..." : "Download Detailed Report"}</>
              : <><Lock size={16} /> Unlock Full Report</>}
          </button>
          <button
            onClick={() => navigate('/setup', { state: { repitch: buildRepitchState(session) } })}
            className="w-full sm:w-auto sm:flex-auto xl:flex-none justify-center whitespace-nowrap px-4 md:px-6 py-2.5 bg-white dark:bg-ink-800 border border-ink-200 dark:border-ink-700 font-bold rounded-xl hover:bg-ink-50 dark:hover:bg-ink-700 transition-all flex items-center gap-2 text-sm shadow-sm"
          >
            <RotateCcw size={16} /> Pitch Again
          </button>
          <Link to="/setup" className="w-full sm:w-auto sm:flex-auto xl:flex-none justify-center whitespace-nowrap px-4 md:px-6 py-2.5 bg-white dark:bg-ink-800 border border-ink-200 dark:border-ink-700 font-bold rounded-xl hover:bg-ink-50 transition-all flex items-center gap-2 text-sm shadow-sm">
            <Calendar size={16} /> Start New Session
          </Link>
        </div>
      </div>

      {session.visibility === 'organization' && session.org_id && (
        <div className="mb-6 p-4 rounded-2xl border border-brand-200 bg-brand-50/60 dark:border-brand-900/60 dark:bg-brand-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-ink-700 dark:text-ink-300 leading-relaxed">
            <strong>Shared with your program.</strong> The organization sees this session&apos;s scores{session.organization_replay_shared ? ' and its recording' : ''}, never your answers or the written feedback.
          </p>
          <div className="flex flex-wrap gap-2 shrink-0">
            {session.organization_replay_shared && (
              <button
                type="button"
                onClick={() => stopOrganizationSharing('replay')}
                disabled={isStoppingShare}
                className="px-4 py-2 rounded-xl border border-brand-200 dark:border-brand-800 bg-white dark:bg-ink-900 text-xs font-bold text-ink-700 dark:text-ink-200 hover:bg-ink-50 disabled:opacity-50"
              >
                Stop sharing recording
              </button>
            )}
            <button
              type="button"
              onClick={() => stopOrganizationSharing('all')}
              disabled={isStoppingShare}
              className="px-4 py-2 rounded-xl border border-clay-200 dark:border-clay-900 bg-white dark:bg-ink-900 text-xs font-bold text-clay-700 dark:text-clay-300 hover:bg-clay-50 disabled:opacity-50"
            >
              {isStoppingShare ? 'Updating…' : 'Stop sharing'}
            </button>
          </div>
        </div>
      )}

      {isWeakReport && (
        <div className="mb-6 p-6 bg-brand-50 dark:bg-brand-900/10 border border-brand-200 dark:border-brand-900/40 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-ink-900 dark:text-ink-100 mb-1">
              {isInsufficientData ? "This one was too short to score — come back and run it again." : "Fix the gaps and come back — the panel will remember this pitch."}
            </h3>
            <p className="text-sm text-ink-600 dark:text-ink-400">
              When you re-pitch, the panel welcomes you back and checks whether last time's weaknesses were fixed.
            </p>
          </div>
          <button
            onClick={() => navigate('/setup', { state: { repitch: buildRepitchState(session) } })}
            className="shrink-0 px-6 py-2.5 bg-brand-500 text-white font-bold rounded-xl hover:bg-brand-600 transition-all flex items-center gap-2 text-sm shadow-lg shadow-brand-500/25"
          >
            <RotateCcw size={16} /> Re-Pitch Now
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-3xl p-8 shadow-sm flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="flex-1 space-y-4">
              <div className="relative w-28 h-28 mb-4">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="40" fill="none" stroke="var(--color-ink-100)" strokeWidth="6" className="dark:stroke-ink-800" />
                  <circle cx="50" cy="50" r="40" fill="none" stroke={isInsufficientData ? "var(--color-ink-400)" : "var(--color-brand-500)"} strokeWidth="6" strokeDasharray="251.2" strokeDashoffset={strokeDashoffset} strokeLinecap="round" className="transition-all duration-1000 ease-out" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-semibold">{overallScore}</span>
                  <span className="text-[10px] font-bold text-ink-400 uppercase">/100</span>
                </div>
              </div>
              <h2 className="text-xl font-semibold">Overall Score <span className="text-sm font-bold text-ink-500 dark:text-ink-400">(v1 scoring)</span></h2>
              <p className="text-[11px] text-ink-500 dark:text-ink-400">Simulated practice feedback, not an investment decision.</p>
              {scoreDelta !== null && (
                <span className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold",
                  scoreDelta >= 0
                    ? "bg-positive-50 dark:bg-positive-900/20 text-positive-600 dark:text-positive-400"
                    : "bg-clay-50 dark:bg-clay-900/20 text-clay-600 dark:text-clay-400",
                )}>
                  <RotateCcw size={12} />
                  vs last attempt: {previousOverall} → {overallScore} ({scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta})
                </span>
              )}
              <p className="text-ink-600 dark:text-ink-400 text-sm leading-relaxed max-w-sm">
                {report.summary || "Pitch was too short. AI could not generate a full report."}
              </p>
            </div>
            <div className="w-full md:w-64 h-64 shrink-0 flex items-center justify-center">
              {isInsufficientData ? (
                <div className="text-center text-ink-400 opacity-50">
                  <ShieldAlert size={48} className="mx-auto mb-2" />
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em]">Insufficient Data</p>
                </div>
              ) : (
                <ChartFrame>
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart cx="50%" cy="50%" outerRadius="70%" data={RADAR_DATA}>
                      <PolarGrid stroke="var(--color-ink-200)" className="dark:stroke-ink-800" />
                      <PolarAngleAxis dataKey="subject" tick={{ fontSize: 9, fontWeight: 700, fill: 'var(--color-ink-500)' }} />
                      <Radar dataKey="A" stroke="var(--color-brand-500)" fill="var(--color-brand-500)" fillOpacity={0.15} strokeWidth={2} />
                    </RadarChart>
                  </ResponsiveContainer>
                </ChartFrame>
              )}
            </div>
          </div>

          <div>
            <h3 className="text-lg font-semibold flex items-center gap-2 mb-4"><Users className="text-brand-500" size={20} /> {SENTIMENT_HEADING[sessionMode]}</h3>
            {isInsufficientData ? (
               <div className="w-full p-8 border-2 border-dashed border-ink-200 dark:border-ink-800 rounded-3xl text-center text-ink-500 dark:text-ink-400 text-sm font-medium">
                 {evaluationStatus === "failed"
                   ? "Evaluation could not be completed. Your session was saved — try pitching again."
                   : `Your pitch was too short to generate ${sessionMode === "panel" ? "investor sentiment" : "coaching feedback"}. Speak for about a minute or more and cover at least your problem and solution.`}
               </div>
            ) : (
              <div className="grid md:grid-cols-3 gap-4">
                {sentiments.slice(0, 3).map((sent: any, idx: number) => (
                  <div key={idx} className="bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-8 h-8 bg-brand-50 text-brand-600 rounded-lg flex items-center justify-center"><Target size={16} /></div>
                      <div>
                        <p className="text-sm font-bold">{sent.persona}</p>
                        <p className="text-[10px] text-ink-500 dark:text-ink-400">{SENTIMENT_ROLE_LABEL[sessionMode]}</p>
                      </div>
                    </div>
                    <p className="text-xs text-ink-600 dark:text-ink-400 leading-relaxed italic">"{sent.quote}"</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-positive-50/50 dark:bg-positive-900/10 border border-positive-100 dark:border-positive-900/30 rounded-2xl p-6">
              <h3 className="text-positive-700 dark:text-positive-400 font-semibold flex items-center gap-2 mb-4"><TrendingUp size={18} /> Key Strengths</h3>
              {isInsufficientData ? (
                 <p className="text-sm text-ink-500 dark:text-ink-400 italic">Not enough data.</p>
              ) : (
                <ul className="space-y-4">
                  {strengths.map((str: string, i: number) => (
                    <li key={i} className="flex items-start gap-3 text-sm text-ink-700 dark:text-ink-300"><CheckCircle2 className="text-positive-500 shrink-0" size={18} /> {str}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="bg-clay-50/50 dark:bg-clay-900/10 border border-clay-100 dark:border-clay-900/30 rounded-2xl p-6">
              <h3 className="text-clay-700 dark:text-clay-400 font-semibold flex items-center gap-2 mb-4"><AlertTriangle size={18} /> Critical Risks</h3>
              {isInsufficientData ? (
                 <p className="text-sm text-ink-500 dark:text-ink-400 italic">Not enough data.</p>
              ) : (
                <ul className="space-y-4">
                  {risks.map((risk: string, i: number) => (
                    <li key={i} className="flex items-start gap-3 text-sm text-ink-700 dark:text-ink-300"><AlertTriangle className="text-clay-500 shrink-0" size={18} /> {risk}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="space-y-6">
            {canResearch && typeof report.room_read_note === "string" && report.room_read_note && (
              <div className={cn(
                "border rounded-2xl p-5 flex items-start gap-3",
                report.room_read_note.startsWith("Good room-reading")
                  ? "bg-positive-50/50 dark:bg-positive-900/10 border-positive-100 dark:border-positive-900/30"
                  : "bg-spot-50/60 dark:bg-spot-900/10 border-spot-200 dark:border-spot-900/30",
              )}>
                <AlertTriangle size={18} className={cn(
                  "shrink-0 mt-0.5",
                  report.room_read_note.startsWith("Good room-reading") ? "text-positive-500" : "text-spot-500",
                )} />
                <div>
                  <p className="text-sm font-semibold text-ink-800 dark:text-ink-100 mb-1">Reading the Room</p>
                  <p className="text-sm text-ink-600 dark:text-ink-400 leading-relaxed">{report.room_read_note}</p>
                </div>
              </div>
            )}

            {roomReadNoteLocked && (
              <div className="rounded-2xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-950">
                <div className="flex items-start gap-3">
                  <Lock className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" size={18} />
                  <div className="flex-1">
                    <h3 className="font-bold">Room-read research is available with Pro</h3>
                    <p className="mt-1 text-sm text-ink-600 dark:text-ink-300">This report has room-read feedback. Pro includes this optional research alongside the core assessment.</p>
                    <button type="button" onClick={() => showUpgrade('generic')} className="mt-3 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">Explore Pro</button>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-3xl p-8 shadow-sm">
              <h3 className="text-lg font-semibold flex items-center gap-2 mb-6"><CheckCircle2 className="text-brand-500" size={20} /> Actionable Next Steps</h3>
              {isInsufficientData ? (
                <div className="w-full p-8 border-2 border-dashed border-ink-200 dark:border-ink-800 rounded-3xl text-center text-ink-500 dark:text-ink-400 text-sm font-medium">Complete a full pitch session to receive your personalized action plan.</div>
              ) : (
                <div className="space-y-4">
                  {visibleNextSteps.map((step: any, i: number) => (
                    <div key={i} className="flex items-start gap-4 p-4 border border-ink-100 dark:border-ink-800 rounded-2xl hover:border-brand-200 transition-colors">
                      <div className="w-5 h-5 rounded border mt-0.5 shrink-0 border-ink-300 dark:border-ink-600" />
                      <div className="flex-1"><p className="text-sm font-bold text-ink-900 dark:text-ink-100">{step.title}</p><p className="text-xs text-ink-500 dark:text-ink-400 mt-1">{step.desc}</p></div>
                      <span className={cn("text-[10px] font-bold px-2 py-1 rounded", step.priority?.toLowerCase().includes('high') ? "text-clay-600 bg-clay-100" : "text-spot-600 bg-spot-100")}>{step.priority}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {lockedNextSteps > 0 && !canFullImprovementPlan && (
              <div className="rounded-2xl border border-brand-200 bg-brand-50 p-5 dark:border-brand-900 dark:bg-brand-950/40">
                <div className="flex items-start gap-3">
                  <Lock className="mt-0.5 shrink-0 text-brand-700 dark:text-brand-300" size={18} />
                  <div>
                    <h3 className="font-bold">Unlock your full action plan</h3>
                    <p className="mt-1 text-sm">Showing the first {visibleNextSteps.length} actions. {lockedNextSteps} more {lockedNextSteps === 1 ? "action is" : "actions are"} available with a Founder plan.</p>
                    <button type="button" onClick={() => showUpgrade('pdf')} className="mt-3 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700">Explore plans</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-3xl p-6 shadow-sm">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-4"><Play className="text-ink-900 dark:text-white" size={16} /> Pitch Replay</h3>
            {/* Pitch recordings are audio-only; replay lives on the dedicated screen. */}
            <div className="aspect-video bg-ink-900 rounded-xl overflow-hidden relative mb-4 flex flex-col items-center justify-center gap-2 text-center px-4">
              <Play size={22} className="text-white/30" />
              <span className="text-white/80 text-xs font-bold">Audio replay is available from My Pitches</span>
            </div>
            {/* MVP: replay coming soon — restore Link to /replay when re-enabled */}
            <div className="w-full py-3 bg-ink-50 dark:bg-ink-800/50 text-ink-500 dark:text-ink-400 font-bold rounded-xl text-xs flex items-center justify-center gap-2 border border-ink-100 dark:border-ink-800 select-none cursor-default">
               Replay timeline — coming soon
            </div>
          </div>

          {/* Solo practice has no AI in the room, so there is no engagement to show. */}
          {sessionMode !== "solo" && (
          <div className="bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-800 rounded-3xl p-6 shadow-sm">
            <h3 className="text-sm font-semibold flex items-center gap-2 mb-6"><Zap className="text-ink-900 dark:text-white" size={16} /> AI Engagement</h3>
            {engagementRows.length === 0 ? (
              <p className="text-sm text-ink-500 dark:text-ink-400">
                Not enough was said this session to measure engagement. Run a fuller pitch and these figures will appear.
              </p>
            ) : (
              <div className="space-y-4">
                {engagementRows.map((row, i) => (
                  <div
                    key={row.label}
                    className={cn(
                      "flex justify-between items-center gap-4",
                      i < engagementRows.length - 1 && "border-b border-ink-100 dark:border-ink-800 pb-4",
                    )}
                  >
                    <span className="text-sm text-ink-600 dark:text-ink-400">{row.label}</span>
                    <span className={cn(
                      "text-sm font-semibold shrink-0",
                      row.tone === "up" ? "text-positive-500"
                        : row.tone === "down" ? "text-clay-500"
                        : row.tone === "flat" ? "text-ink-500 dark:text-ink-400"
                        : "text-brand-500",
                    )}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          {/* Pro upsell — shown only to someone who would actually gain from it.
              A Pro or trial user already holds these capabilities, so prompting
              them would be selling what they have.
              The old copy promised "PitchNest Prime" and "direct intros to
              tier-1 VCs", neither of which exists anywhere in the product, and
              told free users to "complete a full 15-minute pitch" when a free
              session is capped at 10. */}
          {!canResearch && (
            <div className={cn("bg-linear-to-br rounded-3xl p-6 text-white shadow-lg relative overflow-hidden", isInsufficientData ? "from-ink-500 to-ink-700" : "from-brand-500 to-brand-500")}>
              <div className="relative z-10">
                <div className="w-10 h-10 bg-white/20 backdrop-blur rounded-full flex items-center justify-center mb-4 absolute right-0 top-0">
                  <Star size={20} fill="currentColor" />
                </div>
                <h3 className="text-lg font-semibold mb-2 pr-10">
                  {isInsufficientData ? "Keep practicing" : canPdf ? "Go deeper with Pro" : "Sharpen this before the real room"}
                </h3>
                <p className="text-xs text-white/90 leading-relaxed mb-6">
                  {isInsufficientData
                    ? "Nothing is scored from a session this short. Pitch for longer and the panel writes you a full report."
                    : canPdf
                      ? "You already have the PDF report. Pro adds live market research in the panel and sessions up to 40 minutes."
                      : "Founder includes the full action plan and PDF. Pro adds live market research and sessions up to 40 minutes."}
                </p>
                <button
                  onClick={() => showUpgrade(canPdf ? 'generic' : 'pdf')}
                  disabled={isInsufficientData}
                  className="w-full py-3 bg-white text-brand-600 font-bold rounded-xl text-sm hover:bg-ink-50 transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {canPdf ? "See what Pro adds" : "Explore plans"}
                </button>
              </div>
              <div className="absolute -bottom-10 -right-10 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
            </div>
          )}
        </div>
      </div>

      {/* Prominent bottom-of-report download — full PDF of the report. */}
      <div className="mt-8 pt-6 border-t border-ink-200 dark:border-ink-800 flex flex-col items-center gap-3 text-center">
        <p className="text-sm text-ink-500 dark:text-ink-400 max-w-md">
          {canPdf
            ? "Want the full breakdown? Download the complete report as a PDF to keep, print, or share."
            : "A downloadable PDF is included with Founder/Prep and Pro."}
        </p>
        <button
          onClick={handleDownloadPDF}
          disabled={isDownloading}
          className="px-8 py-4 bg-brand-500 text-white font-semibold rounded-2xl text-base hover:bg-brand-600 transition-all flex items-center gap-3 shadow-lg shadow-brand-500/30 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {canPdf ? (
            <>
              {isDownloading ? <Loader2 size={20} className="animate-spin" /> : <FileDown size={20} />}
              {isDownloading ? "Generating Report…" : "Download Detailed Report"}
            </>
          ) : (
            <><Lock size={20} /> Upgrade to Download</>
          )}
        </button>
      </div>
    </div>
  );
}
