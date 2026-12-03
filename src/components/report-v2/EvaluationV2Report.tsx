import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useUpgrade } from '../ui/UpgradeModal';
import { buildRepitchState } from '../../lib/repitch';
import { downloadPdf, PdfDownloadError } from '../../lib/downloadFile';
import SaveFailureBanner from './SaveFailureBanner';

type Row = Record<string, any>;
type Exchange = Row & { id: string | number; ordinal?: number; result?: Row };
type ViewFilter = 'all' | 'weakest' | 'strongest' | 'unresolved' | 'unanswered';

const asObject = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const asArray = (value: unknown): any[] => Array.isArray(value) ? value : [];
const safeText = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const scoreValue = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const listOfText = (value: unknown): string[] => asArray(value).filter((item) => typeof item === 'string' && item.trim().length > 0);
const titleCase = (value: unknown): string => safeText(value).replace(/[_-]+/gu, ' ').replace(/\b\w/gu, (letter) => letter.toUpperCase());

function idForExchange(exchange: Exchange): string {
  return `exchange-${String(exchange.id).replace(/[^a-zA-Z0-9_-]/gu, '-')}`;
}

function resultDetails(exchange: Exchange): Row {
  return asObject(asObject(exchange.result).details);
}

function answerPerformance(exchange: Exchange): Row {
  return asObject(resultDetails(exchange).answerPerformance);
}

function businessEvidence(exchange: Exchange): Row {
  return asObject(resultDetails(exchange).businessEvidence);
}

function storedAnswerScore(exchange: Exchange): number | null {
  const result = asObject(exchange.result);
  const detail = answerPerformance(exchange);
  const status = safeText(result.answerStatus ?? detail.state);
  if (status === 'not_answered' || status === 'insufficient_evidence' || safeText(result.status) !== 'evaluated') return null;
  return scoreValue(result.answerPerformance) ?? scoreValue(detail.score);
}

function storedBusinessScore(exchange: Exchange): number | null {
  const result = asObject(exchange.result);
  const detail = businessEvidence(exchange);
  if (result.status !== 'evaluated' || safeText(detail.state || result.businessEvidence?.state) !== 'rated') return null;
  return scoreValue(detail.score) ?? scoreValue(result.businessEvidence?.score);
}

function dimensionRows(value: unknown): Row[] {
  if (Array.isArray(value)) return value.map(asObject);
  return Object.values(asObject(value)).map(asObject);
}

function evidenceLabel(ref: Row): string {
  if (ref.type === 'deck') return `Deck page ${safeText(ref.page)}`;
  if (ref.type === 'transcript') return `Transcript moment ${safeText(ref.seq)}`;
  if (ref.type === 'check') return `Check ${safeText(ref.checkId)}`;
  if (ref.type === 'live_signal') return `First impression ${safeText(ref.seq)}`;
  return 'Evidence';
}

