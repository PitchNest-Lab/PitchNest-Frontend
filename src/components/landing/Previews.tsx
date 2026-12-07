import { Lightbulb, Mic, Check, CircleAlert, Sparkles, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ArcField, ScoreArc, VoiceArcs } from '../brand/Arcs';
import { InvestorAvatar } from '../brand/Investor';

/**
 * Landing-page pictures of the product, built from the same brand components
 * the app uses (arcs, investor avatars, score gauges). They are illustrations,
 * not data: each is aria-hidden (the copy beside it says the same in words),
 * carries a visible "Example" label, and names no real company or person.
 */

function ExampleTag({ className }: { className?: string }) {
  return (
    <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]', className)}>
      Example
    </span>
  );
}

const PANEL = [
  { name: 'Marcus', role: 'Lead Partner' },
  { name: 'Sarah', role: 'Financial Analyst' },
  { name: 'Chen', role: 'Technical Partner' },
];

/** Hero: the panel mid-session, Marcus asking, plus the two report scores. */
export function HeroRehearsalPreview() {
  return (
    <div className="relative" aria-hidden="true">
      <ArcField rings={7} tone="ink" draw spotlight={false} className="absolute -bottom-px left-1/2 w-[135%] max-w-none -translate-x-1/2" />

      <div className="stage relative overflow-hidden rounded-3xl p-4 shadow-xl ring-1 ring-ink-950/10 dark:ring-white/10 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-ink-300">
            <span className="h-2 w-2 rounded-full bg-clay-400" />
            Live · VC Panel · Seed VC
          </div>
          <div className="flex items-center gap-2">
            <ExampleTag className="border-white/15 text-ink-300" />
            <span className="tabular rounded-md bg-white/8 px-2 py-1 text-xs font-semibold text-ink-100">07:42</span>
          </div>
        </div>

        <div className="mt-7 grid grid-cols-3 gap-2 sm:gap-4">
          {PANEL.map((p, i) => (
            <div key={p.name} className="flex flex-col items-center text-center">
              <VoiceArcs state={i === 0 ? 'speaking' : 'idle'} level={0.85} className="mt-4">
                <InvestorAvatar name={p.name} size="lg" active={i === 0} className="ring-offset-ink-950 dark:ring-offset-ink-950" />
              </VoiceArcs>
              <p className="mt-3 text-sm font-semibold text-white">{p.name}</p>
              <p className="text-[11px] text-ink-400">{p.role}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.05] p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-spot-300">Marcus is asking</p>
          <p className="mt-2 font-display text-lg font-medium leading-snug text-white sm:text-xl">
            “Who pays you, how much, and how often?”
          </p>
        </div>

        <div className="mt-4 flex items-center gap-2.5 sm:pb-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-spot-400 text-ink-950"><Mic size={18} /></span>
          <span className="text-xs text-ink-300">Your turn when Marcus finishes</span>
        </div>
      </div>

      <div className="absolute -bottom-12 -right-3 hidden w-[17.5rem] rounded-2xl border border-ink-200/80 bg-white p-4 shadow-xl dark:border-ink-800 dark:bg-ink-900 sm:block lg:-right-8">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-ink-700 dark:text-ink-200">Your report</p>
          <ExampleTag className="border-ink-200 text-ink-500 dark:text-ink-400 dark:border-ink-700" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <ScoreArc value={72} size="sm" label="Pitch" />
          <ScoreArc value={58} size="sm" label="Readiness" />
        </div>
      </div>
    </div>
  );
}

/** The rehearsal room: a question, the founder's answer, a follow-up and a tip. */
export function ConversationPreview() {
  return (
    <div aria-hidden="true" className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-ink-300">VC Panel · 10 minutes</p>
        <ExampleTag className="border-white/15 text-ink-300" />
      </div>
      <ol className="mt-5 space-y-4">
        <li className="flex gap-3">
          <InvestorAvatar name="Marcus" size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-brand-300">Marcus · Lead Partner</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-100">You said distribution is your edge. What does it cost you to win one customer?</p>
          </div>
        </li>
        <li className="flex flex-row-reverse gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-spot-400 text-xs font-semibold text-ink-950">You</span>
          <div className="min-w-0 flex-1 rounded-2xl rounded-tr-md bg-white/[0.07] p-3.5">
            <p className="text-sm leading-relaxed text-ink-100">Through our agent network it’s about four thousand naira, and customers stay around fourteen months…</p>
          </div>
        </li>
        <li className="flex gap-3">
          <InvestorAvatar name="Sarah" size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-spot-300">Sarah · Financial Analyst <span className="font-normal text-ink-400">follows up</span></p>
            <p className="mt-1 text-sm leading-relaxed text-ink-100">Fourteen months across how many customers?</p>
          </div>
        </li>
      </ol>
      <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-spot-400/25 bg-spot-400/[0.08] p-3.5">
        <Lightbulb size={16} className="mt-0.5 shrink-0 text-spot-300" />
        <p className="text-[13px] leading-relaxed text-ink-200">
          <span className="font-semibold text-spot-200">What this probes:</span> retention evidence. Say the cohort size and how you measured it.
        </p>
      </div>
    </div>
  );
}

/** Question-by-question review: what landed, what was missing, a stronger way. */
export function AnswerReviewPreview() {
  return (
    <div aria-hidden="true" className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-3 dark:border-ink-800">
        <div className="flex items-center gap-1.5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <span
              key={n}
              className={cn(
                'flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-semibold',
                n === 2 ? 'bg-ink-950 text-white dark:bg-ink-50 dark:text-ink-950' : 'text-ink-500 dark:text-ink-400',
              )}
            >
              {n}
            </span>
          ))}
        </div>
        <ExampleTag className="border-ink-200 text-ink-500 dark:text-ink-400 dark:border-ink-700" />
      </div>
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <InvestorAvatar name="Sarah" size="sm" />
          <div>
            <p className="text-xs text-ink-500 dark:text-ink-400">Sarah asked</p>
            <p className="font-display text-base font-medium leading-snug text-ink-950 dark:text-ink-50">How do you make money, and how much per customer?</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-positive-50 p-3.5 dark:bg-positive-500/10">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-positive-700 dark:text-positive-300"><Check size={14} /> What landed</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-700 dark:text-ink-300">You named who pays: the store, monthly.</p>
          </div>
          <div className="rounded-xl bg-clay-50 p-3.5 dark:bg-clay-500/10">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-clay-700 dark:text-clay-300"><CircleAlert size={14} /> What was missing</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-700 dark:text-ink-300">No price, and no sign anyone has paid yet.</p>
          </div>
        </div>
        <div className="rounded-xl border border-spot-200 bg-spot-50 p-4 dark:border-spot-400/20 dark:bg-spot-400/[0.07]">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-spot-800 dark:text-spot-200"><Sparkles size={14} /> A stronger way to answer</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-800 dark:text-ink-200">
            “Stores pay a monthly fee. We’re testing [your price] with three stores; none has paid yet, so our next step is a paid pilot.”
          </p>
        </div>
      </div>
    </div>
  );
}

