import React, { forwardRef, useRef } from 'react';
import { cn } from '../../lib/utils';

export interface ReportTab<T extends string = string> {
  id: T;
  label: string;
}

/**
 * Accessible report tabs (WAI-ARIA tabs pattern): one tab stop, arrow keys,
 * Home and End move between tabs and activate them. The active-tab style is
 * the one the app already uses for profile tabs (yellow accent underline).
 * Selection is owned by the caller (it lives in the URL).
 */
const ReportTabs = forwardRef(function ReportTabs<T extends string>(
  { tabs, active, onSelect, label }: { tabs: ReportTab<T>[]; active: T; onSelect: (id: T, via: 'pointer' | 'keyboard') => void; label: string },
  ref: React.ForwardedRef<HTMLDivElement>,
) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  const move = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    onSelect(tabs[next].id, 'keyboard');
    buttons.current[next]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); move(index + 1); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); move(index - 1); }
    else if (event.key === 'Home') { event.preventDefault(); move(0); }
    else if (event.key === 'End') { event.preventDefault(); move(tabs.length - 1); }
  };

  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      className="custom-scrollbar -mx-1 flex scroll-mt-24 gap-1 overflow-x-auto overscroll-x-contain border-b border-slate-200 px-1 dark:border-zinc-800"
    >
      {tabs.map((tab, index) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={(element) => { buttons.current[index] = element; }}
            type="button"
            role="tab"
            id={`report-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={selected ? `report-panel-${tab.id}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.id, 'pointer')}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'relative shrink-0 whitespace-nowrap rounded-t-lg px-3 py-3 text-sm transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-500 sm:px-4',
              selected
                ? 'font-bold text-slate-950 after:absolute after:inset-x-3 after:-bottom-px after:h-[3px] after:rounded-full after:bg-accent-strong dark:text-white dark:after:bg-accent'
                : 'font-semibold text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200',
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}) as <T extends string>(props: { tabs: ReportTab<T>[]; active: T; onSelect: (id: T, via: 'pointer' | 'keyboard') => void; label: string } & React.RefAttributes<HTMLDivElement>) => React.ReactElement;

export default ReportTabs;
