import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, ChevronDown, Target } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  Chip, LevelDots, OutcomeChip, bodyText, focusRing, linkButton, mutedText, strongText,
} from './ReportPrimitives';
import { ScoreArc } from '../brand/Arcs';
import {
  TIER_LABELS, UNRATED_DIMENSION_LABELS, dimensionName, safeText, type Row, type ScoreView,
} from './reportModel';

export interface OutcomeView {
  kind: 'ready' | 'insufficient' | 'unavailable';
  investors: Array<{ name: string; outcome: string }>;
}

export interface Takeaway {
  text: string;
  /** An answer this item is about, when known. */
  exchangeId?: string;
}

/**
 * The default tab, in the owner-approved order: two equal headline cards, one
 * overall assessment, two short takeaways and one primary next step. Detailed
 * Q&A, investor feedback and the full plan live in their own tabs.
 */
export default function OverviewPanel({
  notice, cards, summary, outcome, wentWell, priorities, takeawayNote, deliveryItems,
  primaryLabel, primaryIsMain, onPrimary, onOpenPlan, onOpenInvestors, onOpenAnswer,
}: {
  notice?: React.ReactNode;
  cards: ScoreView[];
  summary: string;
  outcome: OutcomeView | null;
  wentWell: Takeaway[];
  priorities: Takeaway[];
  takeawayNote?: string;
  deliveryItems: Array<[string, string]>;
  primaryLabel: string;
  primaryIsMain: boolean;
  onPrimary: () => void;
  onOpenPlan?: () => void;
  onOpenInvestors?: () => void;
  onOpenAnswer: (exchangeId: string) => void;
}) {
  // One toggle opens both breakdowns, so the two equal cards stay balanced.
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  return (
    <div className="space-y-4">
      {notice}
      {cards.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {cards.map((card) => (
            <ScoreCard
              key={card.key}
              card={card}
              deliveryItems={card.key === 'pp' ? deliveryItems : []}
              breakdownOpen={breakdownOpen}
              onToggleBreakdown={() => setBreakdownOpen((value) => !value)}
            />
          ))}
        </div>
      )}

      {(summary || outcome) && (
        <section aria-labelledby="overall-assessment-title" className="card p-5 sm:p-6">
          <div className="flex flex-col gap-3 md:flex-row md:gap-8">
            <h2 id="overall-assessment-title" className={cn('shrink-0 text-lg font-semibold md:w-52', strongText)}>Overall assessment</h2>
            <div className="min-w-0 flex-1 space-y-3">
              {summary && <p className={cn('max-w-3xl text-[15px] leading-relaxed', bodyText)}>{summary}</p>}
              {outcome && <OutcomeLine outcome={outcome} onOpenInvestors={onOpenInvestors} />}
            </div>
          </div>
        </section>
      )}

      {(wentWell.length > 0 || priorities.length > 0) && (
        <div className="space-y-2">
          <div className="grid gap-4 md:grid-cols-2">
            {wentWell.length > 0 && (
              <TakeawayCard
                id="went-well-title"
                title="What went well"
                icon={<CheckCircle2 size={20} className="text-positive-600 dark:text-positive-400" aria-hidden="true" />}
                items={wentWell}
                onOpenAnswer={onOpenAnswer}
              />
            )}
            {priorities.length > 0 && (
              <TakeawayCard
                id="priority-title"
                title="Priority improvement"
                icon={<Target size={20} className="text-spot-600 dark:text-spot-400" aria-hidden="true" />}
                items={priorities}
                onOpenAnswer={onOpenAnswer}
                footer={onOpenPlan ? <button type="button" onClick={onOpenPlan} className={linkButton}>See your action plan <ArrowRight size={14} aria-hidden="true" /></button> : undefined}
              />
            )}
          </div>
          {takeawayNote && <p className={cn('text-xs', mutedText)}>{takeawayNote}</p>}
        </div>
      )}

      <div className="flex justify-center pt-1">
        <button type="button" onClick={onPrimary} className={primaryIsMain ? 'btn-primary px-8' : 'btn-secondary px-6'}>
          {primaryLabel} <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function ScoreCard({ card, deliveryItems, breakdownOpen, onToggleBreakdown }: { card: ScoreView; deliveryItems: Array<[string, string]>; breakdownOpen: boolean; onToggleBreakdown: () => void }) {
  const shown = card.score !== null && (card.state === 'scored' || card.state === 'provisional');
  const headingId = `score-${card.key}-title`;
  const breakdownId = `score-${card.key}-breakdown`;
  const hasBreakdown = card.dimensions.length > 0 || deliveryItems.length > 0;
  const toggle = hasBreakdown ? (
    <button
      type="button"
      onClick={onToggleBreakdown}
      aria-expanded={breakdownOpen}
      aria-controls={breakdownId}
      className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-md text-xs font-semibold text-ink-600 transition-colors hover:text-ink-900 dark:text-ink-300 dark:hover:text-white', focusRing)}
    >
      {breakdownOpen ? 'Hide breakdown' : 'View breakdown'}
      <ChevronDown size={15} aria-hidden="true" className={cn('transition-transform motion-reduce:transition-none', breakdownOpen && 'rotate-180')} />
    </button>
  ) : null;
  return (
    <section aria-labelledby={headingId} className="card flex flex-col p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className={cn('text-lg font-semibold', strongText)}>{card.title}</h2>
          {/* Two lines reserved side by side so both scores line up. */}
          <p className={cn('mt-1 text-sm md:min-h-10', mutedText)}>{card.description}</p>
        </div>
        {card.state === 'provisional' && <Chip className="bg-spot-50 text-spot-800 dark:bg-spot-900/30 dark:text-spot-200">Provisional</Chip>}
      </div>

      {shown ? (
        <>
          {/* The score row carries the one optional expansion, so the card stays compact. */}
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
            {/* The arc is the brand's score gauge; the sentence below is what
                assistive tech reads, so the arc itself stays decorative. */}
            <ScoreArc value={card.score} size="md" decorative />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline gap-x-1.5">
                {card.band && <span className={cn('text-lg font-semibold', strongText)}>{card.band}</span>}
                <span className={cn('text-sm', mutedText)}>{card.score} / 100</span>
                <span className="sr-only">{`${card.title}: ${card.score} out of 100${card.band ? `, ${card.band}` : ''}${card.state === 'provisional' ? ', provisional' : ''}.`}</span>
              </p>
              {toggle && <div className="mt-2">{toggle}</div>}
            </div>
          </div>
          {card.state === 'provisional' && <p className={cn('mt-3 text-sm', bodyText)}>Based on limited evidence, so treat it as a first indication.</p>}
          {card.explanation && <p className={cn('mt-3 text-sm leading-relaxed', bodyText)}>{card.explanation}</p>}
        </>
      ) : (
        <div className="mt-3">
          <p className={cn('font-sans text-2xl font-semibold', strongText)}>{card.state === 'not_applicable' ? 'Not applicable' : 'Not scored'}</p>
          <p className={cn('mt-1 text-sm leading-relaxed', bodyText)}>{card.unscoredReason}</p>
          {toggle && <div className="pt-3">{toggle}</div>}
        </div>
      )}

      {hasBreakdown && breakdownOpen && <div id={breakdownId} className="mt-4"><Breakdown dimensions={card.dimensions} deliveryItems={deliveryItems} /></div>}
    </section>
  );
}

function Breakdown({ dimensions, deliveryItems }: { dimensions: Row[]; deliveryItems: Array<[string, string]> }) {
  const rated = dimensions.filter((dimension) => dimension.state === 'rated' || dimension.state === 'partially_assessed');
  const unrated = dimensions.filter((dimension) => !rated.includes(dimension));
  const groups = (['not_assessed', 'insufficient_evidence', 'not_applicable'] as const)
    .map((state) => ({ state, names: unrated.filter((dimension) => dimension.state === state).map((dimension) => dimensionName(dimension.id)) }))
    .filter((group) => group.names.length > 0);
  return (
    <div className="space-y-4">
      {rated.length > 0 && (
        <ul className="divide-y divide-ink-100 dark:divide-ink-800">
          {rated.map((dimension) => {
            const level = Number(dimension.level);
            const tier = TIER_LABELS[safeText(dimension.tier)];
            return (
              <li key={safeText(dimension.id)} className="py-2.5 first:pt-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className={cn('text-sm font-medium', strongText)}>{dimensionName(dimension.id)}</p>
                    {tier && <p className={cn('text-xs', mutedText)}>{tier}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                    {safeText(dimension.label) && <p className={cn('text-sm font-semibold leading-none', bodyText)}>{safeText(dimension.label)}</p>}
                    {Number.isFinite(level) && level >= 1 && level <= 5 && <LevelDots level={level} />}
                    {dimension.state === 'partially_assessed' && <p className={cn('text-[11px]', mutedText)}>Limited evidence</p>}
                  </div>
                </div>
                {safeText(dimension.rationale) && <p className={cn('mt-1 text-xs leading-relaxed', bodyText)}>{safeText(dimension.rationale)}</p>}
              </li>
            );
          })}
        </ul>
      )}
      {groups.map((group) => (
        <div key={group.state}>
          <p className={cn('text-xs font-semibold', bodyText)}>{UNRATED_DIMENSION_LABELS[group.state]}{group.state === 'not_assessed' ? ' (not counted against you)' : ''}</p>
          <p className={cn('mt-0.5 text-xs leading-relaxed', mutedText)}>{group.names.join(' · ')}</p>
        </div>
      ))}
      {deliveryItems.length > 0 && (
        <div className="rounded-xl bg-ink-50 p-3 dark:bg-ink-800/50">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {deliveryItems.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 text-xs sm:block">
                <dt className={mutedText}>{label}</dt>
                <dd className={cn('font-semibold', strongText)}>{value}</dd>
              </div>
            ))}
          </dl>
          <p className={cn('mt-2 text-[11px]', mutedText)}>Measured from your speech. Shown for awareness; not part of the score.</p>
        </div>
      )}
    </div>
  );
}