const PP_DIMS = ['Clarity & structure', 'Relevance & directness', 'Handling challenges'];
const IR_DIMS = ['Problem & customer', 'Validation & traction', 'Business model & unit economics'];

/** The two separate assessments, side by side and clearly different. */
export function ReadinessPreview() {
  return (
    <div aria-hidden="true">
      <div className="mb-3 flex justify-end"><ExampleTag className="border-ink-200 text-ink-500 dark:text-ink-400 dark:border-ink-700" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
      {[
        { title: 'Pitch Performance', score: 72, about: 'How you communicated and handled questions.', dims: PP_DIMS, levels: [4, 4, 3] },
        { title: 'Investment Readiness', score: 58, about: 'What the session shows about the business.', dims: IR_DIMS, levels: [4, 2, 3] },
      ].map((card) => (
        <div key={card.title} className="card p-5">
          <p className="font-display text-base font-semibold text-ink-950 dark:text-ink-50">{card.title}</p>
          <p className="mt-1 text-[13px] text-ink-600 dark:text-ink-400 sm:min-h-10">{card.about}</p>
          <div className="mt-4 flex justify-center">
            <ScoreArc value={card.score} size="md" />
          </div>
          <ul className="mt-4 space-y-2 border-t border-ink-100 pt-4 dark:border-ink-800">
            {card.dims.map((dim, i) => (
              <li key={dim} className="flex items-center justify-between gap-3 text-[13px]">
                <span className="text-ink-700 dark:text-ink-300">{dim}</span>
                <span className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <span key={n} className={cn('h-1.5 w-3 rounded-full', n <= card.levels[i] ? 'bg-ink-800 dark:bg-ink-200' : 'bg-ink-200 dark:bg-ink-700')} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-1 text-xs font-semibold text-brand-700 dark:text-brand-300">View breakdown <ChevronRight size={13} /></p>
        </div>
      ))}
      </div>
    </div>
  );
}
