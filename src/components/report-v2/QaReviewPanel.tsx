import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  BulletList, Chip, CopyButton, Disclosure, LockedNotice, PlaceholderText, bodyText, focusRing, linkButton, mutedText, strongText,
} from './ReportPrimitives';
import {
  CHECK_LABELS, CHECK_REASON_LABELS, IMPROVEMENT_TYPE_LABELS, QUESTION_KINDS, STRUCTURAL_NOTES,
  answerScore, asArray, asObject, businessScore, businessState, byOrdinal, checkComparison, detailsOf, dimensionName,
  evaluationStatus, evidenceView, excerpt, exchangeId, exchangeTitle, isLocked, isPresentation, isRetry, isUnanswered,
  kindTag, listOfText, presentationNumbers, priorityExchangeIds, priorityFocusIds, resultOf, safeText, unscoredStatus, uniqueText,
  type Exchange, type ReportMode, type ReportStatus, type Row,
} from './reportModel';

type ShowFilter = 'all' | 'weakest' | 'strongest' | 'unanswered';

export interface RetryControl {
  allowed: boolean;
  busy: boolean;
  failedToStart?: boolean;
  onRetry: () => void;
}

const narrowScreen = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023px)').matches;

/**
 * Master-detail review of each answer. Wide screens show a compact list and
 * the selected answer side by side; narrow screens show the list, then the
 * answer with a Back action. The selected answer lives in the URL (?q=).
 */
