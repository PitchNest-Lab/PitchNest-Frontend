import React, { useState } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { CopyButton, Disclosure, LockedNotice, bodyText, linkButton, mutedText, strongText } from './ReportPrimitives';
import {
  PRIORITY_LABELS, asArray, exchangeId, exchangeLinkLabel, humanize, presentationNumbers, safeText,
  type Exchange, type ReportMode, type Row,
} from './reportModel';

const VISIBLE_ITEMS = 5;
/** Practising how to say it, as opposed to building the business evidence itself. */
const PRACTICE_CATEGORIES = new Set(['communication', 'targeted_practice']);

/**
 * A short, prioritised list of supported actions (what, why, how and what
 * shows it is done), each linked to the answer it came from when known, then
 * the existing re-pitch workflow. Communication practice and business
 * validation are grouped apart when both are present. No projected scores or
 * charts.
 */
export default function ActionPlanPanel({
  plan, fullPlan, lockedCount, exchanges, mode, followUps, research, onOpenAnswer, onUpgrade, onPitchAgain, unavailable,
}: {
  /** Shown in place of the plan when the plan didn't finish (partial run). */
  unavailable?: React.ReactNode;
  plan: Row[];
  fullPlan: boolean;
  lockedCount: number;
  exchanges: Exchange[];
  mode: ReportMode;
  followUps: string[];
  research: string;
  onOpenAnswer: (id: string) => void;
  onUpgrade: () => void;
  onPitchAgain: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const allowed = fullPlan ? plan : plan.slice(0, 3);
  const items = showAll ? allowed : allowed.slice(0, VISIBLE_ITEMS);
  const byId = new Map(exchanges.map((exchange) => [exchangeId(exchange), exchange]));
  const numbering = presentationNumbers(exchanges);
  const practice = items.filter((item) => PRACTICE_CATEGORIES.has(safeText(item.category)));
  const evidence = items.filter((item) => !PRACTICE_CATEGORIES.has(safeText(item.category)));
  const groups = practice.length > 0 && evidence.length > 0
    ? [{ key: 'evidence', title: 'Strengthen the business evidence', items: evidence }, { key: 'practice', title: 'Practise how you answer', items: practice }]
    : [{ key: 'all', title: '', items }];
  const displayOrder = groups.flatMap((group) => group.items);

  const renderItem = (item: Row, index: number) => {
    const related = asArray(item.relatedExchangeIds).map(String).filter((id) => byId.has(id));
    const meta = [humanize(item.category), PRIORITY_LABELS[Number(item.priority)] ?? ''].filter(Boolean).join(' · ');
    return (
      <li key={`${safeText(item.what)}-${index}`} className="flex gap-4 py-5 first:pt-0 last:pb-0">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-200" aria-hidden="true">{index + 1}</span>
        <div className="min-w-0 flex-1">
          {meta && <p className={cn('text-xs font-semibold uppercase tracking-wide', mutedText)}>{meta}</p>}
          <h3 className={cn('mt-1 font-sans text-base font-semibold leading-snug', strongText)}>{safeText(item.what)}</h3>
          <dl className="mt-2 space-y-1.5 text-sm leading-relaxed">
            {safeText(item.why) && <PlanLine label="Why it matters" value={safeText(item.why)} />}
            {safeText(item.how) && <PlanLine label="First step" value={safeText(item.how)} />}
            {safeText(item.progressSignal) && <PlanLine label="Done when" value={safeText(item.progressSignal)} />}
          </dl>
          {related.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={cn('text-xs', mutedText)}>From:</span>
              {related.map((id) => {
                const exchange = byId.get(id) as Exchange;
                return (
                  <button key={id} type="button" onClick={() => onOpenAnswer(id)} className={cn(linkButton, 'text-xs')}>
                    {exchangeLinkLabel(exchange, mode, numbering.get(id))} <ArrowRight size={12} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      {unavailable ?? (
        <section aria-labelledby="action-plan-title" className="card p-5 sm:p-6">
          <h2 id="action-plan-title" className={cn('text-lg font-semibold', strongText)}>Your action plan</h2>
          {items.length > 0 ? (
            <>
              <p className={cn('mt-1 text-sm', mutedText)}>Most important first. Each action says what to do and what shows it’s done.</p>
              {groups.map((group) => (
                <div key={group.key} className="mt-5">
                  {group.title && <h3 className={cn('mb-3 font-sans text-xs font-semibold uppercase tracking-wide', mutedText)}>{group.title}</h3>}
                  <ol className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {group.items.map((item) => renderItem(item, displayOrder.indexOf(item)))}
                  </ol>
                </div>
              ))}
              {allowed.length > VISIBLE_ITEMS && (
                <button type="button" onClick={() => setShowAll((value) => !value)} className={cn(linkButton, 'mt-4')} aria-expanded={showAll}>
                  {showAll ? 'Show fewer actions' : `Show all ${allowed.length} actions`}
                </button>
              )}
            </>
          ) : (
            <p className={cn('mt-2 text-sm', bodyText)}>No action plan was recorded for this session. Your answer feedback in Q&A Review shows what to work on.</p>
          )}
        </section>
      )}

      {lockedCount > 0 && !fullPlan && !unavailable && (
        <LockedNotice
          title="Unlock your full action plan"
          message={`The first three actions are shown. ${lockedCount} more ${lockedCount === 1 ? 'action is' : 'actions are'} available with a paid plan.`}
          onUpgrade={onUpgrade}
        />
      )}

      <section aria-labelledby="practice-again-title" className="card p-5 sm:p-6">
        <h2 id="practice-again-title" className={cn('text-lg font-semibold', strongText)}>Practise again</h2>
        <p className={cn('mt-1 text-sm', bodyText)}>Pitch again with the same setup when you’ve worked on these. Your new session gets its own report.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={onPitchAgain} className="btn-primary px-5 py-2.5"><RotateCcw size={16} aria-hidden="true" /> Pitch again with the same setup</button>
          {followUps.length > 0 && <CopyButton text={followUps.join('\n')} label="Copy likely questions" />}
        </div>
      </section>

      {research && (
        <Disclosure summary="AI research summary · check sources before relying on it" className="card px-5 py-4">
          <p className={cn('text-sm leading-relaxed', bodyText)}>{research}</p>
        </Disclosure>
      )}
    </div>
  );
}

function PlanLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className={cn('inline font-semibold', strongText)}>{label}: </dt>
      <dd className={cn('inline', bodyText)}>{value}</dd>
    </div>
  );
}
