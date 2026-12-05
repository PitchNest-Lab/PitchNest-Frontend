import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Lock, RotateCcw } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useUpgrade } from '../ui/UpgradeModal';
import { buildRepitchState } from '../../lib/repitch';
import { downloadPdf, PdfDownloadError } from '../../lib/downloadFile';
import SaveFailureBanner from './SaveFailureBanner';
import ReportHeader from './ReportHeader';
import ReportTabs, { type ReportTab } from './ReportTabs';
import OverviewPanel, { type OutcomeView, type Takeaway } from './OverviewPanel';
import QaReviewPanel from './QaReviewPanel';
import { CoachFeedbackPanel, InvestorsPanel } from './InvestorsPanel';
import ActionPlanPanel from './ActionPlanPanel';
import { FailedState, InsufficientState, LoadErrorCard, LoadingCard, PartialNotice, ProcessingState, SectionUnavailable, type RetryState } from './ReportStates';
import { focusRing } from './ReportPrimitives';
import {
  PANEL_ORDER, asArray, asObject, buildScoreViews, byOrdinal, deliveryItems, detailsOf, exchangeId, formatDate, formatDateTime,
  formatDuration, humanize, isEvaluated, isLocked, listOfText, modeLabel, partialSentence, reportMode, reportStatus, reviewCounts,
  reviewSummary, safeText, scoreValue, sortedPlan, uniqueText, type Exchange, type Row,
} from './reportModel';

type TabId = 'overview' | 'qa' | 'investors' | 'coach' | 'plan';
type PdfKind = 'report' | 'qa';
type RetryError = RetryState['error'];

/**
 * Evaluation V2 session report. One route keyed by session id; the visible
 * section (?tab=) and the selected answer (?q=) live in the URL so browser
 * back and refresh work. Changing tabs never refetches or re-runs anything:
 * data loading is owned by one effect keyed on the session (and a retry).
 */