function OutcomeLine({ outcome, onOpenInvestors }: { outcome: OutcomeView; onOpenInvestors?: () => void }) {
  if (outcome.kind !== 'ready') {
    return (
      <p className={cn('text-sm', mutedText)}>
        {outcome.kind === 'insufficient'
          ? 'Simulated panel: there wasn’t enough validated evidence for the panel to record final views.'
          : 'Simulated panel: final panel views couldn’t be recorded for this session.'}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className={cn('text-xs font-semibold uppercase tracking-wide', mutedText)}>Simulated outcome</span>
      <ul className="flex flex-wrap gap-2" aria-label="Simulated outcome by investor">
        {outcome.investors.map((investor) => (
          <li key={investor.name} className="flex items-center gap-1.5 text-sm">
            <span className={cn('font-medium', strongText)}>{investor.name}</span>
            <OutcomeChip outcome={investor.outcome} />
          </li>
        ))}
      </ul>
      {onOpenInvestors && <button type="button" onClick={onOpenInvestors} className={linkButton}>Investor views <ArrowRight size={14} aria-hidden="true" /></button>}
    </div>
  );
}

function TakeawayCard({ id, title, icon, items, footer, onOpenAnswer }: { id: string; title: string; icon: React.ReactNode; items: Takeaway[]; footer?: React.ReactNode; onOpenAnswer: (exchangeId: string) => void }) {
  return (
    <section aria-labelledby={id} className="card flex gap-3 p-5 sm:p-6">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <h2 id={id} className={cn('text-base font-semibold', strongText)}>{title}</h2>
        <ul className="mt-2 space-y-2">
          {items.map((item, index) => (
            <li key={`${item.text}-${index}`} className={cn('text-sm leading-relaxed', bodyText)}>
              {item.text}
              {item.exchangeId && (
                <button type="button" onClick={() => onOpenAnswer(item.exchangeId as string)} className={cn(linkButton, 'ml-2 text-xs')}>
                  Review answer <ArrowRight size={12} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {footer && <div className="mt-3">{footer}</div>}
      </div>
    </section>
  );
}
