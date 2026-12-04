import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Disclosure, Spinner, bodyText, linkButton, mutedText, strongText } from './ReportPrimitives';
import { AnswerDetail, ListRow } from './QaReviewPanel';
import {
  STRUCTURAL_SHORT, byOrdinal, evaluationStatus, excerpt, exchangeId, exchangeTitle, isEvaluated, isLocked, isPresentation,
  kindTag, presentationNumbers, processingProgress, safeText, type Exchange, type ReportMode, type ReportStatus, type Row,
} from './reportModel';

export interface RetryState {
  allowed: boolean;
  remaining: number | null;
  busy: boolean;
  error: 'limit' | 'rate' | 'failed' | null;
  onRetry: () => void;
}

function RetryError({ error }: { error: RetryState['error'] }) {
  if (!error) return null;
  return (
    <p className="mt-3 text-sm text-amber-800 dark:text-amber-200" role="alert">
      {error === 'limit'
        ? 'This analysis has already been retried the maximum number of times.'
        : error === 'rate'
          ? 'Too many retry attempts in a short time. Please try again later.'
          : 'We couldn’t start the retry. Check your connection and try again.'}
    </p>
  );
}

/** Pending or processing: the session identity (in the header), real milestones and a way back later. No percentages or countdowns. */
export function ProcessingState({ status, exchanges, mode, elapsedLong, checks, onUpgrade }: {
  status: ReportStatus;
  exchanges: Exchange[];
  mode: ReportMode;
  elapsedLong: boolean;
  checks: Row[];
  onUpgrade: () => void;
}) {
  const progress = processingProgress(exchanges);
  const settled = exchanges.filter((exchange) => ['evaluated', 'failed'].includes(evaluationStatus(exchange))).length;
  const reviewingDone = status === 'processing' && progress.total > 0 && settled >= progress.total;
  const hasPresentation = exchanges.some(isPresentation);
  const reviewing: MilestoneState = status === 'pending' ? 'upcoming' : reviewingDone ? 'done' : 'active';
  const reviewingDetail = status === 'pending'
    ? 'Starting shortly.'
    : progress.total > 0
      ? `${progress.reviewed} of ${progress.total} answers reviewed so far${hasPresentation ? ', counting your opening presentation as one' : ''}.`
      : '';
  return (
    <div className="space-y-5">
      <section aria-labelledby="processing-title" className="card p-6 sm:p-8" aria-live="polite" aria-busy="true">
        <div className="flex items-start gap-4">
          <Spinner className="mt-1" />
          <div className="min-w-0 flex-1">
            <h2 id="processing-title" className={cn('text-xl font-semibold', strongText)}>Analysing your session</h2>
            <p className={cn('mt-1 max-w-2xl text-sm leading-relaxed', bodyText)}>Your session is saved. We’re reviewing your answers and writing your report. This page updates by itself.</p>
            <ol className="mt-5 space-y-3">
              <Milestone state="done" label="Session saved" />
              <Milestone state={reviewing} label="Reviewing your answers" detail={reviewingDetail} />
              <Milestone state={reviewingDone ? 'active' : 'upcoming'} label="Writing your report" />
            </ol>
            <p className={cn('mt-5 text-sm', bodyText)}>
              You can leave this page. Your report will be waiting in <Link to="/archive" className={linkButton}>My Pitches</Link>.
            </p>
            {elapsedLong && <p className="mt-2 text-sm text-amber-800 dark:text-amber-200">Taking longer than usual — we’ll keep working; check back from My Pitches.</p>}
          </div>
        </div>
      </section>
      <ReviewedSoFar exchanges={exchanges} mode={mode} status={status} checks={checks} onUpgrade={onUpgrade} />
    </div>
  );
}

type MilestoneState = 'done' | 'active' | 'upcoming';

