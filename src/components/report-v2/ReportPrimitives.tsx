import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import { OUTCOME_LABELS, OUTCOME_STYLES, STATUS_LABELS, humanize, splitPlaceholders, type ReportStatus } from './reportModel';
import { InvestorAvatar as BrandInvestorAvatar } from '../brand/Investor';

// Small building blocks for the V2 report. They use the app's design tokens
// (.card, .btn-primary/.btn-secondary, ink text, brand and spot accents) so the
// report reads as part of PitchNest rather than a separate design system.

export const mutedText = 'text-ink-500 dark:text-ink-400';
export const bodyText = 'text-ink-700 dark:text-ink-300';
export const strongText = 'text-ink-900 dark:text-ink-100';
export const linkButton = 'inline-flex items-center gap-1 rounded-md text-sm font-semibold text-brand-600 transition-colors hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 dark:text-brand-400 dark:hover:text-brand-300';
export const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';

const STATUS_TONES: Record<ReportStatus, string> = {
  complete: 'bg-positive-50 text-positive-700 dark:bg-positive-900/20 dark:text-positive-400',
  partial: 'bg-spot-50 text-spot-700 dark:bg-spot-900/20 dark:text-spot-400',
  pending: 'bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400',
  processing: 'bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400',
  failed: 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300',
  insufficient_evidence: 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300',
  unknown: 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300',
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
  return <span className={cn('inline-flex shrink-0 items-center rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300', className)}>{children}</span>;
}

/** Native <details>, styled; keyboard and screen-reader behaviour come from the browser. */
export function Disclosure({ summary, children, className, summaryClassName, defaultOpen = false }: { summary: React.ReactNode; children: React.ReactNode; className?: string; summaryClassName?: string; defaultOpen?: boolean }) {
  return (
    <details className={cn('group', className)} open={defaultOpen || undefined}>
      <summary className={cn('inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-semibold text-ink-600 transition-colors hover:text-ink-900 dark:text-ink-300 dark:hover:text-white [&::-webkit-details-marker]:hidden', focusRing, summaryClassName)}>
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
    <div className={cn('rounded-xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-900 dark:bg-brand-950/40', className)}>
      <div className="flex items-start gap-3">
        <Lock className="mt-0.5 shrink-0 text-brand-700 dark:text-brand-300" size={18} aria-hidden="true" />
        <div>
          <h3 className={cn('font-sans text-sm font-semibold', strongText)}>{title}</h3>
          <p className={cn('mt-1 text-sm', bodyText)}>{message}</p>
          <button type="button" onClick={onUpgrade} className={cn('mt-3 rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800', focusRing)}>Explore plans</button>
        </div>
      </div>
    </div>
  );
}

/** A plain horizontal bar for a stored 0–100 score. Rendered only for real scores. */
export function ScoreBar({ value, className }: { value: number; className?: string }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800', className)} aria-hidden="true">
      <div className="h-full rounded-full bg-brand-500 dark:bg-brand-400" style={{ width: `${width}%` }} />
    </div>
  );
}

/** Five-step level indicator for a rated rubric dimension. */
export function LevelDots({ level }: { level: number }) {
  return (
    <span className="inline-flex gap-1" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((step) => (
        <span key={step} className={cn('h-1.5 w-4 rounded-full', step <= level ? 'bg-brand-500 dark:bg-brand-400' : 'bg-ink-200 dark:bg-ink-700')} />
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

/**
 * The investor's avatar in the report. It uses the same identity as the
 * rehearsal room (components/brand/Investor), so Marcus looks like Marcus
 * everywhere. `tone` is kept for call-site compatibility and no longer used.
 */
export function InvestorAvatar({ name }: { name: string; tone?: string }) {
  return <BrandInvestorAvatar name={name} size="sm" className="h-9 w-9 text-sm" />;
}

export function BulletList({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn('space-y-1.5', className)}>
      {items.map((item, index) => (
        <li key={`${item}-${index}`} className={cn('flex gap-2 text-sm leading-relaxed', bodyText)}>
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-400 dark:bg-ink-500" aria-hidden="true" />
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
        ? <mark key={index} className="rounded bg-spot-100 px-1 text-spot-900 dark:bg-spot-900/40 dark:text-spot-100">{part.text}</mark>
        : <React.Fragment key={index}>{part.text}</React.Fragment>)}
    </>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn('inline-block h-6 w-6 shrink-0 animate-spin rounded-full border-2 border-ink-200 border-t-brand-500 motion-reduce:animate-none dark:border-ink-800 dark:border-t-brand-400', className)} aria-hidden="true" />;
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
      <button type="button" onClick={() => void copy(text)} className={cn('inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-700 hover:bg-ink-50 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-200 dark:hover:bg-ink-800', focusRing)}>
        {state === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {state === 'copied' ? 'Copied' : label}
      </button>
      <span className="sr-only" role="status">{state === 'copied' ? 'Copied to clipboard' : state === 'failed' ? 'Could not copy. Select the text to copy it.' : ''}</span>
      {state === 'failed' && <span className={cn('text-xs', mutedText)} aria-hidden="true">Couldn’t copy. Select the text instead.</span>}
    </span>
  );
}