export default function EvaluationV2Report({ session, persistenceFailed = false }: { session: Row; persistenceFailed?: boolean }) {
  const { authFetch } = useAuth();
  const { showUpgrade } = useUpgrade();
  const navigate = useNavigate();
  const sessionId = String(session.id);
  const [assessment, setAssessment] = useState<Row | null>(null);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [offline, setOffline] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [startedAt, setStartedAt] = useState(Date.now());
  const [filter, setFilter] = useState<ViewFilter>('all');
  const [investorFilter, setInvestorFilter] = useState('all');
  const [topicFilter, setTopicFilter] = useState('all');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const reportAccess = asObject(assessment?.access);
  const canPdf = reportAccess.pdfDownload === true;
  const canResearch = reportAccess.liveResearch === true;
  const fullInvestorFeedback = reportAccess.fullInvestorFeedback === true;
  const fullImprovementPlan = reportAccess.fullImprovementPlan === true;
  const lockedImprovementItems = Math.max(0, Number(reportAccess.lockedImprovementItems) || 0);
  const upgradeForReport = useCallback(() => showUpgrade('pdf'), [showUpgrade]);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let nextDelay = 3000;
    const begun = Date.now();
    setStartedAt(begun);
    let latestStatus = safeText(assessment?.status);

    const refresh = async () => {
      const [assessmentResult, exchangesResult] = await Promise.allSettled([
        authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/assessment`, { cache: 'no-store', headers: { Accept: 'application/json' } }).then(async (response) => {
          if (!response.ok) throw new Error(`Assessment request failed (${response.status})`);
          return response.json();
        }),
        authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/exchanges`, { cache: 'no-store', headers: { Accept: 'application/json' } }).then(async (response) => {
          if (!response.ok) throw new Error(`Exchange request failed (${response.status})`);
          return response.json();
        }),
      ]);
      if (disposed) return;
      let anyFailed = false;
      if (assessmentResult.status === 'fulfilled') {
        const data = asObject(assessmentResult.value);
        latestStatus = safeText(data.status);
        setAssessment(data);
        setLoadError(false);
      } else {
        anyFailed = true;
      }
      if (exchangesResult.status === 'fulfilled') {
        setExchanges(asArray(asObject(exchangesResult.value).exchanges) as Exchange[]);
      } else {
        anyFailed = true;
      }
      setOffline(anyFailed);
      setInitialLoading(false);
      if (assessmentResult.status === 'rejected' && !assessment) setLoadError(true);

      if (latestStatus === 'pending' || latestStatus === 'processing') {
        timer = setTimeout(refresh, nextDelay);
        nextDelay = Math.min(10_000, nextDelay + 3000);
      }
    };

    void refresh();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
    };
    // assessment is intentionally read only for the initial failure fallback; polling is owned by this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authFetch, sessionId, reloadKey]);

  const status = safeText(assessment?.status);
  const retryAllowed = asObject(assessment?.retry).allowed === true;
  const mode = safeText(assessment?.mode || session.mode || session.evaluation_report?.mode).toLowerCase();
  const isPanel = mode === 'panel';
  const isCoach = mode === 'coach';
  const isSolo = mode === 'solo';
  const config = asObject(session.pitch_config);
  const pp = asObject(assessment?.pitchPerformance);
  const ir = asObject(assessment?.investmentReadiness);
  const ppStatus = safeText(pp.status ?? asObject(asObject(assessment?.scores).pitchPerformance).status);
  const irStatus = safeText(ir.status ?? asObject(asObject(assessment?.scores).investmentReadiness).status);
  const ppScore = scoreValue(pp.score) ?? scoreValue(asObject(asObject(assessment?.scores).pitchPerformance).score);
  const irScore = scoreValue(ir.score) ?? scoreValue(asObject(asObject(assessment?.scores).investmentReadiness).score);
  const findings = asObject(assessment?.findings);
  const plan = asArray(assessment?.improvementPlan).map(asObject);
  const verdict = asObject(assessment?.verdict);
  const coverage = asObject(assessment?.coverage);
  const numericChecks = asObject(assessment?.numericChecks);
  const exchangesById = useMemo(() => new Map(exchanges.map((exchange) => [String(exchange.id), exchange])), [exchanges]);
  const pinnedIds = useMemo(() => new Set(plan.flatMap((item) => asArray(item.relatedExchangeIds).map(String))), [plan]);
  const topicOptions = useMemo(() => [...new Set(exchanges.flatMap((exchange) => {
    const details = resultDetails(exchange);
    return [
      ...asArray(answerPerformance(exchange).dims),
      ...asArray(businessEvidence(exchange).dims),
      details.topicCorrection,
    ].filter((value) => typeof value === 'string') as string[];
  }))].sort(), [exchanges]);
  const investorOptions = useMemo(() => [...new Set(exchanges.map((exchange) => safeText(exchange.investor)).filter(Boolean))].sort(), [exchanges]);
  const retriesByParent = useMemo(() => {
    const grouped = new Map<string, Exchange[]>();
    for (const exchange of exchanges) {
      if (exchange.kind !== 'retry' || !exchange.retryOf) continue;
      const key = String(exchange.retryOf);
      grouped.set(key, [...(grouped.get(key) ?? []), exchange]);
    }
    return grouped;
  }, [exchanges]);

  const orderedExchanges = useMemo(() => {
    const chronological = [...exchanges].sort((a, b) => Number(a.ordinal ?? 0) - Number(b.ordinal ?? 0));
    const pinned = chronological.filter((exchange) => pinnedIds.has(String(exchange.id)));
    const rest = chronological.filter((exchange) => !pinnedIds.has(String(exchange.id)));
    let rows = filter === 'all' ? [...pinned, ...rest] : chronological;
    if (investorFilter !== 'all') rows = rows.filter((exchange) => safeText(exchange.investor) === investorFilter);
    if (topicFilter !== 'all') rows = rows.filter((exchange) => {
      const details = resultDetails(exchange);
      return [...asArray(answerPerformance(exchange).dims), ...asArray(businessEvidence(exchange).dims), details.topicCorrection].includes(topicFilter);
    });
    if (filter === 'unresolved') rows = rows.filter((exchange) => asArray(resultDetails(exchange).gaps).length > 0 || asArray(resultDetails(exchange).checkRefs).length > 0);
    if (filter === 'unanswered') rows = rows.filter((exchange) => {
      const result = asObject(exchange.result);
      return safeText(result.answerStatus) !== 'answered' || safeText(exchange.structuralStatus) !== 'responded';
    });
    if (filter === 'weakest' || filter === 'strongest') {
      const scoreBasisRows = isCoach ? chronological.filter((exchange) => exchange.kind !== 'retry') : chronological;
      const scored = scoreBasisRows.map((exchange) => ({ exchange, score: storedAnswerScore(exchange) })).filter((item): item is { exchange: Exchange; score: number } => item.score !== null);
      if (scored.length) {
        const edge = filter === 'weakest' ? Math.min(...scored.map((item) => item.score)) : Math.max(...scored.map((item) => item.score));
        rows = rows.filter((exchange) => storedAnswerScore(exchange) === edge);
      } else rows = [];
    }
    return rows;
  }, [exchanges, filter, investorFilter, isCoach, pinnedIds, topicFilter]);

  const modeExchanges = useMemo(() => {
    if (isCoach) return orderedExchanges.filter((exchange) => exchange.kind !== 'retry');
    if (isSolo) return orderedExchanges.filter((exchange) => exchange.kind === 'presentation_segment');
    return orderedExchanges;
  }, [isCoach, isSolo, orderedExchanges]);

  const requestRetry = useCallback(async () => {
    if (!retryAllowed || retrying) return;
    setRetrying(true);
    try {
      const response = await authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/assessment/retry`, { method: 'POST', headers: { Accept: 'application/json' } });
      if (!response.ok && response.status !== 202) throw new Error(`Retry failed (${response.status})`);
      setAssessment((current) => ({ ...(current ?? {}), status: 'pending', retry: { ...asObject(current?.retry), allowed: false } }));
      setStartedAt(Date.now());
      setReloadKey((value) => value + 1);
    } catch {
      setOffline(true);
    } finally {
      setRetrying(false);
    }
  }, [authFetch, retryAllowed, retrying, sessionId]);

  const downloadReport = useCallback(async () => {
    if (!canPdf) { showUpgrade('pdf'); return; }
    try {
      await downloadPdf(
        () => authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/pdf`),
        `PitchNest_Report_${String(session.business_name || 'Pitch').replace(/\s+/gu, '_')}.pdf`,
      );
    } catch (error) {
      if (error instanceof PdfDownloadError && error.status === 402) showUpgrade('pdf');
      else setOffline(true);
    }
  }, [authFetch, canPdf, session.business_name, sessionId, showUpgrade]);

  const startAgain = useCallback(() => navigate('/setup', { state: buildRepitchState(session) }), [navigate, session]);

  const copyLikelyQuestions = useCallback(async () => {
    const questions = exchanges.flatMap((exchange) => listOfText(resultDetails(exchange).followUps));
    if (!questions.length) return;
    try {
      await navigator.clipboard.writeText(questions.join('\n'));
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }, [exchanges]);

  if (initialLoading && !assessment) {
    return <main className="mx-auto my-12 max-w-5xl px-4" aria-live="polite"><h1 className="text-2xl font-bold">Loading your V2 assessment</h1><p className="mt-2 text-slate-600 dark:text-zinc-300">Retrieving the assessment and answer evidence for this saved session.</p></main>;
  }
  if (loadError && !assessment) {
    return <main className="mx-auto my-12 max-w-3xl rounded-2xl border border-slate-200 p-8 dark:border-zinc-800"><h1 className="text-2xl font-bold">Could not load this assessment</h1><p className="mt-2 text-slate-600 dark:text-zinc-300">The saved session is available, but its V2 assessment could not be reached.</p><button className="mt-5 rounded-xl bg-sky-600 px-4 py-2 font-semibold text-white" type="button" onClick={() => setReloadKey((value) => value + 1)}>Try again</button></main>;
  }

  const elapsedLong = Date.now() - startedAt >= 180_000;
  const isWorking = status === 'pending' || status === 'processing';
  const businessName = safeText(session.business_name || config.businessName || 'Your pitch');
  const stage = safeText(config.fundingStage || session.funding_stage);
  const industry = safeText(config.industry || session.industry);
  const investorStyle = safeText(config.investorArchetype || session.investor_archetype);
  const duration = safeText(config.duration || session.duration_minutes);
  const deckName = safeText(config.deckName || session.deck_name || (config.deckId ? 'Deck attached' : 'No deck'));
  const keyFindings = asArray(findings.keyFindings).map((item) => typeof item === 'string' ? { text: item } : asObject(item));
  const strengths = listOfText(findings.strengths);
  const risks = listOfText(findings.risks);
  const contradictions = asArray(numericChecks.checks).map(asObject).filter((check) => check.outcome === 'inconsistent');
  const missingEvidence = [...new Set(exchanges.flatMap((exchange) => listOfText(resultDetails(exchange).missingEvidence)))];
  const notCoveredDimensions = [...dimensionRows(pp.dimensions), ...dimensionRows(ir.dimensions)].filter((dimension) => ['not_assessed', 'insufficient_evidence', 'not_applicable'].includes(safeText(dimension.state)));
  const headlineCountsAvailable = typeof coverage.evaluated === 'number' && typeof coverage.exchanges === 'number';

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 text-slate-900 dark:text-zinc-100">
      {persistenceFailed && <SaveFailureBanner />}
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold">{businessName}</h1>
              <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-900 dark:bg-sky-950 dark:text-sky-100">Scoring v2</span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold dark:bg-zinc-800">{titleCase(mode)}</span>
              {status && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold dark:bg-zinc-800">{titleCase(status)}</span>}
              {offline && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-100" role="status">Offline</span>}
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">{session.created_at ? new Date(session.created_at).toLocaleDateString() : ''}{stage ? ` · ${titleCase(stage)}` : ''}{industry ? ` · ${titleCase(industry)}` : ''}</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-300">{isPanel && investorStyle ? `${titleCase(investorStyle)} (simulated) · ` : ''}{duration ? `${duration} minutes · ` : ''}{deckName}</p>
          </div>
          {status === 'complete' && <button type="button" onClick={downloadReport} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-900">Download PDF{!canPdf ? ' · Upgrade' : ''}</button>}
        </div>
        {isWorking && <AssessmentProgress elapsedLong={elapsedLong} />}
        {status === 'partial' && <StatusNotice title="Part of the assessment didn't finish" message="The sections that completed remain available below. Missing sections are marked so you can distinguish them from low scores." action={retryAllowed ? <button type="button" disabled={retrying} onClick={requestRetry} className="rounded-lg bg-sky-600 px-3 py-2 font-semibold text-white disabled:opacity-50">{retrying ? 'Retrying…' : 'Retry assessment'}</button> : undefined} />}
        {status === 'failed' && <StatusNotice title="We couldn't finish the analysis" message="Your session and transcript are saved. No score is shown for an assessment that didn't finish." action={retryAllowed ? <button type="button" disabled={retrying} onClick={requestRetry} className="rounded-lg bg-sky-600 px-3 py-2 font-semibold text-white disabled:opacity-50">{retrying ? 'Retrying…' : 'Retry assessment'}</button> : <p className="mt-2 text-sm">The retry limit has been reached. Contact support if you still need help.</p>} />}
        {status === 'insufficient_evidence' && <StatusNotice title="Not enough of the pitch was captured to assess" message="Aim for at least a minute covering your problem and solution, then practise again." action={<button type="button" onClick={startAgain} className="rounded-lg bg-sky-600 px-3 py-2 font-semibold text-white">Pitch again</button>} />}
        {offline && <p className="mt-4 text-sm text-amber-800 dark:text-amber-200" role="status">Showing the last loaded report. Reconnect to refresh it.</p>}
      </header>

      {status !== 'failed' && status !== 'insufficient_evidence' && (
        <>
          <section aria-labelledby="report-assessment-title" className="space-y-3">
            <h2 id="report-assessment-title" className="text-2xl font-bold">B. Assessment</h2>
            {isWorking && !ppScore && <p className="rounded-xl border border-slate-200 p-4 text-sm dark:border-zinc-800">Your headline assessment is still being prepared. This page will update automatically.</p>}
            <div className="grid gap-4 md:grid-cols-2">
              <ScoreCard title="Pitch Performance" score={ppScore} status={ppStatus} band={pp.band} explanation={pp.explanation} dimensions={pp.dimensions} coverage={coverage} exchangesById={exchangesById} />
              {isSolo
                ? <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"><h3 className="text-xl font-semibold">Investment Readiness</h3><p className="mt-3 text-2xl font-bold">Not applicable</p><p className="mt-1 text-sm text-slate-600 dark:text-zinc-300">There are no investor questions in Solo practice.</p></article>
                : <ScoreCard title="Investment Readiness" score={irScore} status={irStatus} band={ir.band} explanation={ir.explanation} dimensions={ir.dimensions} coverage={coverage} exchangesById={exchangesById} />}
            </div>
            {assessment?.deliveryMetrics && <DeliveryMetrics metrics={asObject(assessment.deliveryMetrics)} />}
            {isPanel ? <PanelVerdict verdict={verdict} fullFeedback={fullInvestorFeedback} /> : <PracticeReadiness readiness={assessment?.practiceReadiness} />}
          </section>

          <section aria-labelledby="report-findings-title" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 id="report-findings-title" className="text-2xl font-bold">C. Key findings</h2>
            <div className="mt-4 grid gap-5 md:grid-cols-2">
              <TextList title="Strengths" items={strengths} empty={status === 'partial' ? 'This part didn’t finish.' : 'No strengths were recorded.'} />
              <div><h3 className="font-semibold">Priorities</h3>{plan.length ? <ul className="mt-2 space-y-3">{plan.slice(0, fullImprovementPlan ? 5 : 3).map((item, index) => <li key={`${item.what}-${index}`} className="rounded-xl bg-slate-50 p-3 dark:bg-zinc-900"><p className="font-medium">{safeText(item.what)}</p>{item.why && <p className="mt-1 text-sm text-slate-600 dark:text-zinc-300">{safeText(item.why)}</p>}{asArray(item.relatedExchangeIds).map((id) => <a key={String(id)} href={`#${idForExchange(exchangesById.get(String(id)) ?? { id })}`} className="mt-2 inline-block text-sm font-semibold text-sky-700 underline dark:text-sky-300">See related answer</a>)}</li>)}</ul> : <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">{status === 'partial' ? 'This part didn’t finish.' : 'No priority items were recorded.'}</p>}</div>
              <div><h3 className="font-semibold">What stood out</h3>{keyFindings.length ? <ul className="mt-2 list-disc space-y-2 pl-5">{keyFindings.map((item, index) => <li key={`${safeText(item.text)}-${index}`}>{safeText(item.text)}<EvidenceChips evidence={item.evidence} exchangesById={exchangesById} /></li>)}</ul> : <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">No additional findings were recorded.</p>}</div>
              <TextList title="Risks and gaps" items={risks} empty={status === 'partial' ? 'This part didn’t finish.' : 'No risks were recorded.'} />
              {contradictions.length > 0 && <div><h3 className="font-semibold">Numerical checks to review</h3><ul className="mt-2 space-y-2">{contradictions.map((check, index) => <li key={`${check.checkId}-${index}`} className="rounded-xl border border-amber-200 p-3 dark:border-amber-900"><p className="font-medium">{titleCase(check.checkId)} · Inconsistent</p>{check.reason && <p className="text-sm">{titleCase(check.reason)}</p>}<EvidenceChips evidence={check.evidence} exchangesById={exchangesById} /></li>)}</ul></div>}
              {missingEvidence.length > 0 && <TextList title="Evidence to gather" items={missingEvidence.slice(0, 5)} />}
              {notCoveredDimensions.length > 0 && <div><h3 className="font-semibold">Not covered in this session</h3><p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">Not counted against you.</p><ul className="mt-2 flex flex-wrap gap-2">{notCoveredDimensions.map((item, index) => <li key={`${item.id}-${index}`} className="rounded-full bg-slate-100 px-3 py-1 text-sm dark:bg-zinc-800">{titleCase(item.id)} · {titleCase(item.state)}</li>)}</ul></div>}
              {headlineCountsAvailable && <p className="text-sm text-slate-600 dark:text-zinc-300">Coverage: {coverage.evaluated} of {coverage.exchanges} answer units evaluated.</p>}
            </div>
          </section>

          <section aria-labelledby="report-answers-title" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="report-answers-title" className="text-2xl font-bold">D. {isCoach ? 'Coaching moments' : isSolo ? 'Presentation sections' : 'Questions and answers'}</h2>
                <p className="text-sm text-slate-600 dark:text-zinc-300">
                  {isCoach
                    ? 'Your first attempt is the score basis. Retries are shown separately so you can compare what changed.'
                    : isSolo
                      ? 'These are the presentation segments captured from your pitch. Solo reports do not invent investor questions.'
                      : 'Stored answer scores appear only when the assessment produced them.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="sr-only" htmlFor="report-investor-filter">Filter by investor</label><select id="report-investor-filter" value={investorFilter} onChange={(event) => setInvestorFilter(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"><option value="all">All investors</option>{investorOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select>
                <label className="sr-only" htmlFor="report-topic-filter">Filter by topic</label><select id="report-topic-filter" value={topicFilter} onChange={(event) => setTopicFilter(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"><option value="all">All topics</option>{topicOptions.map((option) => <option key={option} value={option}>{titleCase(option)}</option>)}</select>
              </div>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Answer filters">{(['all', 'weakest', 'strongest', 'unresolved', 'unanswered'] as ViewFilter[]).map((item) => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${filter === item ? 'bg-sky-700 text-white' : 'bg-slate-100 dark:bg-zinc-800'}`}>{item === 'all' ? 'All answers' : titleCase(item)}</button>)}</div>
            {filter === 'all' && plan.length > 0 && <p className="text-sm font-semibold">Work on these first</p>}
            {modeExchanges.length ? (
              <div className="space-y-3">
                {modeExchanges.map((exchange) => (
                  <React.Fragment key={String(exchange.id)}>
                    {isCoach && <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Your first attempt · score basis</p>}
                    <AnswerCard
                      exchange={exchange}
                      pinned={pinnedIds.has(String(exchange.id)) && filter === 'all'}
                      onUpgrade={upgradeForReport}
                      isCoach={isCoach}
                      isSolo={isSolo}
                    />
                    {isCoach && (retriesByParent.get(String(exchange.id)) ?? []).map((retry) => (
                      <CoachRetryCard key={String(retry.id)} firstAttempt={exchange} retry={retry} onUpgrade={upgradeForReport} />
                    ))}
                  </React.Fragment>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-slate-200 p-4 text-sm dark:border-zinc-800">
                {status === 'partial'
                  ? 'This part didn’t finish.'
                  : isSolo
                    ? 'No presentation sections were captured; no investor questions are fabricated.'
                    : isCoach
                      ? 'No coaching moments are available for this filter.'
                      : 'No answer evidence is available for this filter.'}
              </p>
            )}
          </section>

          <section aria-labelledby="report-feedback-title" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 id="report-feedback-title" className="text-2xl font-bold">E. {isCoach ? 'Riley’s observations' : isSolo ? 'Practice observations' : 'Investor feedback'}</h2>
            {isPanel ? <PanelFeedback verdict={verdict} feedback={assessment?.investorFeedback} locked={!fullInvestorFeedback} onUpgrade={upgradeForReport} /> : <PracticeFeedback feedback={assessment?.investorFeedback} locked={!fullInvestorFeedback} onUpgrade={upgradeForReport} />}
          </section>

          <section aria-labelledby="report-plan-title" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 id="report-plan-title" className="text-2xl font-bold">F. Improvement plan</h2>
            {plan.length ? <div className="mt-4 grid gap-3 md:grid-cols-2">{plan.slice(0, fullImprovementPlan ? 6 : 3).map((item, index) => <article key={`${item.what}-${index}`} className="rounded-xl bg-slate-50 p-4 dark:bg-zinc-900"><p className="text-xs font-bold uppercase tracking-wide text-sky-800 dark:text-sky-300">{titleCase(item.category)} · Priority {safeText(item.priority)}</p><h3 className="mt-1 font-semibold">{safeText(item.what)}</h3>{item.why && <p className="mt-2 text-sm"><strong>Why it matters:</strong> {safeText(item.why)}</p>}{item.how && <p className="mt-2 text-sm"><strong>What to do:</strong> {safeText(item.how)}</p>}{item.progressSignal && <p className="mt-2 text-sm"><strong>How you’ll know:</strong> {safeText(item.progressSignal)}</p>}</article>)}</div> : <p className="mt-3 text-sm text-slate-600 dark:text-zinc-300">{status === 'partial' ? 'This part didn’t finish.' : 'No improvement plan was recorded.'}</p>}
            {lockedImprovementItems > 0 && !fullImprovementPlan && <LockedReportNotice title="Unlock your full improvement plan" message={`The first three actions are shown. ${lockedImprovementItems} more ${lockedImprovementItems === 1 ? 'action is' : 'actions are'} available with a paid plan.`} onUpgrade={upgradeForReport} />}
          </section>

          <section aria-labelledby="report-practice-title" className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
            <h2 id="report-practice-title" className="text-2xl font-bold">G. Practice again</h2>
            <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={startAgain} className="rounded-xl bg-sky-700 px-4 py-2.5 font-semibold text-white hover:bg-sky-800">Pitch again with the same setup</button><button type="button" onClick={copyLikelyQuestions} className="rounded-xl border border-slate-300 px-4 py-2.5 font-semibold dark:border-zinc-700">Copy likely questions</button></div>
            {copyState === 'copied' && <p className="mt-2 text-sm" role="status">Likely questions copied.</p>}{copyState === 'failed' && <p className="mt-2 text-sm" role="status">Could not copy questions. You can copy them from the answer cards.</p>}
          </section>

          {canResearch && assessment?.marketInsights && <details className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"><summary className="cursor-pointer font-semibold">AI research summary · check sources before relying on it</summary><p className="mt-3">{safeText(asObject(assessment.marketInsights).summary)}</p></details>}
        </>
      )}
    </main>
  );
}

function AssessmentProgress({ elapsedLong }: { elapsedLong: boolean }) {
  return <div className="mt-5 rounded-xl bg-slate-50 p-4 dark:bg-zinc-900" aria-live="polite"><h2 className="font-semibold">Analysing your session</h2><ol className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm"><li>Saving your session ✓</li><li>Reviewing your answers</li><li>Building your report</li></ol><p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">{elapsedLong ? 'Taking longer than usual — we’ll keep working; check back from My Pitches.' : 'Usually under a minute.'}</p></div>;
}

function StatusNotice({ title, message, action }: { title: string; message: string; action?: React.ReactNode }) {
  return <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="status"><h2 className="font-bold">{title}</h2><p className="mt-1 text-sm">{message}</p>{action && <div className="mt-3">{action}</div>}</div>;
}

function ScoreCard({ title, score, status, band, explanation, dimensions, coverage, exchangesById }: { title: string; score: number | null; status: string; band: unknown; explanation: unknown; dimensions: unknown; coverage: Row; exchangesById: Map<string, Exchange> }) {
  const noScore = status === 'not_scored' || score === null;
  const rows = dimensionRows(dimensions);
  return <article className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"><div className="flex items-start justify-between gap-3"><h3 className="text-xl font-semibold">{title}</h3>{status === 'provisional' && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold dark:bg-amber-950">Provisional</span>}</div><p className="mt-3 text-4xl font-bold">{noScore ? '—' : score}<span className="ml-1 text-base font-medium text-slate-500 dark:text-zinc-400">{noScore ? '' : '/100'}</span></p>{band && <p className="mt-1 font-semibold">{safeText(band)}</p>}<p className="mt-3 text-sm text-slate-700 dark:text-zinc-300">{noScore && title === 'Investment Readiness' ? 'Not enough evidence for a readiness score — here’s what we could assess.' : safeText(explanation) || (noScore ? 'This score was not produced.' : '')}</p>{typeof coverage.evaluated === 'number' && typeof coverage.exchanges === 'number' && <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">Based on {coverage.evaluated} of {coverage.exchanges} answer units evaluated.</p>}{rows.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold">View dimensions</summary><ul className="mt-3 space-y-3">{rows.map((dimension, index) => <li key={`${dimension.id}-${index}`} className="rounded-lg bg-slate-50 p-3 dark:bg-zinc-900"><p className="font-medium">{titleCase(dimension.id)} · {titleCase(dimension.state)}</p>{dimension.label && <p className="text-sm">{safeText(dimension.label)}</p>}{dimension.rationale && <p className="mt-1 text-sm">{safeText(dimension.rationale)}</p>}{dimension.reason && <p className="mt-1 text-sm">{titleCase(dimension.reason)}</p>}<EvidenceChips evidence={dimension.evidence} exchangesById={exchangesById} /></li>)}</ul></details>}</article>;
}

function EvidenceChips({ evidence, exchangesById }: { evidence: unknown; exchangesById: Map<string, Exchange> }) {
  const refs = asArray(evidence).map(asObject);
  if (!refs.length) return null;
  return <ul className="mt-2 flex flex-wrap gap-2">{refs.map((ref, index) => {
    const match = ref.exchangeId ? exchangesById.get(String(ref.exchangeId)) : undefined;
    const label = evidenceLabel(ref);
    return <li key={`${label}-${index}`}>{match ? <a className="rounded-full bg-sky-100 px-2 py-1 text-xs font-semibold text-sky-900 underline dark:bg-sky-950 dark:text-sky-100" href={`#${idForExchange(match)}`}>{label}</a> : <span className="rounded-full bg-slate-100 px-2 py-1 text-xs dark:bg-zinc-800">{label}</span>}</li>;
  })}</ul>;
}

function TextList({ title, items, empty }: { title: string; items: string[]; empty?: string }) {
  return <div><h3 className="font-semibold">{title}</h3>{items.length ? <ul className="mt-2 list-disc space-y-1 pl-5">{items.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul> : <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">{empty}</p>}</div>;
}

function CoachRetryCard({ firstAttempt, retry, onUpgrade }: { firstAttempt: Exchange; retry: Exchange; onUpgrade: () => void }) {
  const firstScore = storedAnswerScore(firstAttempt);
  const retryScore = storedAnswerScore(retry);
  const firstBusiness = storedBusinessScore(firstAttempt);
  const retryBusiness = storedBusinessScore(retry);
  const improvement = firstScore === null || retryScore === null
    ? null
    : retryBusiness !== null && firstBusiness !== null && retryBusiness > firstBusiness && retryScore >= firstScore
      ? 'More specific'
      : retryScore > firstScore
        ? 'Clearer'
        : retryScore < firstScore
          ? 'Less clear'
          : 'Same';
  const locked = retry.contentLocked === true;

  return (
    <article className="ml-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900 dark:bg-sky-950/20" aria-label="Your retry">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Your retry</h3>
        {improvement && <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900 dark:bg-sky-900 dark:text-sky-100">{improvement}</span>}
      </div>
      {locked ? (
        <LockedReportNotice title="Retry details are locked" message="Your first attempt remains the score basis. A paid plan includes the retry answer for comparison." onUpgrade={onUpgrade} />
      ) : (
        <div className="mt-3 space-y-2">
          <p className="whitespace-pre-wrap text-sm">{safeText(retry.answerText) || 'No retry answer was captured.'}</p>
          <p className="text-sm">Answer performance: {retryScore === null ? 'Not scored' : `${retryScore}/100`}</p>
          {firstScore !== null && retryScore !== null && <p className="text-xs text-slate-600 dark:text-zinc-400">First attempt: {firstScore}/100 · retry: {retryScore}/100. Session scoring uses the first attempt.</p>}
          <p className="text-xs text-slate-600 dark:text-zinc-400">Compare this response with your first attempt above.</p>
        </div>
      )}
    </article>
  );
}

function AnswerCard({ exchange, pinned, onUpgrade, isCoach = false, isSolo = false }: { exchange: Exchange; pinned: boolean; onUpgrade: () => void; isCoach?: boolean; isSolo?: boolean }) {
  const result = asObject(exchange.result);
  const details = resultDetails(exchange);
  const locked = exchange.contentLocked === true;
  const ap = answerPerformance(exchange);
  const be = businessEvidence(exchange);
  const apScore = storedAnswerScore(exchange);
  const beScore = result.status === 'evaluated' && be.state === 'rated' ? scoreValue(asObject(resultDetails(exchange).businessEvidence).score) ?? scoreValue(result.businessEvidence?.score) : null;
  const apLabel = safeText(ap.label);
  const beLabel = safeText(be.label);
  const answerStatus = safeText(result.answerStatus || exchange.structuralStatus || 'not assessed');
  const notBusiness = be.state === 'not_applicable';
  const beUnavailable = be.state === 'insufficient_evidence';
  const improvementType = safeText(details.improvementType);
  const evidence = asArray(details.evidence).map(asObject);
  const unitLabel = exchange.kind === 'presentation_segment' || isSolo
    ? 'Presentation section'
    : isCoach
      ? 'Coach prompt'
      : safeText(exchange.investor) || 'Practice prompt';
  const promptFallback = isSolo ? 'Presentation section' : isCoach ? 'Coach prompt' : 'Practice prompt';
  return (
    <details id={idForExchange(exchange)} className="rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <summary className="cursor-pointer list-none p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold">{unitLabel}{pinned && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900 dark:bg-sky-950 dark:text-sky-100">Work on first</span>}</p>
            <p className="mt-1 text-sm text-slate-700 dark:text-zinc-300">{safeText(exchange.questionText || (locked ? promptFallback : details.objective || promptFallback))}</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold dark:bg-zinc-800">{titleCase(answerStatus)}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <span>Answer performance: {apScore === null ? 'Not scored' : `${apScore}/100${apLabel ? ` · ${apLabel}` : ''}`}</span>
          <span>Business evidence: {notBusiness ? 'Not a business question' : beUnavailable || beScore === null ? 'Not enough evidence' : `${beScore}/100${beLabel ? ` · ${beLabel}` : ''}`}</span>
          {exchange.tipShown && <span>Practice hint shown</span>}{asArray(exchange.interruptions).length > 0 && <span>Interrupted</span>}{asObject(exchange.flags).afterDeadline && <span>Cut by timer</span>}
        </div>
      </summary>
      <div className="border-t border-slate-200 p-4 dark:border-zinc-800">
        {locked ? <LockedReportNotice title="Detailed answer feedback is locked" message="Your question, answer status and available scores remain visible. A paid plan unlocks the answer narrative and suggested wording." onUpgrade={onUpgrade} /> : (
          <div className="space-y-4">
            <div><h4 className="font-semibold">{isSolo ? 'Presentation section' : isCoach ? 'Coach prompt' : 'Question'}</h4><p className="mt-1 text-sm">{safeText(exchange.questionText || details.objective || promptFallback)}</p>{exchange.parentId && <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">Follow-up to {safeText(exchange.parentId)}</p>}</div>
            <div><h4 className="font-semibold">Your answer</h4><p className="mt-1 whitespace-pre-wrap text-sm">{safeText(exchange.answerText) || 'No answer was captured.'}</p>{exchange.answerText && <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Speech-recognised — may contain errors.</p>}</div>
            <div><h4 className="font-semibold">How it landed</h4><p className="mt-1 text-sm">Answer performance: {apScore === null ? answerStatus === 'answered' ? 'Not enough evidence' : titleCase(answerStatus) : `${apScore}/100${apLabel ? ` · ${apLabel}` : ''}`}</p><p className="mt-1 text-sm">Business evidence: {notBusiness ? 'Not a business question' : beUnavailable || beScore === null ? 'Not enough evidence' : `${beScore}/100${beLabel ? ` · ${beLabel}` : ''}`}</p>{(ap.reason || be.reason) && <p className="mt-1 text-sm text-slate-600 dark:text-zinc-300">{safeText(ap.reason || be.reason)}</p>}</div>
            {listOfText(details.strengths).length > 0 && <TextList title="What went well" items={listOfText(details.strengths)} />}
            {listOfText(details.gaps).length > 0 && <TextList title="What to improve" items={listOfText(details.gaps)} />}
            {details.whyItMatters && <p className="text-sm"><strong>Why it matters:</strong> {safeText(details.whyItMatters)}</p>}
            {improvementType && <p className="text-sm"><strong>Improvement focus:</strong> {titleCase(improvementType)}</p>}
            {details.strongerAnswer && <div className="rounded-xl bg-slate-50 p-3 dark:bg-zinc-900"><p className="text-xs font-bold">Suggested wording — built only from what you said. Replace anything in [brackets] with your real figures.</p><p className="mt-2 whitespace-pre-wrap text-sm">{safeText(details.strongerAnswer)}</p></div>}
            {listOfText(details.requiredInputs).length > 0 && <TextList title="What to bring next time" items={[...listOfText(details.requiredInputs), ...listOfText(details.missingEvidence)]} />}
            {listOfText(details.followUps).length > 0 && <TextList title="Likely follow-ups" items={listOfText(details.followUps)} />}
            {details.checkRefs && <p className="text-sm">Financial check references: {asArray(details.checkRefs).map(titleCase).join(', ')}</p>}
            {evidence.length > 0 && <div><h4 className="font-semibold">Evidence</h4><EvidenceChips evidence={evidence} exchangesById={new Map()} /></div>}
          </div>
        )}
      </div>
    </details>
  );
}

function LockedReportNotice({ title, message, onUpgrade }: { title: string; message: string; onUpgrade: () => void }) {
  return <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900 dark:bg-sky-950/40"><div className="flex items-start gap-3"><Lock className="mt-0.5 shrink-0 text-sky-700 dark:text-sky-300" size={18} /><div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm text-slate-700 dark:text-zinc-300">{message}</p><button type="button" onClick={onUpgrade} className="mt-3 rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800">Explore plans</button></div></div></div>;
}

function PanelVerdict({ verdict, fullFeedback }: { verdict: Row; fullFeedback: boolean }) {
  const investors = asArray(verdict.investors).map(asObject);
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"><h3 className="text-lg font-semibold">Panel verdict of record</h3>{verdict.status && <p className="mt-1 text-sm">{titleCase(verdict.status)}</p>}{fullFeedback && verdict.panelSummary && <p className="mt-2 text-sm">{safeText(verdict.panelSummary)}</p>}{investors.length > 0 && <ul className="mt-3 grid gap-2 sm:grid-cols-2">{investors.map((investor, index) => <li key={`${investor.investor}-${index}`} className="rounded-xl bg-slate-100 px-3 py-2 text-sm dark:bg-zinc-800"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{safeText(investor.investor)} · Simulated</p><VerdictOutcomeChip outcome={investor.outcome} /></div>{investor.headline && <p className="mt-2">{safeText(investor.headline)}</p>}</li>)}</ul>}<p className="mt-3 text-xs text-slate-600 dark:text-zinc-400">{safeText(verdict.disclaimer || 'Simulated practice feedback, not an investment decision.')}</p></div>;
}

function VerdictOutcomeChip({ outcome }: { outcome: unknown }) {
  const value = safeText(outcome);
  const labels: Record<string, string> = {
    interested: 'Interested',
    follow_up: 'Further discussion',
    more_evidence: 'More evidence needed',
    not_aligned: 'Not aligned',
    not_ready: 'Not ready yet',
    insufficient_information: 'Not enough to assess',
  };
  const styles: Record<string, string> = {
    interested: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100',
    follow_up: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-100',
    more_evidence: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-100',
    not_aligned: 'bg-slate-200 text-slate-800 dark:bg-zinc-700 dark:text-zinc-100',
    not_ready: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-100',
    insufficient_information: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-100',
  };
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${styles[value] ?? 'bg-slate-200 text-slate-800 dark:bg-zinc-700 dark:text-zinc-100'}`}>{labels[value] ?? titleCase(value || 'unavailable')}</span>;
}

function PracticeReadiness({ readiness }: { readiness: unknown }) {
  const data = asObject(readiness);
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950"><h3 className="text-lg font-semibold">Practice readiness</h3><p className="mt-2 font-medium">{safeText(data.label || data.status || 'Not available')}</p>{data.explanation && <p className="mt-1 text-sm text-slate-600 dark:text-zinc-300">{safeText(data.explanation)}</p>}</div>;
}

function PanelFeedback({ verdict, feedback, locked, onUpgrade }: { verdict: Row; feedback: unknown; locked: boolean; onUpgrade: () => void }) {
  const investors = asArray(verdict.investors).map(asObject);
  const supplemental = asArray(feedback).map(asObject);
  if (locked && (investors.length > 0 || supplemental.length > 0)) return <LockedReportNotice title="Unlock detailed investor feedback" message="Outcome headlines are shown above. A paid plan includes the panel’s reasons and what would change each view." onUpgrade={onUpgrade} />;
  if (!investors.length && !supplemental.length) return <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">{verdict.status === 'unavailable' ? 'The final panel view is unavailable.' : 'No investor feedback was recorded.'}</p>;
  return <div className="mt-4 grid gap-3 md:grid-cols-3">{investors.map((investor, index) => {
    const extra = supplemental.find((item) => item.investor === investor.investor);
    return <article key={`${investor.investor}-${index}`} className="rounded-xl bg-slate-50 p-4 dark:bg-zinc-900"><p className="text-xs font-bold uppercase tracking-wide">{safeText(investor.investor)} · Simulated</p><h3 className="mt-1 font-semibold">{safeText(investor.headline || titleCase(investor.outcome))}</h3><p className="mt-2 text-sm">{listOfText(investor.reasons?.map((reason: Row) => reason.text)).join(' ') || safeText(extra?.whyItMatters)}</p>{listOfText(investor.wouldChangeMyMind).length > 0 && <TextList title="What would change this view" items={listOfText(investor.wouldChangeMyMind)} />}</article>;
  })}</div>;
}

function PracticeFeedback({ feedback, locked, onUpgrade }: { feedback: unknown; locked: boolean; onUpgrade: () => void }) {
  const rows = asArray(feedback).map(asObject);
  if (locked && rows.length > 0) return <LockedReportNotice title="Unlock detailed practice observations" message="Detailed coaching observations are available with a paid plan. Your top-priority answer cards remain available above." onUpgrade={onUpgrade} />;
  if (!rows.length) return <p className="mt-2 text-sm text-slate-600 dark:text-zinc-300">No practice observations were recorded.</p>;
  return <div className="mt-3 rounded-xl bg-slate-50 p-4 dark:bg-zinc-900"><h3 className="font-semibold">Riley’s observations</h3><ul className="mt-2 space-y-3">{rows.map((item, index) => <li key={`${item.exchangeId}-${index}`}><p className="font-medium">{safeText(item.whyItMatters || item.investor || 'Coaching note')}</p>{listOfText(item.strengths).length > 0 && <TextList title="What went well" items={listOfText(item.strengths)} />}{listOfText(item.gaps).length > 0 && <TextList title="To improve" items={listOfText(item.gaps)} />}</li>)}</ul></div>;
}

function DeliveryMetrics({ metrics }: { metrics: Row }) {
  const labels: Array<[string, string]> = [['paceWpm', 'Pace (wpm)'], ['fillerWords', 'Filler words'], ['longPauses', 'Long pauses'], ['talkShare', 'Talk share'], ['answerLength', 'Answer length']];
  const present = labels.filter(([key]) => metrics[key] !== undefined && metrics[key] !== null);
  if (!present.length) return null;
  return <div className="rounded-xl bg-slate-50 p-4 dark:bg-zinc-900"><div className="flex flex-wrap gap-x-5 gap-y-2">{present.map(([key, label]) => <p key={key} className="text-sm"><strong>{label}:</strong> {safeText(metrics[key])}</p>)}</div><p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">Measured from your speech. Shown for awareness; not part of the score.</p></div>;
}