function Milestone({ state, label, detail }: { state: MilestoneState; label: string; detail?: string }) {
  return (
    <li className="flex items-start gap-3">
      {state === 'done'
        ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        : state === 'active'
          ? <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-sky-500 motion-reduce:animate-none dark:bg-sky-400" /></span>
          : <Circle size={18} className="mt-0.5 shrink-0 text-slate-300 dark:text-zinc-600" aria-hidden="true" />}
      <div>
        <p className={cn('text-sm', state === 'upcoming' ? mutedText : cn('font-semibold', strongText))}>
          {label}<span className="sr-only">{state === 'done' ? ' (done)' : state === 'active' ? ' (in progress)' : ' (not started)'}</span>
        </p>
        {detail && <p className={cn('text-xs', mutedText)}>{detail}</p>}
      </div>
    </li>
  );
}

/** Answers whose review is already saved can be opened while the rest of the analysis runs. */
function ReviewedSoFar({ exchanges, mode, status, checks, onUpgrade }: { exchanges: Exchange[]; mode: ReportMode; status: ReportStatus; checks: Row[]; onUpgrade: () => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const reviewed = exchanges.filter(isEvaluated).sort(byOrdinal);
  if (!reviewed.length) return null;
  const numbering = presentationNumbers(exchanges);
  return (
    <section aria-labelledby="reviewed-so-far-title" className="card p-4 sm:p-5">
      <h2 id="reviewed-so-far-title" className={cn('px-1 font-sans text-sm font-semibold', strongText)}>Reviewed so far</h2>
      <p className={cn('px-1 text-xs', mutedText)}>Headline scores and the full report appear when the analysis finishes.</p>
      <ul className="mt-3 space-y-1">
        {reviewed.map((exchange) => {
          const id = exchangeId(exchange);
          const open = openId === id;
          return (
            <li key={id}>
              <ListRow exchange={exchange} mode={mode} status={status} numbering={numbering.get(id)} selected={open} priority={false} expanded={open} onClick={() => setOpenId(open ? null : id)} />
              {open && (
                <div className="mt-2 rounded-xl border border-slate-200/80 p-4 dark:border-zinc-800">
                  <AnswerDetail exchange={exchange} mode={mode} status={status} numbering={numbering.get(id)} retries={[]} priority={false} checks={checks} onUpgrade={onUpgrade} bare />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A processing failure before any answer was reviewed: one calm recovery state, never a verdict or a score. */
export function FailedState({ retry, exchanges, mode, onPitchAgain }: { retry: RetryState; exchanges: Exchange[]; mode: ReportMode; onPitchAgain: () => void }) {
  return (
    <div className="space-y-5">
      <section aria-labelledby="failed-title" className="card p-6 sm:p-8">
        <h2 id="failed-title" className={cn('text-xl font-semibold', strongText)}>We couldn’t finish analysing this session</h2>
        <p className={cn('mt-2 max-w-2xl text-sm leading-relaxed', bodyText)}>
          Your session and answers are saved. Something went wrong on our side while preparing your report, so no score has been given. This isn’t a judgement of your pitch.
        </p>
        {retry.allowed ? (
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={retry.onRetry} disabled={retry.busy} className="btn-primary px-6 py-2.5 disabled:cursor-not-allowed disabled:opacity-60">
              <RotateCcw size={16} aria-hidden="true" /> {retry.busy ? 'Starting…' : 'Retry analysis'}
            </button>
            <p className={cn('text-sm', mutedText)}>Uses this saved session. It doesn’t count as a new pitch.</p>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            <p className={cn('text-sm', bodyText)}>
              This analysis has already been retried the maximum number of times. If you still need this report, <Link to="/support" className={linkButton}>contact support</Link>.
            </p>
            <button type="button" onClick={onPitchAgain} className="btn-secondary px-5 py-2.5"><RotateCcw size={16} aria-hidden="true" /> Pitch again</button>
          </div>
        )}
        <RetryError error={retry.error} />
      </section>
      <SavedAnswers exchanges={exchanges} mode={mode} />
    </div>
  );
}

const INSUFFICIENT_REASONS: Record<string, string> = {
  too_short: 'The session was too short for a fair assessment. Aim for at least a minute that covers your problem and your solution, then pitch again.',
  no_assessable_answers: 'We reviewed what was captured, but none of it could be assessed. For example, answers were cut off, interrupted or not clear enough to transcribe.',
};

/** The evaluator processed the evidence and found a genuine limitation. Explains what could not be assessed; the next step is to pitch again. */
export function InsufficientState({ statusReason, exchanges, mode, words, onPitchAgain }: { statusReason: string; exchanges: Exchange[]; mode: ReportMode; words: number | null; onPitchAgain: () => void }) {
  const numbering = presentationNumbers(exchanges);
  const notAssessed = [...exchanges].sort(byOrdinal).filter((exchange) => evaluationStatus(exchange) === 'not_assessed' && STRUCTURAL_SHORT[safeText(exchange.structuralStatus)] && safeText(exchange.structuralStatus) !== 'not_assessed');
  return (
    <div className="space-y-5">
      <section aria-labelledby="insufficient-title" className="card p-6 sm:p-8">
        <h2 id="insufficient-title" className={cn('text-xl font-semibold', strongText)}>Not enough of the pitch was captured to assess</h2>
        <p className={cn('mt-2 max-w-2xl text-sm leading-relaxed', bodyText)}>
          {INSUFFICIENT_REASONS[statusReason] ?? 'We reviewed what was captured, but there wasn’t enough to assess fairly. Pitch again and cover your problem, your solution and who pays.'}
        </p>
        {words !== null && words > 0 && <p className={cn('mt-2 text-sm', mutedText)}>{`About ${words} ${words === 1 ? 'word was' : 'words were'} captured from you in this session.`}</p>}
        {notAssessed.length > 0 && (
          <div className="mt-4">
            <h3 className={cn('font-sans text-sm font-semibold', strongText)}>What couldn’t be assessed</h3>
            <ul className={cn('mt-1.5 space-y-1 text-sm', bodyText)}>
              {notAssessed.map((exchange) => (
                <li key={exchangeId(exchange)}>{`${exchangeTitle(exchange, mode, numbering.get(exchangeId(exchange)))}: ${STRUCTURAL_SHORT[safeText(exchange.structuralStatus)]}`}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-5">
          <button type="button" onClick={onPitchAgain} className="btn-primary px-6 py-2.5"><RotateCcw size={16} aria-hidden="true" /> Pitch again</button>
        </div>
      </section>
      <SavedAnswers exchanges={exchanges} mode={mode} />
    </div>
  );
}

/** The founder's own captured words stay reachable in every recovery state, without statuses or scores. */
export function SavedAnswers({ exchanges, mode }: { exchanges: Exchange[]; mode: ReportMode }) {
  const items = [...exchanges].sort(byOrdinal).filter((exchange) => safeText(exchange.questionText).trim() || safeText(exchange.answerText).trim() || isLocked(exchange));
  if (!items.length) return null;
  const numbering = presentationNumbers(exchanges);
  return (
    <section className="card px-5 py-4">
      <Disclosure summary={`View your saved answers (${items.length})`}>
        <ol className="divide-y divide-slate-100 dark:divide-zinc-800">
          {items.map((exchange) => <SavedAnswer key={exchangeId(exchange)} exchange={exchange} title={exchangeTitle(exchange, mode, numbering.get(exchangeId(exchange)))} />)}
        </ol>
      </Disclosure>
    </section>
  );
}

function SavedAnswer({ exchange, title }: { exchange: Exchange; title: string }) {
  const [expanded, setExpanded] = useState(false);
  const question = safeText(exchange.questionText).trim();
  const answer = safeText(exchange.answerText).trim();
  const tag = kindTag(exchange);
  const long = answer.length > 360;
  return (
    <li className="py-4 first:pt-1 last:pb-1">
      <p className={cn('text-xs font-semibold', mutedText)}>{tag ? `${title} · ${tag}` : title}</p>
      {question && <p className={cn('mt-1 text-sm font-semibold leading-snug', strongText)}>{question}</p>}
      {answer
        ? <p className={cn('mt-1.5 whitespace-pre-wrap text-sm leading-relaxed', bodyText)}>{expanded || !long ? answer : excerpt(answer, 320)}</p>
        : <p className={cn('mt-1.5 text-sm', mutedText)}>{isLocked(exchange) ? 'Your answer text is included with a paid plan.' : 'No answer was captured.'}</p>}
      {long && <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} className={cn(linkButton, 'mt-1 text-xs')}>{expanded ? 'Show less' : 'Show full answer'}</button>}
    </li>
  );
}

/** Partial: one concise notice saying what is available and what did not finish, with retry when the server allows it. */
export function PartialNotice({ sentence, missing, retry }: { sentence: string; missing: string[]; retry: RetryState }) {
  const missingText = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0] ?? '';
  return (
    <section aria-labelledby="partial-title" className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/50 dark:bg-amber-950/20" role="status">
      <h2 id="partial-title" className="font-sans text-base font-semibold text-amber-950 dark:text-amber-100">Part of the analysis didn’t finish</h2>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-amber-950/80 dark:text-amber-100/80">
        {sentence}
        {missingText ? ` ${missingText.charAt(0).toUpperCase()}${missingText.slice(1)} didn’t finish because of a processing problem on our side. It isn’t a judgement of your pitch.` : ''}
      </p>
      {retry.allowed ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={retry.onRetry} disabled={retry.busy} className="btn-primary px-5 py-2 disabled:cursor-not-allowed disabled:opacity-60">
            <RotateCcw size={15} aria-hidden="true" /> {retry.busy ? 'Starting…' : 'Retry analysis'}
          </button>
          <p className="text-xs text-amber-950/70 dark:text-amber-100/70">Keeps the answers already reviewed and doesn’t count as a new pitch.</p>
        </div>
      ) : (
        <p className="mt-2 text-xs text-amber-950/70 dark:text-amber-100/70">This analysis can’t be retried again. The answers reviewed so far stay available.</p>
      )}
      <RetryError error={retry.error} />
    </section>
  );
}

/**
 * One honest state for a report section that didn't finish (a partial run):
 * what is missing and why, Retry when allowed, and the way to what is ready.
 * Never placeholder cards or a negative verdict.
 */
export function SectionUnavailable({ title, message, retry, reviewLabel, onReview }: {
  title: string;
  message: string;
  retry: RetryState;
  reviewLabel?: string;
  onReview?: () => void;
}) {
  return (
    <section aria-labelledby="section-unavailable-title" className="card p-6 sm:p-8">
      <h2 id="section-unavailable-title" className={cn('text-lg font-semibold', strongText)}>{title}</h2>
      <p className={cn('mt-2 max-w-2xl text-sm leading-relaxed', bodyText)}>{message}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {retry.allowed && (
          <button type="button" onClick={retry.onRetry} disabled={retry.busy} className="btn-primary px-5 py-2.5 disabled:cursor-not-allowed disabled:opacity-60">
            <RotateCcw size={16} aria-hidden="true" /> {retry.busy ? 'Starting…' : 'Retry analysis'}
          </button>
        )}
        {onReview && reviewLabel && (
          <button type="button" onClick={onReview} className="btn-secondary px-5 py-2.5">{reviewLabel}</button>
        )}
      </div>
      <p className={cn('mt-3 text-xs', mutedText)}>
        {retry.allowed
          ? 'Retrying keeps the answers already reviewed and doesn’t count as a new pitch.'
          : 'This analysis can’t be retried again. The answers reviewed so far stay available.'}
      </p>
      <RetryError error={retry.error} />
    </section>
  );
}

/** Loading the assessment for a session that is already identified in the header. */
export function LoadingCard() {
  return (
    <div className="card flex items-center gap-4 p-6" role="status" aria-live="polite">
      <Spinner />
      <p className={cn('text-sm', bodyText)}>Loading your report…</p>
    </div>
  );
}

export function LoadErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="card p-6 sm:p-8">
      <h2 className={cn('text-xl font-semibold', strongText)}>We couldn’t load this report</h2>
      <p className={cn('mt-2 text-sm', bodyText)}>Your session is saved, but its assessment couldn’t be reached. Check your connection and try again.</p>
      <button type="button" onClick={onRetry} className="btn-secondary mt-5 px-5 py-2.5">Try again</button>
    </div>
  );
}