export default function EvaluationV2Report({ session, persistenceFailed = false }: { session: Row; persistenceFailed?: boolean }) {
  const { authFetch } = useAuth();
  const { showUpgrade } = useUpgrade();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionId = String(session.id);
  const [assessment, setAssessment] = useState<Row | null>(null);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [exchangesLoaded, setExchangesLoaded] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [offline, setOffline] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<RetryError>(null);
  const [downloading, setDownloading] = useState<PdfKind | null>(null);
  const [downloadError, setDownloadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [startedAt, setStartedAt] = useState(Date.now());
  const statusRef = useRef('');
  const hasAssessmentRef = useRef(false);
  const tablistRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef(false);
  const upgradeForReport = useCallback(() => showUpgrade('pdf'), [showUpgrade]);

  // Loads the owner-only assessment and exchanges; polls only while the job is
  // pending or processing (3 s, backing off to 10 s). Unchanged behaviour.
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let nextDelay = 3000;
    setStartedAt(Date.now());
    let latestStatus = statusRef.current;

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
        statusRef.current = latestStatus;
        hasAssessmentRef.current = true;
        setAssessment(data);
        setLoadError(false);
      } else {
        anyFailed = true;
        if (!hasAssessmentRef.current) setLoadError(true);
      }
      if (exchangesResult.status === 'fulfilled') {
        setExchanges(asArray(asObject(exchangesResult.value).exchanges) as Exchange[]);
        setExchangesLoaded(true);
      } else {
        anyFailed = true;
      }
      setOffline(anyFailed);
      setInitialLoading(false);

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
  }, [authFetch, sessionId, reloadKey]);

  // ── Derived view data (presentation only; no score is computed here) ──────
  const status = reportStatus(assessment?.status);
  const config = asObject(session.pitch_config);
  const compat = asObject(session.evaluation_report);
  const mode = reportMode(assessment?.mode, session.mode, compat.mode, config.mode);
  const isPanel = mode === 'panel';
  const isCoach = mode === 'coach';
  const isSolo = mode === 'solo';
  const sortedExchanges = useMemo(() => [...exchanges].sort(byOrdinal), [exchanges]);
  const plan = useMemo(() => sortedPlan(assessment?.improvementPlan), [assessment]);
  const access = asObject(assessment?.access);
  const canPdf = access.pdfDownload === true;
  const fullFeedback = access.fullInvestorFeedback === true;
  const fullPlan = access.fullImprovementPlan === true;
  const lockedPlanItems = Math.max(0, Number(access.lockedImprovementItems) || 0);
  const retryInfo = asObject(assessment?.retry);
  const retryAllowed = retryInfo.allowed === true;
  const findings = asObject(assessment?.findings);
  const coverage = asObject(assessment?.coverage);
  const checks = useMemo(() => asArray(asObject(assessment?.numericChecks).checks).map(asObject), [assessment]);
  const { pp, ir, sharedSummary } = useMemo(() => buildScoreViews(asObject(assessment), mode, status), [assessment, mode, status]);
  const counts = useMemo(() => reviewCounts(sortedExchanges), [sortedExchanges]);
  const verdict = asObject(assessment?.verdict);
  // Only a completed assessment carries a final panel view of record. A
  // processing failure or a partial run never shows one, whatever is stored.
  const canonicalVerdict = status === 'complete' && isPanel && ['ready', 'insufficient_information', 'unavailable'].includes(safeText(verdict.status));
  const investorFeedback = useMemo(() => asArray(assessment?.investorFeedback).map(asObject), [assessment]);
  const coachRows = investorFeedback.filter((row) => !safeText(row.investor) || safeText(row.investor) === 'Riley');
  const unlockedEvaluated = sortedExchanges.filter((exchange) => isEvaluated(exchange) && !isLocked(exchange));
  const followUps = uniqueText(unlockedEvaluated.flatMap((exchange) => listOfText(detailsOf(exchange).followUps)));

  const businessName = safeText(session.business_name || config.businessName).trim() || 'Your pitch';
  const stage = humanize(config.fundingStage || session.funding_stage);
  const industry = humanize(config.industry || session.industry);
  const persona = safeText(config.investorArchetype || session.investor_archetype).trim();
  const actualDuration = formatDuration(compat.duration);
  const selectedMinutes = Number(config.duration);
  const selectedDuration = Number.isFinite(selectedMinutes) && selectedMinutes > 0 ? `${selectedMinutes}-minute session` : '';
  const durationLabel = actualDuration && selectedDuration ? `${actualDuration} of a ${selectedDuration}` : actualDuration || selectedDuration;
  const deckName = safeText(config.deckName).trim();
  const deckStatus = safeText(asObject(coverage.deck).status);
  const deckLabel = deckName
    ? deckStatus === 'ready' ? `${deckName} (reviewed)` : deckStatus === 'unavailable' ? `${deckName} (couldn’t be read)` : deckName
    : config.deckId ? 'Deck attached' : 'No deck';
  const reviewed = status === 'complete' || status === 'partial' ? reviewSummary(counts, mode) : '';
  const versionLabel = safeText(assessment?.assessmentVersion || session.assessment_version);
  const meta = [formatDate(session.created_at), stage, industry, modeLabel(mode)].filter(Boolean);
  const details = ([
    ['Date', formatDateTime(session.created_at)],
    ['Mode', modeLabel(mode)],
    isPanel && persona ? ['Investor panel', `${persona} (simulated)`] : null,
    ['Duration', durationLabel],
    ['Deck', deckLabel],
    reviewed ? ['Reviewed', reviewed] : null,
    ['Scoring', `PitchNest Evaluation V2${versionLabel ? ` (${versionLabel})` : ''}`],
  ] as Array<[string, string] | null>).filter((row): row is [string, string] => Boolean(row && row[1]));

  // ── Tabs and URL state ────────────────────────────────────────────────────
  // Every supported section stays reachable. A section that did not finish (or
  // is gated) shows one honest state when opened instead of disappearing.
  const tabs: ReportTab<TabId>[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'qa', label: isSolo ? 'Presentation Review' : 'Q&A Review' },
    ...(isPanel ? [{ id: 'investors' as const, label: 'Investors' }] : []),
    ...(isCoach ? [{ id: 'coach' as const, label: 'Coach Feedback' }] : []),
    { id: 'plan', label: 'Action Plan' },
  ];
  const requestedTab = searchParams.get('tab');
  const aliasedTab = requestedTab === 'investors' && isCoach ? 'coach' : requestedTab === 'coach' && isPanel ? 'investors' : requestedTab;
  const activeTab: TabId = tabs.some((tab) => tab.id === aliasedTab) ? aliasedTab as TabId : 'overview';
  const selectedQ = searchParams.get('q');

  // Navigation keeps any state the live room passed (e.g. the save-failure flag).
  const baseState = useMemo(() => {
    const { reportQaFromList: _fromList, ...rest } = asObject(location.state);
    return Object.keys(rest).length ? rest : null;
  }, [location.state]);
  const updateParams = useCallback((changes: Record<string, string | null>, options: { replace?: boolean; fromList?: boolean } = {}) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() === searchParams.toString()) return;
    setSearchParams(next, { replace: options.replace, state: options.fromList ? { ...(baseState ?? {}), reportQaFromList: true } : baseState });
  }, [baseState, searchParams, setSearchParams]);

  const selectTab = useCallback((id: TabId, via: 'pointer' | 'keyboard') => {
    updateParams({ tab: id === 'overview' ? null : id, q: null }, { replace: via === 'keyboard' });
  }, [updateParams]);

  const goToTab = useCallback((id: TabId, q?: string) => {
    const nextQ = id === 'qa' && q ? q : null;
    // Only a real change moves focus; otherwise a later tab click would jump.
    if (id !== activeTab || nextQ !== selectedQ) pendingFocus.current = true;
    updateParams({ tab: id === 'overview' ? null : id, q: nextQ });
  }, [activeTab, selectedQ, updateParams]);

  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    tablistRef.current?.scrollIntoView?.({ block: 'start' });
    panelRef.current?.focus({ preventScroll: true });
  }, [activeTab, selectedQ]);

  const selectQuestion = useCallback((id: string | null) => {
    if (id === null) {
      if (asObject(location.state).reportQaFromList) navigate(-1);
      else updateParams({ q: null }, { replace: true });
      return;
    }
    updateParams({ tab: 'qa', q: id }, { fromList: true });
  }, [location.state, navigate, updateParams]);
  // Previous / Next replace the entry, so Back still returns to the list (phones) or the previous page.
  const stepQuestion = useCallback((id: string) => {
    updateParams({ tab: 'qa', q: id }, { replace: true, fromList: asObject(location.state).reportQaFromList === true });
  }, [location.state, updateParams]);
  const openAnswer = useCallback((id: string) => goToTab('qa', id), [goToTab]);

  // ── Actions ───────────────────────────────────────────────────────────────
  const requestRetry = useCallback(async () => {
    if (!retryAllowed || retrying) return;
    setRetrying(true);
    setRetryError(null);
    try {
      const response = await authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/assessment/retry`, { method: 'POST', headers: { Accept: 'application/json' } });
      if (response.ok || response.status === 202) {
        statusRef.current = 'pending';
        setAssessment((current) => ({ ...(current ?? {}), status: 'pending', retry: { ...asObject(current?.retry), allowed: false } }));
        setStartedAt(Date.now());
        setReloadKey((value) => value + 1);
        return;
      }
      const body = asObject(await response.json().catch(() => null));
      if (body.code === 'IN_PROGRESS') {
        statusRef.current = 'processing';
        setAssessment((current) => ({ ...(current ?? {}), status: 'processing', retry: { ...asObject(current?.retry), allowed: false } }));
        setReloadKey((value) => value + 1);
      } else if (body.code === 'RETRY_LIMIT') {
        setRetryError('limit');
        setAssessment((current) => ({ ...(current ?? {}), retry: { ...asObject(current?.retry), allowed: false, remaining: 0 } }));
      } else if (response.status === 429) {
        setRetryError('rate');
      } else if (response.status === 409) {
        setReloadKey((value) => value + 1);
      } else {
        setRetryError('failed');
      }
    } catch {
      setRetryError('failed');
    } finally {
      setRetrying(false);
    }
  }, [authFetch, retryAllowed, retrying, sessionId]);

  // Two PDFs: the report (original PitchNest design) and the questions-and-answers PDF.
  const downloadReport = useCallback(async (kind: PdfKind) => {
    if (downloading) return;
    if (!canPdf) { showUpgrade('pdf'); return; }
    setDownloading(kind);
    setDownloadError(false);
    try {
      await downloadPdf(
        () => authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/pdf${kind === 'qa' ? '?type=qa' : ''}`),
        `PitchNest_${kind === 'qa' ? 'Questions_and_Answers' : 'Report'}_${String(session.business_name || 'Pitch').replace(/\s+/gu, '_')}.pdf`,
      );
    } catch (error) {
      if (error instanceof PdfDownloadError && error.status === 402) showUpgrade('pdf');
      else setDownloadError(true);
    } finally {
      setDownloading(null);
    }
  }, [authFetch, canPdf, downloading, session.business_name, sessionId, showUpgrade]);

  const pitchAgain = useCallback(() => navigate('/setup', { state: { repitch: buildRepitchState(session) } }), [navigate, session]);

  const retryState: RetryState = {
    allowed: retryAllowed,
    remaining: scoreValue(retryInfo.remaining),
    busy: retrying,
    error: retryError,
    onRetry: () => { void requestRetry(); },
  };

  // ── Header ────────────────────────────────────────────────────────────────
  const actions = status === 'complete' || status === 'partial' ? (
    <>
      {status === 'complete' && ([['report', 'Report PDF'], ['qa', 'Q&A PDF']] as Array<[PdfKind, string]>).map(([kind, label]) => (
        <button
          key={kind}
          type="button"
          onClick={() => { void downloadReport(kind); }}
          disabled={downloading !== null}
          aria-label={`Download ${label}${canPdf ? '' : ' (paid plans)'}`}
          className="btn-secondary px-4 py-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {canPdf ? <Download size={16} aria-hidden="true" /> : <Lock size={16} aria-hidden="true" />}
          {downloading === kind ? 'Preparing…' : canPdf ? label : `${label} (paid plans)`}
        </button>
      ))}
      <button type="button" onClick={pitchAgain} className="btn-secondary px-4 py-2"><RotateCcw size={16} aria-hidden="true" /> Pitch again</button>
    </>
  ) : undefined;

  // ── Body by assessment state ─────────────────────────────────────────────
  let body: React.ReactNode;
  if (initialLoading && !assessment) {
    body = <LoadingCard />;
  } else if (loadError && !assessment) {
    body = <LoadErrorCard onRetry={() => setReloadKey((value) => value + 1)} />;
  } else if (status === 'pending' || status === 'processing') {
    body = <ProcessingState status={status} exchanges={sortedExchanges} mode={mode} elapsedLong={Date.now() - startedAt >= 180_000} checks={checks} onUpgrade={upgradeForReport} />;
  } else if (status === 'failed') {
    body = <FailedState retry={retryState} exchanges={sortedExchanges} mode={mode} onPitchAgain={pitchAgain} />;
  } else if (status === 'insufficient_evidence') {
    body = <InsufficientState statusReason={safeText(assessment?.statusReason)} exchanges={sortedExchanges} mode={mode} words={scoreValue(asObject(assessment?.deliveryMetrics).founderWords)} onPitchAgain={pitchAgain} />;
  } else if (status === 'complete' || status === 'partial') {
    body = (
      <div>
        <ReportTabs ref={tablistRef} tabs={tabs} active={activeTab} onSelect={selectTab} label="Report sections" />
        <div ref={panelRef} role="tabpanel" id={`report-panel-${activeTab}`} aria-labelledby={`report-tab-${activeTab}`} tabIndex={0} className={`mt-6 rounded-2xl ${focusRing}`}>
          {activeTab === 'overview' && renderOverview()}
          {activeTab === 'qa' && (
            <QaReviewPanel
              mode={mode}
              status={status}
              unavailable={!exchangesLoaded}
              onReload={() => setReloadKey((value) => value + 1)}
              exchanges={sortedExchanges}
              plan={plan}
              selectedId={selectedQ}
              onSelect={selectQuestion}
              onStep={stepQuestion}
              failures={asObject(coverage.failures)}
              checks={checks}
              retry={{ allowed: retryAllowed, busy: retrying, failedToStart: retryError !== null, onRetry: retryState.onRetry }}
              onUpgrade={upgradeForReport}
            />
          )}
          {activeTab === 'investors' && (status === 'partial' ? (
            <SectionUnavailable
              title="The panel’s final views didn’t finish"
              message="The simulated panel gives its final views after your headline scores are worked out, and that step didn’t finish for this session. This is a processing problem on our side, not the panel’s judgement of your business."
              retry={retryState}
              reviewLabel="Review your answers"
              onReview={() => goToTab('qa')}
            />
          ) : (
            <InvestorsPanel verdict={verdict} feedback={investorFeedback} fullFeedback={fullFeedback} exchanges={sortedExchanges} onOpenAnswer={openAnswer} onUpgrade={upgradeForReport} />
          ))}
          {activeTab === 'coach' && (status === 'partial' && coachRows.length === 0 ? (
            <SectionUnavailable
              title="Riley’s summary didn’t finish"
              message="Riley’s overall coaching notes are written from the full analysis, which didn’t finish for this session. Each coaching moment that was reviewed already has its own feedback in Q&A Review."
              retry={retryState}
              reviewLabel="Review your coaching moments"
              onReview={() => goToTab('qa')}
            />
          ) : (
            <CoachFeedbackPanel feedback={coachRows} exchanges={sortedExchanges} practiceReadiness={asObject(assessment?.practiceReadiness)} fullFeedback={fullFeedback} onOpenAnswer={openAnswer} onUpgrade={upgradeForReport} />
          ))}
          {activeTab === 'plan' && (
            <ActionPlanPanel
              unavailable={status === 'partial' && plan.length === 0 ? (
                <SectionUnavailable
                  title="Your action plan didn’t finish"
                  message="Your action plan is written from the full analysis, which didn’t finish for this session. Each reviewed answer in Q&A Review already has its own feedback and a stronger way to answer."
                  retry={retryState}
                  reviewLabel={isSolo ? 'Review your presentation' : 'Review your answers'}
                  onReview={() => goToTab('qa')}
                />
              ) : undefined}
              plan={plan}
              fullPlan={fullPlan}
              lockedCount={lockedPlanItems}
              exchanges={sortedExchanges}
              mode={mode}
              followUps={followUps}
              research={access.liveResearch === true ? safeText(asObject(assessment?.marketInsights).summary).trim() : ''}
              onOpenAnswer={openAnswer}
              onUpgrade={upgradeForReport}
              onPitchAgain={pitchAgain}
            />
          )}
        </div>
      </div>
    );
  } else {
    body = <LoadErrorCard onRetry={() => setReloadKey((value) => value + 1)} />;
  }

  function renderOverview() {
    const partial = status === 'partial';
    const realScore = (state: string) => state === 'scored' || state === 'provisional';
    const cards = partial ? [pp, ir].filter((card) => realScore(card.state)) : [pp, ir];
    const firstFinding = asArray(findings.keyFindings)[0];
    const summary = partial
      ? ''
      : safeText(findings.overallAssessment).trim() || sharedSummary || (typeof firstFinding === 'string' ? firstFinding : safeText(asObject(firstFinding).text)).trim();
    let outcome: OutcomeView | null = null;
    if (canonicalVerdict) {
      const investors = asArray(verdict.investors).map(asObject).filter((investor) => safeText(investor.investor))
        .sort((a, b) => rankInvestor(a.investor) - rankInvestor(b.investor));
      outcome = verdict.status === 'ready' && investors.length
        ? { kind: 'ready', investors: investors.map((investor) => ({ name: safeText(investor.investor), outcome: safeText(investor.outcome) })) }
        : { kind: verdict.status === 'unavailable' ? 'unavailable' : 'insufficient', investors: [] };
    }
    const exchangeIds = new Set(sortedExchanges.map(exchangeId));
    let wentWell: Takeaway[];
    let priorities: Takeaway[];
    if (partial) {
      // Only text the evaluator saved for answers it finished, never for locked
      // ones; at most one point per answer, so two points cover two answers.
      wentWell = uniqueText(unlockedEvaluated.map((exchange) => listOfText(detailsOf(exchange).strengths)[0]).filter(Boolean)).slice(0, 2).map((text) => ({ text }));
      priorities = [];
      const seen = new Set<string>();
      for (const exchange of unlockedEvaluated) {
        const text = listOfText(detailsOf(exchange).gaps)[0];
        if (!text || priorities.length >= 2 || seen.has(text.toLowerCase())) continue;
        seen.add(text.toLowerCase());
        priorities.push({ text, exchangeId: exchangeId(exchange) });
      }
    } else {
      wentWell = listOfText(findings.strengths).slice(0, 2).map((text) => ({ text }));
      priorities = plan.length
        ? plan.slice(0, 2).map((item) => ({ text: safeText(item.what), exchangeId: asArray(item.relatedExchangeIds).map(String).find((id) => exchangeIds.has(id)) }))
        : listOfText(findings.risks).slice(0, 2).map((text) => ({ text }));
    }
    const missing = [
      cards.length === 0 ? 'headline scores' : '',
      isPanel && !canonicalVerdict ? 'the panel’s views' : '',
      plan.length === 0 ? 'your action plan' : '',
    ].filter(Boolean);
    return (
      <OverviewPanel
        notice={partial ? <PartialNotice sentence={partialSentence(counts, mode)} missing={missing} retry={retryState} /> : undefined}
        cards={cards}
        summary={summary}
        outcome={outcome}
        wentWell={wentWell}
        priorities={priorities}
        takeawayNote={partial && (wentWell.length || priorities.length) ? 'From the answers reviewed so far.' : undefined}
        deliveryItems={deliveryItems(assessment?.deliveryMetrics)}
        primaryLabel={isSolo ? 'Review your presentation' : isCoach ? 'Review your coaching moments' : 'Review your answers'}
        primaryIsMain={!partial || !retryAllowed}
        onPrimary={() => goToTab('qa')}
        onOpenPlan={tabs.some((tab) => tab.id === 'plan') && plan.length ? () => goToTab('plan') : undefined}
        onOpenInvestors={tabs.some((tab) => tab.id === 'investors') ? () => goToTab('investors') : undefined}
        onOpenAnswer={openAnswer}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 text-slate-900 dark:text-zinc-100">
      {persistenceFailed && <SaveFailureBanner />}
      <ReportHeader businessName={businessName} status={assessment ? status : null} offline={offline} meta={meta} details={details} actions={actions} />
      {downloadError && <p className="text-sm text-amber-800 dark:text-amber-200" role="alert">We couldn’t download the PDF. Please try again.</p>}
      {body}
    </div>
  );
}

const rankInvestor = (name: unknown) => {
  const index = PANEL_ORDER.indexOf(safeText(name));
  return index === -1 ? PANEL_ORDER.length : index;
};
