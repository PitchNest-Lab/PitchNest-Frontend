import React from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  BulletList, Disclosure, InvestorAvatar, LockedNotice, OutcomeChip, bodyText, linkButton, mutedText, strongText,
} from './ReportPrimitives';
import {
  INVESTOR_TONES, LIVE_SIGNAL_LABELS, PANEL_ORDER, QUESTION_KINDS, asArray, asObject, byOrdinal, excerpt, exchangeId,
  isEvaluated, listOfText, safeText, uniqueText, type Exchange, type Row,
} from './reportModel';

const DEFAULT_DISCLAIMER = 'Simulated investors. This is practice feedback, not an investment decision or commitment.';

function formatClock(seconds: unknown): string {
  const total = Math.round(Number(seconds));
  if (!Number.isFinite(total) || total < 0) return '';
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * The simulated panel's final views of record: one collective conclusion,
 * then Marcus, Sarah and Chen, each with what landed, their concerns and what
 * would change their view. Live reactions are kept apart and labelled
 * preliminary. One simulation disclaimer covers the whole tab.
 */
export function InvestorsPanel({ verdict, feedback, fullFeedback, exchanges, onOpenAnswer, onUpgrade }: {
  verdict: Row;
  feedback: Row[];
  fullFeedback: boolean;
  exchanges: Exchange[];
  onOpenAnswer: (id: string) => void;
  onUpgrade: () => void;
}) {
  const status = safeText(verdict.status);
  const investors = asArray(verdict.investors).map(asObject).filter((investor) => safeText(investor.investor));
  const ordered = [...investors].sort((a, b) => rank(a.investor) - rank(b.investor));
  const liveSignals = fullFeedback ? asArray(verdict.liveSignals).map(asObject) : [];
  const disclaimer = safeText(verdict.disclaimer) || DEFAULT_DISCLAIMER;
  const ready = status === 'ready' && ordered.length > 0;

  return (
    <div className="space-y-5">
      <section aria-labelledby="panel-outcome-title" className="card p-5 sm:p-6">
        <h2 id="panel-outcome-title" className={cn('text-lg font-semibold', strongText)}>Simulated panel outcome</h2>
        {ready ? (
          <>
            {fullFeedback && safeText(verdict.panelSummary) && <p className={cn('mt-2 max-w-3xl text-[15px] leading-relaxed', bodyText)}>{safeText(verdict.panelSummary)}</p>}
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2" aria-label="Outcome by investor">
              {ordered.map((investor) => (
                <li key={safeText(investor.investor)} className="flex items-center gap-2 text-sm">
                  <span className={cn('font-semibold', strongText)}>{safeText(investor.investor)}</span>
                  <OutcomeChip outcome={investor.outcome} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className={cn('mt-2 max-w-3xl text-sm leading-relaxed', bodyText)}>
            {status === 'insufficient_information'
              ? 'There wasn’t enough validated evidence in this session for the simulated panel to record final views. Your answer feedback is still available in Q&A Review.'
              : 'Your assessment is ready, but the simulated panel’s final views couldn’t be recorded for this session.'}
          </p>
        )}
      </section>

      {ready && (
        <div className="grid gap-4 lg:grid-cols-3">
          {ordered.map((investor) => {
            const name = safeText(investor.investor);
            const rows = feedback.filter((row) => safeText(row.investor) === name);
            const questions = exchanges
              .filter((exchange) => safeText(exchange.investor) === name && QUESTION_KINDS.has(safeText(exchange.kind)))
              .sort(byOrdinal);
            return (
              <InvestorCard
                key={name}
                name={name}
                investor={investor}
                persuaded={fullFeedback ? uniqueText(rows.flatMap((row) => listOfText(row.strengths))).slice(0, 2) : []}
                concerns={fullFeedback ? uniqueText(rows.flatMap((row) => listOfText(row.gaps))).slice(0, 2) : []}
                full={fullFeedback}
                questions={questions}
                onOpenAnswer={onOpenAnswer}
              />
            );
          })}
        </div>
      )}

      {ready && !fullFeedback && (
        <LockedNotice
          title="Unlock detailed investor feedback"
          message="Each investor’s outcome and headline are shown above. A paid plan includes their reasons, their concerns and what would change their view."
          onUpgrade={onUpgrade}
        />
      )}

      {liveSignals.length > 0 && (
        <Disclosure summary="Live reactions during the session (preliminary)" className="card px-5 py-4">
          <p className={cn('text-xs', mutedText)}>{safeText(verdict.liveSignalsNote) || 'Live reactions are preliminary context only; they are not grades or evidence.'}</p>
          <ul className="mt-3 space-y-1.5">
            {liveSignals.map((signal, index) => (
              <li key={`${safeText(signal.investor)}-${index}`} className={cn('text-sm', bodyText)}>
                <span className={cn('font-semibold', strongText)}>{safeText(signal.investor)}</span>
                {formatClock(signal.atSeconds) && <span className={mutedText}>{` at ${formatClock(signal.atSeconds)}`}</span>}
                {`: ${LIVE_SIGNAL_LABELS[safeText(signal.state)] ?? safeText(signal.state)}`}
                {safeText(signal.concern) && <span className={mutedText}>{` (${safeText(signal.concern)})`}</span>}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}

      <p className={cn('text-xs', mutedText)}>{disclaimer}</p>
    </div>
  );
}

const rank = (name: unknown) => {
  const index = PANEL_ORDER.indexOf(safeText(name));
  return index === -1 ? PANEL_ORDER.length : index;
};

function InvestorCard({ name, investor, persuaded, concerns, full, questions, onOpenAnswer }: {
  name: string;
  investor: Row;
  persuaded: string[];
  concerns: string[];
  full: boolean;
  questions: Exchange[];
  onOpenAnswer: (id: string) => void;
}) {
  const reasons = full ? listOfText(asArray(investor.reasons).map((reason) => asObject(reason).text)) : [];
  const change = full ? listOfText(investor.wouldChangeMyMind) : [];
  const headingId = `investor-${name.replace(/[^a-zA-Z0-9_-]/gu, '-')}-title`;
  return (
    <article aria-labelledby={headingId} className="card flex flex-col p-5">
      <div className="flex items-center gap-3">
        <InvestorAvatar name={name} tone={INVESTOR_TONES[name]} />
        <h3 id={headingId} className={cn('min-w-0 flex-1 text-base font-semibold', strongText)}>{name}</h3>
        <OutcomeChip outcome={investor.outcome} />
      </div>
      {safeText(investor.headline) && <p className={cn('mt-3 text-[15px] font-medium leading-snug', strongText)}>{safeText(investor.headline)}</p>}
      {reasons.length > 0 && <CardSection title="Why">{<BulletList items={reasons} />}</CardSection>}
      {persuaded.length > 0 && <CardSection title="What landed">{<BulletList items={persuaded} />}</CardSection>}
      {concerns.length > 0 && <CardSection title="Main concerns">{<BulletList items={concerns} />}</CardSection>}
      {change.length > 0 && <CardSection title="What would change their view">{<BulletList items={change} />}</CardSection>}
      {questions.length > 0 && (
        <div className="mt-auto space-y-1 pt-4">
          {questions.slice(0, 2).map((question) => (
            <button key={exchangeId(question)} type="button" onClick={() => onOpenAnswer(exchangeId(question))} className={cn(linkButton, 'text-left text-xs')}>
              <span>{`Review: “${excerpt(safeText(question.questionText), 60)}”`}</span> <ArrowRight size={12} aria-hidden="true" className="shrink-0" />
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function CardSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h4 className={cn('font-sans text-xs font-semibold uppercase tracking-wide', mutedText)}>{title}</h4>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

/** Coach mode: Riley's coaching observations in place of investor outcomes. */
export function CoachFeedbackPanel({ feedback, exchanges, practiceReadiness, fullFeedback, onOpenAnswer, onUpgrade }: {
  feedback: Row[];
  exchanges: Exchange[];
  practiceReadiness: Row;
  fullFeedback: boolean;
  onOpenAnswer: (id: string) => void;
  onUpgrade: () => void;
}) {
  const byId = new Map(exchanges.map((exchange) => [exchangeId(exchange), exchange]));
  const rows = fullFeedback ? feedback : [];
  const readiness = safeText(practiceReadiness.label || practiceReadiness.status);
  const evaluatedPrompts = exchanges.filter((exchange) => exchange.kind === 'coach_prompt' && isEvaluated(exchange)).length;
  return (
    <div className="space-y-5">
      <section aria-labelledby="coach-feedback-title" className="card p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <InvestorAvatar name="Riley" tone={INVESTOR_TONES.Riley} />
          <div>
            <h2 id="coach-feedback-title" className={cn('text-lg font-semibold', strongText)}>Riley’s coaching</h2>
            <p className={cn('text-sm', mutedText)}>What Riley noticed in your coaching moments. Practice feedback, not an investment view.</p>
          </div>
        </div>
        {readiness && (
          <p className={cn('mt-4 text-sm', bodyText)}>
            <span className={cn('font-semibold', strongText)}>Practice readiness: </span>{readiness}
            {safeText(practiceReadiness.explanation) && <span className={mutedText}>{` ${safeText(practiceReadiness.explanation)}`}</span>}
          </p>
        )}
      </section>

      {rows.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((row, index) => {
            const exchange = byId.get(safeText(row.exchangeId));
            const prompt = safeText(exchange?.questionText);
            const strengths = listOfText(row.strengths);
            const gaps = listOfText(row.gaps);
            return (
              <article key={`${safeText(row.exchangeId)}-${index}`} className="card flex flex-col p-5">
                <h3 className={cn('text-base font-semibold leading-snug', strongText)}>{prompt ? `“${excerpt(prompt, 110)}”` : 'Coaching moment'}</h3>
                {safeText(row.whyItMatters) && <p className={cn('mt-2 text-sm leading-relaxed', bodyText)}>{safeText(row.whyItMatters)}</p>}
                {strengths.length > 0 && <CardSection title="What worked"><BulletList items={strengths} /></CardSection>}
                {gaps.length > 0 && <CardSection title="To work on"><BulletList items={gaps} /></CardSection>}
                {exchange && (
                  <div className="mt-auto pt-4">
                    <button type="button" onClick={() => onOpenAnswer(exchangeId(exchange))} className={cn(linkButton, 'text-xs')}>
                      Open this coaching moment <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!fullFeedback && evaluatedPrompts > 0 && (
        <LockedNotice
          title="Unlock Riley’s detailed observations"
          message="Your coaching moments and scores are in Q&A Review. A paid plan adds Riley’s observations on what worked and what to work on."
          onUpgrade={onUpgrade}
        />
      )}
      {fullFeedback && rows.length === 0 && (
        <p className={cn('text-sm', mutedText)}>Riley’s notes for each moment are in Q&A Review.</p>
      )}
    </div>
  );
}
