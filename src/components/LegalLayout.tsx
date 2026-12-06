import React from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';
import { LogoLink } from './Logo';

const LEGAL_LINKS = [
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms of Service' },
  { to: '/refunds', label: 'Refunds & Cancellations' },
  { to: '/delete-account', label: 'Delete Account' },
  { to: '/support', label: 'Support' },
];

export default function LegalLayout({
  title,
  lastUpdated,
  children,
}: {
  title: string;
  lastUpdated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-ink-50 dark:bg-ink-950 text-ink-800 dark:text-ink-200">
      <header className="border-b border-ink-200 dark:border-ink-800 bg-white dark:bg-ink-900">
        <div className="max-w-3xl mx-auto px-6 py-5 flex items-center justify-between gap-4">
          <LogoLink showText size="sm" />
          <Link
            to="/login"
            className="text-sm font-bold text-brand-600 dark:text-brand-400 hover:underline"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10 pb-20">
        <p className="text-xs font-bold uppercase tracking-widest text-ink-400 dark:text-ink-500 mb-2">
          Legal
        </p>
        <h1 className="text-3xl font-extrabold text-ink-900 dark:text-ink-100 mb-2">{title}</h1>
        <p className="text-sm text-ink-500 dark:text-ink-500 mb-8">Last updated: {lastUpdated}</p>

        <article className="legal-doc space-y-6 text-ink-700 dark:text-ink-300 leading-relaxed [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-ink-900 [&_h2]:dark:text-ink-100 [&_h2]:mt-8 [&_h2]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-2 [&_a]:text-brand-600 [&_a]:dark:text-brand-400 [&_a]:font-medium [&_a]:hover:underline [&_strong]:text-ink-900 [&_strong]:dark:text-ink-100">
          {children}
        </article>

        <nav className="mt-12 pt-8 border-t border-ink-200 dark:border-ink-800">
          <p className="text-xs font-bold uppercase tracking-widest text-ink-400 mb-4">Related</p>
          <ul className="flex flex-wrap gap-3">
            {LEGAL_LINKS.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  className={cn(
                    'text-sm font-medium px-3 py-1.5 rounded-lg border border-ink-200 dark:border-ink-700',
                    'hover:border-brand-300 dark:hover:border-brand-600 hover:text-brand-600 dark:hover:text-brand-400 transition-colors'
                  )}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>
    </div>
  );
}