export default function QaReviewPanel({
  mode, status, unavailable = false, onReload, exchanges, plan, selectedId, onSelect, failures, checks, retry, onUpgrade,
}: {
  mode: ReportMode;
  status: ReportStatus;
  /** The answers request has not succeeded yet (e.g. offline), so "none captured" would be untrue. */
  unavailable?: boolean;
  onReload?: () => void;
  exchanges: Exchange[];
  plan: Row[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  failures: Row;
  checks: Row[];
  retry: RetryControl;
  onUpgrade: () => void;
}) {
  const [show, setShow] = useState<ShowFilter>('all');
  const [investor, setInvestor] = useState('all');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterSelect = useRef(false);

  const sorted = useMemo(() => [...exchanges].sort(byOrdinal), [exchanges]);
  const byId = useMemo(() => new Map(sorted.map((exchange) => [exchangeId(exchange), exchange])), [sorted]);
  const numbering = useMemo(() => presentationNumbers(sorted), [sorted]);
  // A coached retry is shown under the answer it retries, never as its own question.
  const retriesByParent = useMemo(() => {
    const grouped = new Map<string, Exchange[]>();
    for (const exchange of sorted) {
      const parent = safeText(exchange.retryOf);
      if (!isRetry(exchange) || !parent || !byId.has(parent)) continue;
      grouped.set(parent, [...(grouped.get(parent) ?? []), exchange]);
    }
    return grouped;
  }, [byId, sorted]);
  const items = useMemo(() => {
    if (mode === 'solo') return sorted.filter(isPresentation);
    return sorted.filter((exchange) => !(isRetry(exchange) && byId.has(safeText(exchange.retryOf))));
  }, [byId, mode, sorted]);
  const itemIds = useMemo(() => new Set(items.map(exchangeId)), [items]);
  // "Priority" marks only the answers behind the top-priority actions, so it stays meaningful.
  const priorityIds = useMemo(() => new Set(priorityFocusIds(plan)), [plan]);

  const defaultId = useMemo(() => {
    const priority = [...priorityFocusIds(plan), ...priorityExchangeIds(plan)].find((id) => itemIds.has(id));
    return priority ?? exchangeIdOrNull(items.find((exchange) => QUESTION_KINDS.has(safeText(exchange.kind))) ?? items[0]);
  }, [itemIds, items, plan]);

  const resolvedSelected = useMemo(() => {
    if (!selectedId || !byId.has(selectedId)) return null;
    if (itemIds.has(selectedId)) return selectedId;
    const parent = safeText(byId.get(selectedId)?.retryOf);
    return itemIds.has(parent) ? parent : null;
  }, [byId, itemIds, selectedId]);
  const activeId = resolvedSelected ?? defaultId;
  const active = activeId ? byId.get(activeId) ?? null : null;

  useEffect(() => {
    if (!focusAfterSelect.current) return;
    focusAfterSelect.current = false;
    if (narrowScreen()) {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.closest('[data-qa-detail]')?.scrollIntoView?.({ block: 'start' });
    }
  }, [activeId, resolvedSelected]);

  const scored = items.filter((exchange) => answerScore(exchange) !== null);
  const investors = [...new Set(items.map((exchange) => safeText(exchange.investor)).filter(Boolean))];
  const showOptions: Array<[ShowFilter, string]> = [
    ['all', mode === 'solo' ? 'All sections' : 'All answers'],
    ...(scored.length >= 2 ? [['weakest', 'Weakest first'], ['strongest', 'Strongest first']] as Array<[ShowFilter, string]> : []),
    ...(items.some(isUnanswered) ? [['unanswered', 'Unanswered or cut off']] as Array<[ShowFilter, string]> : []),
  ];
  const effectiveShow = showOptions.some(([value]) => value === show) ? show : 'all';

  let visible = items;
  if (investor !== 'all') visible = visible.filter((exchange) => safeText(exchange.investor) === investor);
  if (effectiveShow === 'unanswered') visible = visible.filter(isUnanswered);
  if (effectiveShow === 'weakest' || effectiveShow === 'strongest') {
    visible = visible
      .filter((exchange) => answerScore(exchange) !== null)
      .sort((a, b) => effectiveShow === 'weakest' ? (answerScore(a)! - answerScore(b)!) : (answerScore(b)! - answerScore(a)!));
  }

  if (!items.length) {
    return (
      <div className="card p-6 text-center">
        {unavailable ? (
          <>
            <p className={cn('text-sm', bodyText)}>Your answers couldn’t be loaded. Check your connection and try again.</p>
            {onReload && <button type="button" onClick={onReload} className="btn-secondary mt-4 px-5 py-2">Try again</button>}
          </>
        ) : (
          <p className={cn('text-sm', bodyText)}>{mode === 'solo' ? 'No presentation sections were captured in this session.' : 'No answers were captured in this session.'}</p>
        )}
      </div>
    );
  }

  const select = (id: string) => {
    focusAfterSelect.current = id !== activeId || !resolvedSelected;
    onSelect(id);
  };
  const listNoun = mode === 'solo' ? 'sections' : 'answers';
  const orderNote = effectiveShow === 'weakest' ? 'Sorted by answer score, weakest first' : effectiveShow === 'strongest' ? 'Sorted by answer score, strongest first' : 'In session order';

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
      <div className={cn(resolvedSelected ? 'hidden lg:block' : 'block', 'lg:sticky lg:top-20')}>
        <div className="card p-3 sm:p-4">
          <div className="flex flex-wrap items-center gap-2 px-1">
            <label className="sr-only" htmlFor="qa-show-filter">Show</label>
            <select id="qa-show-filter" value={effectiveShow} onChange={(event) => setShow(event.target.value as ShowFilter)} className={cn('min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200', focusRing)}>
              {showOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            {investors.length >= 2 && (
              <>
                <label className="sr-only" htmlFor="qa-investor-filter">Investor</label>
                <select id="qa-investor-filter" value={investor} onChange={(event) => setInvestor(event.target.value)} className={cn('min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200', focusRing)}>
                  <option value="all">Everyone</option>
                  {investors.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </>
            )}
          </div>
          <p className={cn('mt-2 px-1 text-xs', mutedText)}>{`${visible.length} of ${items.length} ${listNoun} · ${orderNote}`}</p>
          {visible.length ? (
            <ul className="custom-scrollbar mt-2 space-y-1 lg:max-h-[calc(100vh-12rem)] lg:overflow-y-auto lg:pr-1" aria-label={mode === 'solo' ? 'Presentation sections' : 'Questions and answers'}>
              {visible.map((exchange) => (
                <li key={exchangeId(exchange)}>
                  <ListRow
                    exchange={exchange}
                    mode={mode}
                    status={status}
                    numbering={numbering.get(exchangeId(exchange))}
                    selected={exchangeId(exchange) === activeId}
                    priority={priorityIds.has(exchangeId(exchange))}
                    onClick={() => select(exchangeId(exchange))}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className={cn('mt-3 px-1 pb-2 text-sm', mutedText)}>No answers match this filter.</p>
          )}
        </div>
      </div>

      <div className={cn(resolvedSelected ? 'block' : 'hidden lg:block', 'min-w-0 scroll-mt-24')} data-qa-detail>
        {resolvedSelected && (
          <button type="button" onClick={() => onSelect(null)} className={cn(linkButton, 'mb-3 lg:hidden')}>
            <ArrowLeft size={16} aria-hidden="true" /> {mode === 'solo' ? 'All sections' : 'All questions'}
          </button>
        )}
        {active && (
          <AnswerDetail
            exchange={active}
            mode={mode}
            status={status}
            numbering={numbering.get(exchangeId(active))}
            parent={active.parentId ? byId.get(safeText(active.parentId)) : undefined}
            parentNumbering={active.parentId ? numbering.get(safeText(active.parentId)) : undefined}
            retries={retriesByParent.get(exchangeId(active)) ?? []}
            priority={priorityIds.has(exchangeId(active))}
            failureCode={safeText(asObject(failures)[exchangeId(active)])}
            checks={checks}
            retry={retry}
            onUpgrade={onUpgrade}
            onOpenAnswer={select}
            headingRef={headingRef}
          />
        )}
      </div>
    </div>
  );
}

const exchangeIdOrNull = (exchange: Exchange | undefined) => (exchange ? exchangeId(exchange) : null);

export function ListRow({ exchange, mode, status, numbering, selected, priority, onClick, expanded }: { exchange: Exchange; mode: ReportMode; status: ReportStatus; numbering?: { index: number; count: number }; selected: boolean; priority: boolean; onClick: () => void; expanded?: boolean }) {
  const score = answerScore(exchange);
  const title = exchangeTitle(exchange, mode, numbering);
  const tag = kindTag(exchange);
  const text = isPresentation(exchange) ? safeText(exchange.answerText) : safeText(exchange.questionText);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={expanded === undefined && selected ? 'true' : undefined}
      aria-expanded={expanded}
      className={cn(
        'w-full rounded-xl px-3 py-2.5 text-left transition-colors',
        focusRing,
        selected
          ? 'bg-indigo-50 shadow-[inset_3px_0_0_#F5B82E] dark:bg-indigo-950/40 dark:shadow-[inset_3px_0_0_#FFD268]'
          : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50',
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className={cn('block text-xs font-semibold', selected ? 'text-indigo-700 dark:text-indigo-200' : mutedText)}>{tag ? `${title} · ${tag}` : title}</span>
          {text && <span className={cn('mt-0.5 line-clamp-2 text-sm leading-snug', strongText)}>{excerpt(text, 140)}</span>}
        </span>
        <span className="shrink-0 text-right">
          {score !== null
            ? <span className={cn('block text-sm font-semibold tabular-nums', strongText)}>{score}<span className={cn('text-xs font-medium', mutedText)}>/100</span></span>
            : <span className={cn('block text-xs', mutedText)}>{unscoredStatus(exchange, status)}</span>}
          {priority && <span className="mt-0.5 block text-[11px] font-semibold text-amber-700 dark:text-amber-400">Priority</span>}
          {isLocked(exchange) && <span className={cn('mt-0.5 inline-flex items-center gap-1 text-[11px]', mutedText)}><Lock size={11} aria-hidden="true" /> Locked</span>}
        </span>
      </span>
    </button>
  );
}

/** One answer: the question once, the answer, two indicators, feedback, suggested wording, then optional depth. */
export function AnswerDetail({
  exchange, mode, status, numbering, parent, parentNumbering, retries, priority, failureCode, checks, retry, onUpgrade, onOpenAnswer, headingRef, headingLevel = 'h3', bare = false,
}: {
  exchange: Exchange;
  mode: ReportMode;
  status: ReportStatus;
  numbering?: { index: number; count: number };
  parent?: Exchange;
  parentNumbering?: { index: number; count: number };
  retries: Exchange[];
  priority: boolean;
  failureCode?: string;
  checks: Row[];
  retry?: RetryControl;
  onUpgrade: () => void;
  onOpenAnswer?: (id: string) => void;
  headingRef?: React.Ref<HTMLHeadingElement>;
  headingLevel?: 'h2' | 'h3';
  /** Without the card frame, for use inside another card. */
  bare?: boolean;
}) {
  const presentation = isPresentation(exchange);
  const locked = isLocked(exchange);
  const details = detailsOf(exchange);
  const evaluated = evaluationStatus(exchange) === 'evaluated';
  const title = exchangeTitle(exchange, mode, numbering);
  const tag = kindTag(exchange);
  const question = safeText(exchange.questionText).trim();
  const heading = presentation || !question ? title : question;
  const headingId = `answer-${exchangeId(exchange).replace(/[^a-zA-Z0-9_-]/gu, '-')}-title`;
  const Heading = headingLevel;
  const strengths = listOfText(details.strengths);
  const gaps = listOfText(details.gaps);
  const stronger = safeText(details.strongerAnswer).trim();
  const improvementType = IMPROVEMENT_TYPE_LABELS[safeText(details.improvementType)];

  return (
    <article aria-labelledby={headingId} className={bare ? '' : 'card p-5 sm:p-6'}>
      <div className="flex flex-wrap items-center gap-2">
        {!presentation && <span className={cn('text-sm font-semibold', bodyText)}>{title}</span>}
        {tag && <Chip>{tag}</Chip>}
        {priority && <Chip className="bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">Priority</Chip>}
        {exchange.tipShown === true && <Chip>Practice hint shown</Chip>}
      </div>
      <Heading ref={headingRef} id={headingId} tabIndex={-1} className={cn('mt-2 text-xl font-semibold leading-snug outline-none', strongText)}>{heading}</Heading>
      {parent && (
        <p className={cn('mt-2 text-sm', mutedText)}>
          {'Follow-up to '}
          {onOpenAnswer
            ? <button type="button" onClick={() => onOpenAnswer(exchangeId(parent))} className={cn(linkButton, 'inline text-left font-medium')}>{`${exchangeTitle(parent, mode, parentNumbering)}: “${excerpt(safeText(parent.questionText) || safeText(parent.answerText), 90)}”`}</button>
            : `${exchangeTitle(parent, mode, parentNumbering)}: “${excerpt(safeText(parent.questionText) || safeText(parent.answerText), 90)}”`}
        </p>
      )}

      {locked ? (
        <>
          {evaluated && <Indicators exchange={exchange} mode={mode} />}
          <LockedNotice
            className="mt-5"
            title="Detailed feedback for this answer is locked"
            message="Your question and scores stay visible. A paid plan unlocks your answer, the feedback and the suggested wording for every question."
            onUpgrade={onUpgrade}
          />
        </>
      ) : (
        <>
          <AnswerText exchange={exchange} label={presentation ? 'What you said' : retries.length ? 'Your first attempt (score basis)' : 'Your answer'} />
          {evaluated
            ? <Indicators exchange={exchange} mode={mode} />
            : <StatusNote exchange={exchange} status={status} failureCode={failureCode} retry={retry} />}

          {(strengths.length > 0 || gaps.length > 0) && (
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {strengths.length > 0 && (
                <section>
                  <h4 className={cn('font-sans text-sm font-semibold', strongText)}>What you did well</h4>
                  <BulletList items={strengths} className="mt-2" />
                </section>
              )}
              {gaps.length > 0 && (
                <section>
                  <h4 className={cn('font-sans text-sm font-semibold', strongText)}>What needs improvement</h4>
                  <BulletList items={gaps} className="mt-2" />
                  {improvementType && <p className={cn('mt-2 text-xs', mutedText)}>Focus: {improvementType}</p>}
                </section>
              )}
            </div>
          )}

          {stronger && (
            <section className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className={cn('font-sans text-sm font-semibold', strongText)}>Stronger suggested answer</h4>
                <CopyButton text={stronger} label="Copy answer" />
              </div>
              <p className={cn('mt-1 text-xs', mutedText)}>Suggested wording, built only from what you said. Replace anything in [brackets] with your real figures.</p>
              <p className={cn('mt-2.5 whitespace-pre-wrap text-sm leading-relaxed', strongText)}><PlaceholderText text={stronger} /></p>
            </section>
          )}

          <MoreDetail exchange={exchange} mode={mode} checks={checks} />
        </>
      )}

      {retries.map((retryExchange) => <CoachRetry key={exchangeId(retryExchange)} firstAttempt={exchange} retry={retryExchange} onUpgrade={onUpgrade} />)}
    </article>
  );
}

function AnswerText({ exchange, label }: { exchange: Exchange; label: string }) {
  const [expanded, setExpanded] = useState(false);
  const answer = safeText(exchange.answerText).trim();
  const flags = asObject(exchange.flags);
  const structural = safeText(exchange.structuralStatus);
  const long = answer.length > 480;
  const caveats = [
    flags.questionAudioUnavailable ? 'The question was shown as text because its audio wasn’t available.' : '',
    flags.sttLowConfidence || structural === 'stt_unclear' ? 'Parts of this answer weren’t clear to speech recognition, so the text may contain errors.' : '',
    flags.uncertainCommit ? 'You may still have been speaking when the panel replied.' : '',
    flags.typedAnswer ? 'Part of this answer was typed.' : '',
    flags.truncated ? 'This answer was long, so only the first part was saved.' : '',
    asArray(exchange.interruptions).some((item) => asObject(item).by === 'ai') && structural !== 'interrupted_by_ai' ? 'The panel interrupted this answer.' : '',
    STRUCTURAL_NOTES[structural] && structural !== 'stt_unclear' ? STRUCTURAL_NOTES[structural] : '',
  ].filter(Boolean);
  return (
    <section className="mt-4">
      <h4 className={cn('font-sans text-xs font-semibold uppercase tracking-wide', mutedText)}>{label}</h4>
      {answer
        ? <p className={cn('mt-1.5 whitespace-pre-wrap text-sm leading-relaxed', bodyText)}>{expanded || !long ? answer : excerpt(answer, 420)}</p>
        : <p className={cn('mt-1.5 text-sm', mutedText)}>No answer was captured.</p>}
      {long && (
        <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} className={cn(linkButton, 'mt-1 text-xs')}>
          {expanded ? 'Show less' : 'Show full answer'}
        </button>
      )}
      {caveats.length > 0 && <ul className={cn('mt-2 space-y-1 text-xs', mutedText)}>{caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>}
    </section>
  );
}

function Indicators({ exchange, mode }: { exchange: Exchange; mode: ReportMode }) {
  const details = detailsOf(exchange);
  const ap = asObject(details.answerPerformance);
  const be = asObject(details.businessEvidence);
  const apScore = answerScore(exchange);
  const beScore = businessScore(exchange);
  const beState = businessState(exchange);
  const answerStatus = safeText(resultOf(exchange).answerStatus);
  const limited = details.assessmentConfidence === 'low';
  const judged = (dims: unknown) => {
    const names = uniqueText(asArray(dims).map(dimensionName).filter(Boolean));
    return names.length ? `Judged on ${names.join(', ')}.` : '';
  };
  const apNote = apScore !== null
    ? judged(ap.dims)
    : answerStatus === 'not_answered'
      ? 'There was no answer to score.'
      : safeText(ap.reason) || 'Not enough evidence in this answer to score it.';
  const beNote = beScore !== null ? judged(be.dims) : safeText(be.reason) || 'Not enough business detail in this answer to assess.';
  const noun = isPresentation(exchange) ? 'section' : mode === 'coach' ? 'prompt' : 'question';
  return (
    <div className="mt-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <Indicator title="Answer Performance" score={apScore} band={safeText(ap.label)} note={apNote} limited={limited} />
        {beState !== 'not_applicable' && <Indicator title="Business Evidence" score={beScore} band={safeText(be.label)} note={beNote} limited={limited && beScore !== null} />}
      </div>
      {beState === 'not_applicable' && <p className={cn('mt-2 text-xs', mutedText)}>Business evidence doesn’t apply to this {noun}.</p>}
    </div>
  );
}

function Indicator({ title, score, band, note, limited }: { title: string; score: number | null; band: string; note: string; limited: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200/80 p-4 dark:border-zinc-800">
      <div className="flex items-center justify-between gap-2">
        <p className={cn('text-xs font-semibold uppercase tracking-wide', mutedText)}>{title}</p>
        {limited && <Chip>Limited evidence</Chip>}
      </div>
      {score !== null ? (
        <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
          <span className={cn('text-2xl font-semibold tabular-nums', strongText)}>{score}</span>
          <span className={cn('text-sm', mutedText)}>/ 100</span>
          {band && <span className={cn('ml-1 text-sm font-semibold', bodyText)}>{band}</span>}
        </p>
      ) : (
        <p className={cn('mt-1.5 text-base font-semibold', strongText)}>Not scored</p>
      )}
      {note && <p className={cn('mt-1 text-xs leading-relaxed', mutedText)}>{note}</p>}
    </div>
  );
}

function StatusNote({ exchange, status, failureCode, retry }: { exchange: Exchange; status: ReportStatus; failureCode?: string; retry?: RetryControl }) {
  const result = evaluationStatus(exchange);
  if (result === 'failed' || failureCode) {
    return (
      <div className="mt-5 rounded-xl border border-slate-200/80 p-4 dark:border-zinc-800">
        <p className={cn('text-sm', bodyText)}>This answer couldn’t be reviewed because of a processing problem on our side. It isn’t counted against you.</p>
        {retry?.allowed && (
          <button type="button" onClick={retry.onRetry} disabled={retry.busy} className="btn-secondary mt-3 px-4 py-2 disabled:cursor-not-allowed disabled:opacity-60">
            {retry.busy ? 'Starting…' : 'Retry analysis'}
          </button>
        )}
        {retry?.failedToStart && <p className="mt-2 text-sm text-amber-800 dark:text-amber-200" role="alert">We couldn’t start the retry. Please try again later.</p>}
      </div>
    );
  }
  const text = result === 'not_assessed'
    ? STRUCTURAL_NOTES[safeText(exchange.structuralStatus)] ?? 'This turn couldn’t be assessed, so it isn’t scored.'
    : status === 'pending' || status === 'processing'
      ? 'This answer is still being reviewed.'
      : 'This answer wasn’t reviewed.';
  return <p className={cn('mt-5 rounded-xl border border-slate-200/80 p-4 text-sm dark:border-zinc-800', bodyText)}>{text}</p>;
}

function MoreDetail({ exchange, mode, checks }: { exchange: Exchange; mode: ReportMode; checks: Row[] }) {
  const details = detailsOf(exchange);
  const why = safeText(details.whyItMatters).trim();
  const evidence = asArray(details.evidence).map(asObject).map(evidenceView).filter((item) => item.quote);
  const checkRefs = new Set(listOfText(details.checkRefs));
  const relatedChecks = checks.filter((check) => checkRefs.has(safeText(check.checkId)) && check.outcome === 'inconsistent');
  const bring = uniqueText([...listOfText(details.requiredInputs), ...listOfText(details.missingEvidence)]);
  const followUps = listOfText(details.followUps);
  if (!why && !evidence.length && !relatedChecks.length && !bring.length && !followUps.length) return null;
  const whyTitle = mode === 'panel' && !isPresentation(exchange) ? 'Why the investor cares' : 'Why it matters';
  return (
    <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-zinc-800">
      {why && <Disclosure summary={whyTitle}><p className={cn('text-sm leading-relaxed', bodyText)}>{why}</p></Disclosure>}
      {relatedChecks.length > 0 && (
        <Disclosure summary="Numbers to check" defaultOpen>
          <ul className="space-y-3">
            {relatedChecks.map((check, index) => (
              <li key={`${safeText(check.checkId)}-${index}`} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                <p className={cn('text-sm font-semibold', strongText)}>{CHECK_LABELS[safeText(check.checkId)] ?? 'Number check'}</p>
                {CHECK_REASON_LABELS[safeText(check.reason)] && <p className={cn('mt-0.5 text-sm', bodyText)}>{CHECK_REASON_LABELS[safeText(check.reason)]}</p>}
                {checkComparison(check.measurements).length > 0 && (
                  <dl className="mt-2 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
                    {checkComparison(check.measurements).map((row) => (
                      <div key={row.label} className="flex gap-2"><dt className={mutedText}>{row.label}:</dt><dd className={cn('font-semibold tabular-nums', strongText)}>{row.value}</dd></div>
                    ))}
                  </dl>
                )}
                {asArray(check.evidence).map(asObject).map(evidenceView).filter((item) => item.quote).map((item, quoteIndex) => (
                  <p key={quoteIndex} className={cn('mt-1 text-xs', mutedText)}>{item.label}: “{item.quote}”</p>
                ))}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      {evidence.length > 0 && (
        <Disclosure summary="Evidence from your session">
          <ul className="space-y-2">
            {evidence.map((item, index) => <li key={index} className={cn('text-sm', bodyText)}><span className={cn('text-xs font-semibold', mutedText)}>{item.label}:</span> “{item.quote}”</li>)}
          </ul>
        </Disclosure>
      )}
      {bring.length > 0 && <Disclosure summary="What to bring next time"><BulletList items={bring} /></Disclosure>}
      {followUps.length > 0 && (
        <Disclosure summary="Likely follow-up questions">
          <BulletList items={followUps} />
          <div className="mt-3"><CopyButton text={followUps.join('\n')} label="Copy questions" /></div>
        </Disclosure>
      )}
    </div>
  );
}

function CoachRetry({ firstAttempt, retry, onUpgrade }: { firstAttempt: Exchange; retry: Exchange; onUpgrade: () => void }) {
  const firstScore = answerScore(firstAttempt);
  const retryScore = answerScore(retry);
  const firstBusiness = businessScore(firstAttempt);
  const retryBusiness = businessScore(retry);
  const improvement = firstScore === null || retryScore === null
    ? null
    : retryBusiness !== null && firstBusiness !== null && retryBusiness > firstBusiness && retryScore >= firstScore
      ? 'More specific'
      : retryScore > firstScore ? 'Clearer' : retryScore < firstScore ? 'Less clear' : 'Same';
  return (
    <article aria-label="Your retry" className="mt-6 border-t border-slate-100 pt-5 dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className={cn('font-sans text-sm font-semibold', strongText)}>Your retry</h4>
        {improvement && <Chip className="bg-sky-50 text-sky-800 dark:bg-sky-900/30 dark:text-sky-200">{improvement}</Chip>}
      </div>
      {isLocked(retry) ? (
        <LockedNotice className="mt-3" title="Retry details are locked" message="Your first attempt remains the score basis. A paid plan includes the retry answer for comparison." onUpgrade={onUpgrade} />
      ) : (
        <div className="mt-2 space-y-2">
          <p className={cn('whitespace-pre-wrap text-sm leading-relaxed', bodyText)}>{safeText(retry.answerText) || 'No retry answer was captured.'}</p>
          <p className={cn('text-sm', bodyText)}>Answer Performance: {retryScore === null ? 'Not scored' : `${retryScore}/100`}</p>
          {firstScore !== null && retryScore !== null && <p className={cn('text-xs', mutedText)}>{`First attempt: ${firstScore}/100 · retry: ${retryScore}/100. Your session score uses the first attempt.`}</p>}
        </div>
      )}
    </article>
  );
}
