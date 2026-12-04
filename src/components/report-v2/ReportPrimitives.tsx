import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import { OUTCOME_LABELS, OUTCOME_STYLES, STATUS_LABELS, humanize, splitPlaceholders, type ReportStatus } from './reportModel';

// Small building blocks for the V2 report. They use the app's existing tokens
// (.card, .btn-primary/.btn-secondary, slate/zinc text, sky accents) so the
// report reads as part of PitchNest rather than a separate design system.

export const mutedText = 'text-slate-500 dark:text-zinc-400';
export const bodyText = 'text-slate-700 dark:text-zinc-300';
export const strongText = 'text-slate-900 dark:text-zinc-100';
export const linkButton = 'inline-flex items-center gap-1 rounded-md text-sm font-semibold text-indigo-600 transition-colors hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:text-indigo-400 dark:hover:text-indigo-300';
export const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500';

const STATUS_TONES: Record<ReportStatus, string> = {
  complete: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-400',
  partial: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-400',
  pending: 'bg-sky-50 text-sky-700 dark:bg-sky-900/20 dark:text-sky-400',
  processing: 'bg-sky-50 text-sky-700 dark:bg-sky-900/20 dark:text-sky-400',
  failed: 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300',
  insufficient_evidence: 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300',
  unknown: 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-300',
};

/** The one assessment status shown in the header. Text carries the meaning; colour only supports it. */
export function StatusChip({ status }: { status: ReportStatus }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold', STATUS_TONES[status])}>
      <span className="sr-only">Assessment status: </span>{STATUS_LABELS[status]}
    </span>
  );
}

export function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300', className)}>{children}</span>;
}

/** Native <details>, styled; keyboard and screen-reader behaviour come from the browser. */
export function Disclosure({ summary, children, className, summaryClassName, defaultOpen = false }: { summary: React.ReactNode; children: React.ReactNode; className?: string; summaryClassName?: string; defaultOpen?: boolean }) {
  return (
    <details className={cn('group', className)} open={defaultOpen || undefined}>
      <summary className={cn('inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-semibold text-slate-600 transition-colors hover:text-slate-900 dark:text-zinc-300 dark:hover:text-white [&::-webkit-details-marker]:hidden', focusRing, summaryClassName)}>
        {summary}
        <ChevronDown size={15} aria-hidden="true" className="transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/** Existing report lock card: a short reason and the existing upgrade affordance. */
export function LockedNotice({ title, message, onUpgrade, className }: { title: string; message: string; onUpgrade: () => void; className?: string }) {
  return (
    <div className={cn('rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900 dark:bg-sky-950/40', className)}>
      <div className="flex items-start gap-3">
        <Lock className="mt-0.5 shrink-0 text-sky-700 dark:text-sky-300" size={18} aria-hidden="true" />
        <div>
          <h3 className={cn('font-sans text-sm font-semibold', strongText)}>{title}</h3>
          <p className={cn('mt-1 text-sm', bodyText)}>{message}</p>
          <button type="button" onClick={onUpgrade} className={cn('mt-3 rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800', focusRing)}>Explore plans</button>
        </div>
      </div>
    </div>
  );
}

/** A plain horizontal bar for a stored 0–100 score. Rendered only for real scores. */
export function ScoreBar({ value, className }: { value: number; className?: string }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800', className)} aria-hidden="true">
      <div className="h-full rounded-full bg-sky-500 dark:bg-sky-400" style={{ width: `${width}%` }} />
    </div>
  );
}

/** Five-step level indicator for a rated rubric dimension. */
export function LevelDots({ level }: { level: number }) {
  return (
    <span className="inline-flex gap-1" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((step) => (
        <span key={step} className={cn('h-1.5 w-4 rounded-full', step <= level ? 'bg-sky-500 dark:bg-sky-400' : 'bg-slate-200 dark:bg-zinc-700')} />
      ))}
    </span>
  );
}

export function OutcomeChip({ outcome }: { outcome: unknown }) {
  const value = typeof outcome === 'string' ? outcome : '';
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset', OUTCOME_STYLES[value] ?? OUTCOME_STYLES.not_aligned)}>
      {OUTCOME_LABELS[value] ?? (humanize(value) || 'Unavailable')}
    </span>
  );
}

export function InvestorAvatar({ name, tone }: { name: string; tone?: string }) {
  return (
    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white', tone ?? 'bg-slate-500')} aria-hidden="true">
      {name.charAt(0).toUpperCase() || '?'}
    </span>
  );
}

export function BulletList({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn('space-y-1.5', className)}>
      {items.map((item, index) => (
        <li key={`${item}-${index}`} className={cn('flex gap-2 text-sm leading-relaxed', bodyText)}>
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400 dark:bg-zinc-500" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Suggested wording with [placeholders] marked as inputs the founder must supply. Plain React text only. */
export function PlaceholderText({ text }: { text: string }) {
  return (
    <>
      {splitPlaceholders(text).map((part, index) => part.placeholder
        ? <mark key={index} className="rounded bg-amber-100 px-1 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">{part.text}</mark>
        : <React.Fragment key={index}>{part.text}</React.Fragment>)}
    </>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn('inline-block h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-slate-200 border-t-sky-500 motion-reduce:animate-none dark:border-zinc-800 dark:border-t-sky-400', className)} aria-hidden="true" />;
}

/** Clipboard copy with a short-lived confirmation. */
export function useCopy(): [state: 'idle' | 'copied' | 'failed', copy: (text: string) => Promise<void>] {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2500);
  }, []);
  return [state, copy];
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, copy] = useCopy();
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={() => void copy(text)} className={cn('inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800', focusRing)}>
        {state === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {state === 'copied' ? 'Copied' : label}
      </button>
      <span className="sr-only" role="status">{state === 'copied' ? 'Copied to clipboard' : state === 'failed' ? 'Could not copy. Select the text to copy it.' : ''}</span>
      {state === 'failed' && <span className={cn('text-xs', mutedText)} aria-hidden="true">Couldn’t copy. Select the text instead.</span>}
    </span>
  );
}
