import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Lock, MessagesSquare, Timer } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../../lib/utils';
import { LogoLink } from '../Logo';
import { ArcField, VoiceArcs } from '../brand/Arcs';
import { InvestorAvatar } from '../brand/Investor';

/**
 * The frame for every sign-in, sign-up, password and verification screen:
 * the form on paper on the left, the brand stage on the right (wide screens
 * only; phones get the form alone, nothing to scroll past).
 */

type PanelCopy = { title: string; body: string; points: Array<{ icon: typeof Lock; text: string }> };

const PANELS: Record<'founder' | 'organization', PanelCopy> = {
  founder: {
    title: 'Confidence begins with preparation.',
    body: 'Rehearse with AI investors, find the weak answers before they cost you, and walk into the real room ready.',
    points: [
      { icon: MessagesSquare, text: 'Realistic investor questions, out loud' },
      { icon: Timer, text: 'Feedback minutes after you finish' },
      { icon: Lock, text: 'Private by default' },
    ],
  },
  organization: {
    title: 'Every founder in your program, better prepared.',
    body: 'Invite your cohort, follow their practice and see the progress founders choose to share with you.',
    points: [
      { icon: MessagesSquare, text: 'Private rehearsal for each founder' },
      { icon: Timer, text: 'Participation and progress at a glance' },
      { icon: Lock, text: 'Founder answers and transcripts stay private' },
    ],
  },
};

type AuthShellProps = {
  children: ReactNode;
  /** Which story the brand panel tells. */
  panel?: 'founder' | 'organization';
  /** Narrow layouts (verification, messages) centre a single column. */
  width?: 'form' | 'wide';
};

export function AuthShell({ children, panel = 'founder', width = 'form' }: AuthShellProps) {
  const copy = PANELS[panel];
  return (
    <div className="grid min-h-screen bg-bg-main font-sans text-ink-900 dark:bg-ink-950 dark:text-ink-100 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:px-14">
        <LogoLink showText size="sm" />
        <motion.main
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className={cn('mx-auto flex w-full flex-1 flex-col justify-center py-10', width === 'form' ? 'max-w-[400px]' : 'max-w-[520px]')}
        >
          {children}
        </motion.main>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-500 dark:text-ink-400" aria-label="Legal">
          <Link to="/terms" className="hover:text-ink-800 dark:hover:text-ink-200">Terms</Link>
          <Link to="/privacy" className="hover:text-ink-800 dark:hover:text-ink-200">Privacy</Link>
          <Link to="/support" className="hover:text-ink-800 dark:hover:text-ink-200">Support</Link>
        </nav>
      </div>

      <aside className="stage relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-14" aria-hidden="true">
        <ArcField rings={9} tone="light" className="absolute -bottom-px left-1/2 w-[140%] max-w-none -translate-x-1/2 opacity-[0.18]" />
        <div className="relative flex items-end gap-5 self-start pt-6">
          {['Marcus', 'Sarah', 'Chen'].map((name, i) => (
            <VoiceArcs key={name} state={i === 0 ? 'listening' : 'idle'} tone="light">
              <InvestorAvatar name={name} size="md" className="ring-2 ring-ink-950" />
            </VoiceArcs>
          ))}
        </div>
        <div className="relative max-w-md">
          <p className="font-display text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-white xl:text-[2.75rem]">{copy.title}</p>
          <p className="mt-5 text-base leading-relaxed text-ink-300">{copy.body}</p>
          <ul className="mt-8 space-y-3">
            {copy.points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-ink-200">
                <Icon size={16} className="shrink-0 text-spot-300" />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

/** Heading block used at the top of each auth form. */
export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="font-display text-[2rem] font-semibold leading-tight tracking-[-0.03em] text-ink-950 dark:text-ink-50">{title}</h1>
      {children && <div className="mt-2 text-sm leading-relaxed text-ink-600 dark:text-ink-400">{children}</div>}
    </div>
  );
}

/** "or" between Google and the email form. */
export function AuthDivider() {
  return (
    <div className="relative my-6" role="separator">
      <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-ink-200 dark:border-ink-800" /></div>
      <div className="relative flex justify-center text-xs uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">
        <span className="bg-bg-main px-3 dark:bg-ink-950">or</span>
      </div>
    </div>
  );
}

export const authLabel = 'mb-1.5 block text-sm font-medium text-ink-800 dark:text-ink-200';
export const authLink = 'font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300';
export const authError = 'mt-1.5 text-xs font-medium text-clay-600 dark:text-clay-400';
export const authAlert = 'rounded-xl border border-clay-200 bg-clay-50 px-4 py-3 text-sm font-medium text-clay-700 dark:border-clay-900/60 dark:bg-clay-950/40 dark:text-clay-300';
