import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  BulletList, Chip, CopyButton, Disclosure, LockedNotice, PlaceholderText, Spinner, bodyText, focusRing, linkButton, mutedText, strongText,
} from './ReportPrimitives';
import {
  CHECK_LABELS, CHECK_REASON_LABELS, IMPROVEMENT_TYPE_LABELS, QUESTION_KINDS, STRUCTURAL_NOTES,
  answerScore, asArray, asObject, businessScore, businessState, byOrdinal, checkComparison, detailsOf, dimensionName,
  evaluationStatus, evidenceView, excerpt, exchangeId, exchangeLinkLabel, exchangeTitle, isLocked, isPresentation, isRetry, isUnanswered,
  kindTag, listOfText, presentationNumbers, priorityExchangeIds, priorityFocusIds, qaListSummary, questionNumbers, resultOf, safeText,
  suggestionView, topicLabel, unscoredStatus, uniqueText,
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
 * Master-detail review, one answer at a time. Wide screens show a compact
 * question list (about 30%) beside the selected answer; narrow screens show
 * the list, then the answer with a Back action. The selection lives in the
 * URL (?q=). Moving between answers never fetches or re-runs anything.
 */
export default function QaReviewPanel({
  mode, status, unavailable = false, onReload, exchanges, plan, selectedId, onSelect, onStep, failures, checks, retry, onUpgrade,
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
  /** Previous / Next: change the selected answer without adding a history entry per step. */
  onStep?: (id: string) => void;
  failures: Row;
  checks: Row[];
  retry: RetryControl;
  onUpgrade: () => void;
}) {
  const [show, setShow] = useState<ShowFilter>('all');
  const [investor, setInvestor] = useState('all');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const focusAfterSelect = useRef<false | 'list' | 'step'>(false);

  const sorted = useMemo(() => [...exchanges].sort(byOrdinal), [exchanges]);
  const byId = useMemo(() => new Map(sorted.map((exchange) => [exchangeId(exchange), exchange])), [sorted]);
  const numbering = useMemo(() => presentationNumbers(sorted), [sorted]);
  const questionNumbering = useMemo(() => questionNumbers(sorted), [sorted]);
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
    const reason = focusAfterSelect.current;
    if (!reason) return;
    focusAfterSelect.current = false;
    if (reason === 'step' || narrowScreen()) {
      headingRef.current?.focus({ preventScroll: true });
      const top = detailRef.current?.getBoundingClientRect().top;
      if (top === undefined || top < 0 || reason === 'list') detailRef.current?.scrollIntoView?.({ block: 'start' });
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
    focusAfterSelect.current = id !== activeId || !resolvedSelected ? 'list' : false;
    onSelect(id);
  };
  // Previous / Next follow the list as it is currently shown (filters and order).
  const sequence = visible.some((exchange) => exchangeId(exchange) === activeId) ? visible : items;
  const position = sequence.findIndex((exchange) => exchangeId(exchange) === activeId);
  const previous = position > 0 ? sequence[position - 1] : undefined;
  const next = position >= 0 && position < sequence.length - 1 ? sequence[position + 1] : undefined;
  const step = (target: Exchange) => {
    focusAfterSelect.current = 'step';
    (onStep ?? onSelect)(exchangeId(target));
  };
  const filtered = visible.length !== items.length;
  const orderNote = effectiveShow === 'weakest' ? 'weakest first' : effectiveShow === 'strongest' ? 'strongest first' : 'in session order';
  const listNote = filtered
    ? `Showing ${visible.length} of ${items.length} · ${orderNote}`
    : `${qaListSummary(items, mode)} · ${orderNote}`;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(15rem,3fr)_minmax(0,7fr)] lg:items-start">
      <div className={cn(resolvedSelected ? 'hidden lg:block' : 'block', 'lg:sticky lg:top-20')}>
        <div className="card flex flex-col p-3 lg:max-h-[calc(100vh-6.5rem)]">
          <div className="flex flex-wrap items-center gap-2 px-1">
            <label className="sr-only" htmlFor="qa-show-filter">Show</label>
            <select id="qa-show-filter" value={effectiveShow} onChange={(event) => setShow(event.target.value as ShowFilter)} className={cn('min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200', focusRing)}>
              {showOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            {investors.length >= 2 && (
              <>
                <label className="sr-only" htmlFor="qa-investor-filter">Investor</label>
                <select id="qa-investor-filter" value={investor} onChange={(event) => setInvestor(event.target.value)} className={cn('min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200', focusRing)}>
                  <option value="all">Everyone</option>
                  {investors.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </>
            )}
          </div>
          <p className={cn('mt-2 px-1 text-xs', mutedText)}>{listNote}</p>
          {visible.length ? (
            <ul className="custom-scrollbar mt-2 min-h-0 space-y-0.5 lg:overflow-y-auto lg:pr-1" aria-label={mode === 'solo' ? 'Presentation sections' : 'Questions and answers'}>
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

      <div ref={detailRef} className={cn(resolvedSelected ? 'block' : 'hidden lg:block', 'min-w-0 scroll-mt-24')} data-qa-detail>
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
            questionNumber={questionNumbering.get(exchangeId(active))}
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
            footer={(previous || next) ? (
              <nav aria-label="Move between answers" className="mt-6 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-zinc-800">
                {previous ? (
                  <button type="button" onClick={() => step(previous)} className="btn-secondary min-w-0 px-3 py-2 text-sm">
                    <ArrowLeft size={15} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">Previous<span className="hidden sm:inline">{`: ${exchangeLinkLabel(previous, mode, numbering.get(exchangeId(previous)))}`}</span></span>
                  </button>
                ) : <span />}
                {next ? (
                  <button type="button" onClick={() => step(next)} className="btn-secondary min-w-0 px-3 py-2 text-sm">
                    <span className="truncate">Next<span className="hidden sm:inline">{`: ${exchangeLinkLabel(next, mode, numbering.get(exchangeId(next)))}`}</span></span>
                    <ArrowRight size={15} aria-hidden="true" className="shrink-0" />
                  </button>
                ) : <span />}
              </nav>
            ) : undefined}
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
        'w-full rounded-xl px-3 py-2 text-left transition-colors',
        focusRing,
        selected
          ? 'bg-indigo-50 shadow-[inset_3px_0_0_#F5B82E] dark:bg-indigo-950/40 dark:shadow-[inset_3px_0_0_#FFD268]'
          : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50',
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className={cn('block text-xs font-semibold', selected ? 'text-indigo-700 dark:text-indigo-200' : mutedText)}>{tag ? `${title} · ${tag}` : title}</span>
          {text && <span className={cn('mt-0.5 line-clamp-2 text-[13px] leading-snug', strongText)}>{excerpt(text, 120)}</span>}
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

/**
 * One answer, in the owner-approved order: who asked and which question, the
 * question once, the two scores, what went well beside what to improve, the
 * stronger way to answer, then collapsed depth (the original answer, why the
 * investor cares, evidence and calculations, what to prepare next).
 */
export function AnswerDetail({
  exchange, mode, status, numbering, questionNumber, parent, parentNumbering, retries, priority, failureCode, checks, retry, onUpgrade, onOpenAnswer, headingRef, headingLevel = 'h3', bare = false, footer,
}: {
  exchange: Exchange;
  mode: ReportMode;
  status: ReportStatus;
  numbering?: { index: number; count: number };
  questionNumber?: { index: number; count: number };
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
  footer?: React.ReactNode;
}) {
  const presentation = isPresentation(exchange);
  const locked = isLocked(exchange);
  const details = detailsOf(exchange);
  const evaluated = evaluationStatus(exchange) === 'evaluated';
  const title = exchangeTitle(exchange, mode, numbering);
  const tag = kindTag(exchange);
  const topic = evaluated && !presentation ? topicLabel(exchange) : '';
  const question = safeText(exchange.questionText).trim();
  const heading = presentation ? 'How you introduced the business' : question || title;
  const headingId = `answer-${exchangeId(exchange).replace(/[^a-zA-Z0-9_-]/gu, '-')}-title`;
  const Heading = headingLevel;
  const strengths = listOfText(details.strengths).slice(0, 2);
  const gaps = listOfText(details.gaps).slice(0, 3);
  const improvementType = IMPROVEMENT_TYPE_LABELS[safeText(details.improvementType)];
  const position = presentation
    ? ''
    : questionNumber ? `${mode === 'coach' ? 'Prompt' : 'Question'} ${questionNumber.index} of ${questionNumber.count}` : '';
  const label = [presentation ? title : tag ? `${title} · ${tag}` : title, topic].filter(Boolean).join(' · ');

  return (
    <article aria-labelledby={headingId} className={bare ? '' : 'card p-5 sm:p-6'}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className={cn('min-w-0 text-xs font-semibold uppercase tracking-wide', mutedText)}>{label}</p>
        {position && <p className={cn('shrink-0 text-xs tabular-nums', mutedText)}>{position}</p>}
      </div>
      <Heading ref={headingRef} id={headingId} tabIndex={-1} className={cn('mt-1.5 font-sans text-base font-semibold leading-snug outline-none sm:text-[17px]', strongText)}>{heading}</Heading>
      {(priority || exchange.tipShown === true || parent) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {priority && <Chip className="bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">Priority</Chip>}
          {exchange.tipShown === true && <Chip>Practice hint shown</Chip>}
          {parent && (
            <p className={cn('text-xs', mutedText)}>
              {'Follow-up to '}
              {onOpenAnswer
                ? <button type="button" onClick={() => onOpenAnswer(exchangeId(parent))} className={cn(linkButton, 'inline text-left text-xs font-medium')}>{`${exchangeTitle(parent, mode, parentNumbering)}: “${excerpt(safeText(parent.questionText) || safeText(parent.answerText), 80)}”`}</button>
                : `${exchangeTitle(parent, mode, parentNumbering)}: “${excerpt(safeText(parent.questionText) || safeText(parent.answerText), 80)}”`}
            </p>
          )}
        </div>
      )}

      {locked ? (
        <>
          {evaluated && <Indicators exchange={exchange} mode={mode} />}
          <LockedNotice
            className="mt-5"
            title="Detailed feedback for this answer is locked"
            message="Your question and scores stay visible. A paid plan unlocks your answer, the feedback and a stronger way to answer for every question."
            onUpgrade={onUpgrade}
          />
        </>
      ) : !evaluated ? (
        <>
          <StatusNote exchange={exchange} status={status} failureCode={failureCode} retry={retry} />
          <div className="mt-4"><DetailSections exchange={exchange} mode={mode} checks={checks} retries={retries} /></div>
        </>
      ) : (
        <>
          <Indicators exchange={exchange} mode={mode} />

          {(strengths.length > 0 || gaps.length > 0) && (
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <section>
                <h4 className={cn('font-sans text-sm font-semibold', strongText)}>What you did well</h4>
                {strengths.length > 0
                  ? <BulletList items={strengths} className="mt-2" />
                  : <p className={cn('mt-2 text-sm', mutedText)}>Nothing specific stood out in this answer yet.</p>}
              </section>
              <section>
                <h4 className={cn('font-sans text-sm font-semibold', strongText)}>What needs improvement</h4>
                {gaps.length > 0
                  ? <BulletList items={gaps} className="mt-2" />
                  : <p className={cn('mt-2 text-sm', mutedText)}>No specific gap was found in this answer.</p>}
                {improvementType && gaps.length > 0 && <p className={cn('mt-2 text-xs', mutedText)}>Focus: {improvementType}</p>}
              </section>
            </div>
          )}

          <StrongerAnswer exchange={exchange} status={status} />

          <div className="mt-5"><DetailSections exchange={exchange} mode={mode} checks={checks} retries={retries} /></div>
        </>
      )}

      {retries.map((retryExchange) => <CoachRetry key={exchangeId(retryExchange)} firstAttempt={exchange} retry={retryExchange} onUpgrade={onUpgrade} />)}
      {footer}
    </article>
  );
}

/** The core coaching content: suggested spoken wording, or an honest structure when no safe wording exists. */
function StrongerAnswer({ exchange, status }: { exchange: Exchange; status: ReportStatus }) {
  const view = suggestionView(exchange, status);
  if (view.kind === 'none') return null;
  const frame = 'mt-5 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 shadow-[inset_3px_0_0_#F5B82E] dark:border-indigo-900/50 dark:bg-indigo-950/20 dark:shadow-[inset_3px_0_0_#FFD268] sm:p-5';
  if (view.kind === 'pending') {
    return (
      <section className={frame} aria-busy="true">
        <h4 className={cn('font-sans text-sm font-semibold', strongText)}>A stronger way to answer</h4>
        <p className={cn('mt-2 flex items-center gap-2 text-sm', bodyText)}><Spinner className="h-4 w-4" /> Writing a stronger version of this answer…</p>
      </section>
    );
  }
  if (view.kind === 'not_needed') {
    return (
      <section className={frame}>
        <h4 className={cn('font-sans text-sm font-semibold', strongText)}>A stronger way to answer</h4>
        <p className={cn('mt-2 text-sm leading-relaxed', bodyText)}>Your answer already does this well. Keep the same structure next time.</p>
      </section>
    );
  }
  if (view.kind === 'structure') {
    return (
      <section className={frame}>
        <h4 className={cn('font-sans text-sm font-semibold', strongText)}>A stronger way to answer</h4>
        <p className={cn('mt-1 text-xs leading-relaxed', mutedText)}>
          {view.reason === 'not_eligible'
            ? 'There wasn’t enough in this answer to rewrite, so here is how to build a stronger one.'
            : 'We couldn’t write wording that stays within what you actually said, so here is how to build it yourself.'}
        </p>
        <ol className="mt-3 space-y-2">
          {view.steps.map((item, index) => (
            <li key={item.label} className="flex gap-3 text-sm leading-relaxed">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-100 dark:bg-zinc-900 dark:text-indigo-200 dark:ring-indigo-900" aria-hidden="true">{index + 1}</span>
              <span><span className={cn('font-semibold', strongText)}>{item.label}: </span><span className={bodyText}>{item.text}</span></span>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  return (
    <section className={frame}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className={cn('font-sans text-sm font-semibold', strongText)}>A stronger way to answer</h4>
        <CopyButton text={view.text} label="Copy" />
      </div>
      <p className={cn('mt-2.5 whitespace-pre-wrap text-[15px] leading-relaxed', strongText)}><PlaceholderText text={view.text} /></p>
      {view.derived.length > 0 && <p className={cn('mt-2 text-xs', bodyText)}>{`Calculated from your figures: ${view.derived.join('; ')}`}</p>}
      <p className={cn('mt-2 text-xs', mutedText)}>Built only from what you said in this session. Replace anything in [brackets] with your real details before using it.</p>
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
  const apNote = apScore !== null
    ? 'How directly and clearly you answered.'
    : answerStatus === 'not_answered'
      ? 'There was no answer to score.'
      : safeText(ap.reason) || 'Not enough in this answer to score it.';
  const beNote = beScore !== null ? 'How specific and well-supported the business facts were.' : safeText(be.reason) || 'Not enough business detail in this answer to assess.';
  const noun = isPresentation(exchange) ? 'section' : mode === 'coach' ? 'prompt' : 'question';
  return (
    <div className="mt-4">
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
    <div className="rounded-xl border border-slate-200/80 px-4 py-3 dark:border-zinc-800">
      <div className="flex items-center justify-between gap-3">
        <p className={cn('text-sm font-semibold', strongText)}>{title}</p>
        {score !== null ? (
          <p className="flex shrink-0 items-baseline gap-1">
            <span className={cn('text-2xl font-semibold tabular-nums', strongText)}>{score}</span>
            <span className={cn('text-sm', mutedText)}>/100</span>
          </p>
        ) : (
          <p className={cn('shrink-0 text-sm font-semibold', strongText)}>Not scored</p>
        )}
      </div>
      <p className={cn('mt-1 text-xs leading-relaxed', mutedText)}>
        {band && score !== null && <span className={cn('font-semibold', bodyText)}>{band}. </span>}
        {note}
        {limited && <span className="ml-1.5 inline-block align-middle"><Chip>Limited evidence</Chip></span>}
      </p>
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

const sectionDisclosure = 'border-t border-slate-100 dark:border-zinc-800';
const sectionSummary = 'flex w-full items-center justify-between gap-3 py-3 text-left';

/** Secondary depth, all collapsed by default: the answer as said, why it matters, evidence and calculations, preparation. */
function DetailSections({ exchange, mode, checks, retries }: { exchange: Exchange; mode: ReportMode; checks: Row[]; retries: Exchange[] }) {
  const details = detailsOf(exchange);
  const presentation = isPresentation(exchange);
  const why = safeText(details.whyItMatters).trim();
  const evidence = asArray(details.evidence).map(asObject).map(evidenceView).filter((item) => item.quote);
  const checkRefs = new Set(listOfText(details.checkRefs));
  const relatedChecks = checks.filter((check) => checkRefs.has(safeText(check.checkId)) && check.outcome === 'inconsistent');
  const derived = asArray(asObject(details.suggestion).derived).map((item) => safeText(asObject(item).expression)).filter(Boolean);
  const judged = (dims: unknown) => uniqueText(asArray(dims).map(dimensionName).filter(Boolean));
  const apDims = judged(asObject(details.answerPerformance).dims);
  const beDims = judged(asObject(details.businessEvidence).dims);
  const nextSteps = listOfText(details.nextActions);
  const bring = uniqueText([...listOfText(details.requiredInputs), ...listOfText(details.missingEvidence)]);
  const followUps = listOfText(details.followUps);
  const investor = safeText(exchange.investor);
  const whyTitle = mode === 'panel' && !presentation && investor ? `Why ${investor} cares` : 'Why it matters';
  const answerLabel = presentation ? 'What you said' : retries.length ? 'Your first attempt (score basis)' : 'Your original answer';
  const hasEvidence = evidence.length > 0 || relatedChecks.length > 0 || derived.length > 0 || apDims.length > 0 || beDims.length > 0;
  const hasPrep = nextSteps.length > 0 || bring.length > 0 || followUps.length > 0;

  return (
    <div className="border-b border-slate-100 dark:border-zinc-800">
      <OriginalAnswer exchange={exchange} label={answerLabel} />
      {why && (
        <Disclosure summary={whyTitle} className={sectionDisclosure} summaryClassName={sectionSummary}>
          <p className={cn('pb-4 text-sm leading-relaxed', bodyText)}>{why}</p>
        </Disclosure>
      )}
      {hasEvidence && (
        <Disclosure
          summary={<span>Evidence and calculations{relatedChecks.length > 0 && <span className="ml-2 align-middle"><Chip className="bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">{`${relatedChecks.length} ${relatedChecks.length === 1 ? 'number' : 'numbers'} to check`}</Chip></span>}</span>}
          className={sectionDisclosure}
          summaryClassName={sectionSummary}
        >
          <div className="space-y-4 pb-4">
            {(apDims.length > 0 || beDims.length > 0) && (
              <dl className="space-y-1 text-sm">
                {apDims.length > 0 && <div><dt className={cn('inline font-semibold', strongText)}>Answer Performance judged on: </dt><dd className={cn('inline', bodyText)}>{apDims.join(', ')}</dd></div>}
                {beDims.length > 0 && <div><dt className={cn('inline font-semibold', strongText)}>Business Evidence judged on: </dt><dd className={cn('inline', bodyText)}>{beDims.join(', ')}</dd></div>}
              </dl>
            )}
            {relatedChecks.length > 0 && (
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
            )}
            {derived.length > 0 && <p className={cn('text-sm', bodyText)}><span className={cn('font-semibold', strongText)}>Calculated from your figures: </span>{derived.join('; ')}</p>}
            {evidence.length > 0 && (
              <ul className="space-y-2">
                {evidence.map((item, index) => <li key={index} className={cn('text-sm', bodyText)}><span className={cn('text-xs font-semibold', mutedText)}>{item.label}:</span> “{item.quote}”</li>)}
              </ul>
            )}
          </div>
        </Disclosure>
      )}
      {hasPrep && (
        <Disclosure summary="What to prepare next" className={sectionDisclosure} summaryClassName={sectionSummary}>
          <div className="space-y-4 pb-4">
            {nextSteps.length > 0 && <div><h5 className={cn('font-sans text-xs font-semibold uppercase tracking-wide', mutedText)}>Next steps</h5><BulletList items={nextSteps} className="mt-1.5" /></div>}
            {bring.length > 0 && <div><h5 className={cn('font-sans text-xs font-semibold uppercase tracking-wide', mutedText)}>What to bring next time</h5><BulletList items={bring} className="mt-1.5" /></div>}
            {followUps.length > 0 && (
              <div>
                <h5 className={cn('font-sans text-xs font-semibold uppercase tracking-wide', mutedText)}>Likely follow-up questions</h5>
                <BulletList items={followUps} className="mt-1.5" />
                <div className="mt-3"><CopyButton text={followUps.join('\n')} label="Copy questions" /></div>
              </div>
            )}
          </div>
        </Disclosure>
      )}
    </div>
  );
}

/** The founder's words exactly as captured, collapsed by default; caveats only where flagged. */
function OriginalAnswer({ exchange, label }: { exchange: Exchange; label: string }) {
  const answer = safeText(exchange.answerText).trim();
  const words = answer ? answer.split(/\s+/u).length : 0;
  const flags = asObject(exchange.flags);
  const structural = safeText(exchange.structuralStatus);
  const caveats = [
    flags.questionAudioUnavailable ? 'The question was shown as text because its audio wasn’t available.' : '',
    flags.sttLowConfidence || structural === 'stt_unclear' ? 'Parts of this answer weren’t clear to speech recognition, so the text may contain errors. That isn’t counted against you.' : '',
    flags.uncertainCommit ? 'You may still have been speaking when the panel replied.' : '',
    flags.typedAnswer ? 'Part of this answer was typed.' : '',
    flags.truncated ? 'This answer was long, so only the first part was saved.' : '',
    asArray(exchange.interruptions).some((item) => asObject(item).by === 'ai') && structural !== 'interrupted_by_ai' ? 'The panel interrupted this answer.' : '',
    STRUCTURAL_NOTES[structural] && structural !== 'stt_unclear' ? STRUCTURAL_NOTES[structural] : '',
  ].filter(Boolean);
  return (
    <Disclosure
      summary={<span>{label}{words > 0 && <span className={cn('ml-2 text-xs font-normal', mutedText)}>{`${words} ${words === 1 ? 'word' : 'words'}`}</span>}</span>}
      className={sectionDisclosure}
      summaryClassName={sectionSummary}
    >
      <div className="pb-4">
        {answer
          ? <p className={cn('whitespace-pre-wrap text-sm leading-relaxed', bodyText)}>{answer}</p>
          : <p className={cn('text-sm', mutedText)}>No answer was captured.</p>}
        {caveats.length > 0 && <ul className={cn('mt-2 space-y-1 text-xs', mutedText)}>{caveats.map((caveat) => <li key={caveat}>{caveat}</li>)}</ul>}
      </div>
    </Disclosure>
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
