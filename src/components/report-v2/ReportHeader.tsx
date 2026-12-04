import React from 'react';
import { cn } from '../../lib/utils';
import { Disclosure, StatusChip, mutedText, strongText } from './ReportPrimitives';
import type { ReportStatus } from './reportModel';

/**
 * Compact report header: "Session report / <business>", one status, one line
 * of session facts, and the existing report actions. Facts that would crowd
 * the line live in "Session details". The app shell's own header is untouched.
 */
export default function ReportHeader({ businessName, status, offline, meta, details, actions }: {
  businessName: string;
  status: ReportStatus | null;
  offline: boolean;
  meta: string[];
  details: Array<[string, string]>;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          {/* On phones the label sits on its own line above the name, so no dangling separator. */}
          <span className={cn('basis-full text-sm font-medium sm:basis-auto', mutedText)}>Session report</span>
          <span aria-hidden="true" className="hidden text-sm text-slate-300 sm:inline dark:text-zinc-600">/</span>
          <h1 className={cn('text-2xl font-semibold leading-tight sm:text-3xl', strongText)}>{businessName}</h1>
          {status && <span className="self-center"><StatusChip status={status} /></span>}
          {offline && (
            <span className="self-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-100" role="status">Offline</span>
          )}
        </div>
        {meta.length > 0 && <p className={cn('mt-2 text-sm', mutedText)}>{meta.join(' · ')}</p>}
        {details.length > 0 && (
          <Disclosure summary="Session details" className="mt-2" summaryClassName="text-xs">
            <dl className="grid max-w-2xl grid-cols-1 gap-x-8 gap-y-2 rounded-xl border border-slate-200/80 bg-white p-4 text-sm sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-900/60">
              {details.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className={cn('text-xs font-medium', mutedText)}>{label}</dt>
                  <dd className={cn('mt-0.5', strongText)}>{value}</dd>
                </div>
              ))}
            </dl>
          </Disclosure>
        )}
        {offline && <p className="mt-2 text-sm text-amber-800 dark:text-amber-200" role="status">Showing the last loaded report. Reconnect to refresh it.</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
