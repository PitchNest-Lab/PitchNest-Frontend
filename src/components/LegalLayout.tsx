import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '../lib/utils';
import { SiteFooter, SiteHeader } from './marketing/SiteChrome';

const LEGAL_LINKS = [
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms of Service' },
  { to: '/refunds', label: 'Refunds & Cancellations' },
  { to: '/delete-account', label: 'Delete Account' },
  { to: '/support', label: 'Support' },
];

/** The frame for legal and support pages: readable measure, quiet chrome. */
export default function LegalLayout({
  title,
  lastUpdated,
  children,
}: {
  title: string;
  lastUpdated: string;
  children: React.ReactNode;
}) {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-bg-main text-ink-800 dark:bg-ink-950 dark:text-ink-200">
      <SiteHeader />

      <main className="mx-auto max-w-3xl px-4 pb-20 pt-12 sm:px-6">
        <p className="eyebrow mb-3">Legal</p>
        <h1 className="font-display text-4xl font-semibold tracking-[-0.03em] text-ink-950 dark:text-ink-50">{title}</h1>
        <p className="mt-3 text-sm text-ink-500 dark:text-ink-400">Last updated: {lastUpdated}</p>

        <article className="legal-doc mt-10 space-y-6 text-[15px] leading-relaxed text-ink-700 dark:text-ink-300 [&_a]:font-medium [&_a]:text-brand-700 [&_a]:underline-offset-4 [&_a]:hover:underline dark:[&_a]:text-brand-300 [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink-950 dark:[&_h2]:text-ink-50 [&_strong]:text-ink-950 dark:[&_strong]:text-ink-50 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6">
          {children}
        </article>

        <nav className="mt-14 border-t border-ink-200 pt-8 dark:border-ink-800" aria-label="Related pages">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">Related</p>
          <ul className="flex flex-wrap gap-2">
            {LEGAL_LINKS.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  aria-current={pathname === link.to ? 'page' : undefined}
                  className={cn(
                    'inline-flex rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
                    pathname === link.to
                      ? 'border-ink-900 bg-ink-900 text-white dark:border-ink-100 dark:bg-ink-100 dark:text-ink-950'
                      : 'border-ink-200 text-ink-700 hover:border-ink-300 hover:text-ink-950 dark:border-ink-800 dark:text-ink-300 dark:hover:border-ink-700 dark:hover:text-ink-50',
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>

      <SiteFooter />
    </div>
  );
}
