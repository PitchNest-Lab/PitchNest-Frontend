import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail, Menu, MessageCircle, Phone, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { LogoLink } from '../Logo';
import { ThemeToggle } from '../ThemeToggle';
import { getAuthToken } from '../../lib/authStorage';

/**
 * Header and footer for public pages (landing, pricing, legal). Every link
 * goes to a real destination; on the landing page the section links scroll,
 * elsewhere they return to that section of the landing page.
 */

type NavLink = { label: string; section?: string; to?: string };

const NAV: NavLink[] = [
  { label: 'Product', section: 'product' },
  { label: 'How it works', section: 'how-it-works' },
  { label: 'For organizations', section: 'organizations' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Opportunities', to: '/opportunities' },
];

function useSignedIn() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => { setSignedIn(Boolean(getAuthToken())); }, []);
  return signedIn;
}

function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = (e: Event) => {
      const y = e instanceof CustomEvent ? (e.detail as number) : window.scrollY;
      setScrolled(y > 12);
    };
    onScroll(new CustomEvent('init', { detail: window.scrollY }));
    window.addEventListener('lenis-scroll', onScroll);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('lenis-scroll', onScroll);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return scrolled;
}

function NavItem({ link, onLanding, onClick, className }: { link: NavLink; onLanding: boolean; onClick?: () => void; className: string }) {
  if (link.to) return <Link to={link.to} onClick={onClick} className={className}>{link.label}</Link>;
  return onLanding
    ? <a href={`#${link.section}`} onClick={onClick} className={className}>{link.label}</a>
    : <Link to={`/#${link.section}`} onClick={onClick} className={className}>{link.label}</Link>;
}

export function SiteHeader({ onLanding = false }: { onLanding?: boolean }) {
  const signedIn = useSignedIn();
  const scrolled = useScrolled();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    panelRef.current?.querySelector<HTMLElement>('a,button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => setOpen(false);
  const linkClass = 'rounded-md px-1 py-1 text-sm font-medium text-ink-600 transition-colors hover:text-ink-950 dark:text-ink-400 dark:hover:text-ink-50';

  return (
    <>
      <header className={cn('fixed inset-x-0 top-0 z-50 nav-glass', (scrolled || open) && 'nav-glass-scrolled')}>
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6" aria-label="Main">
          <LogoLink showText size="sm" />

          <div className="hidden items-center gap-6 lg:flex">
            {NAV.map((link) => <NavItem key={link.label} link={link} onLanding={onLanding} className={linkClass} />)}
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="hidden items-center gap-1.5 sm:flex">
              {signedIn ? (
                <Link to="/dashboard" className="btn-primary px-4 py-2">Open PitchNest <ArrowRight size={15} /></Link>
              ) : (
                <>
                  <Link to="/login" className="btn-ghost">Sign in</Link>
                  <Link to="/signup" className="btn-primary px-4 py-2">Get started</Link>
                </>
              )}
            </div>
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-700 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800 lg:hidden"
              onClick={() => setOpen((v) => !v)}
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="site-menu"
            >
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </nav>

        {open && (
          <div id="site-menu" ref={panelRef} className="border-t border-ink-200/70 bg-bg-main px-4 pb-5 pt-2 dark:border-ink-800 dark:bg-ink-950 lg:hidden">
            <div className="flex flex-col">
              {NAV.map((link) => (
                <NavItem
                  key={link.label}
                  link={link}
                  onLanding={onLanding}
                  onClick={close}
                  className="border-b border-ink-200/70 py-3.5 text-base font-medium text-ink-800 dark:border-ink-800 dark:text-ink-200"
                />
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {signedIn ? (
                <Link to="/dashboard" onClick={close} className="btn-primary col-span-2">Open PitchNest</Link>
              ) : (
                <>
                  <Link to="/login" onClick={close} className="btn-secondary">Sign in</Link>
                  <Link to="/signup" onClick={close} className="btn-primary">Get started</Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>
      <div className="h-16" aria-hidden="true" />
    </>
  );
}

const SOCIAL = [
  {
    label: 'Facebook',
    href: 'https://facebook.com/pitchnestapp',
    icon: <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" /></svg>,
  },
  {
    label: 'Instagram',
    href: 'https://instagram.com/pitchnestapp',
    icon: <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" y1="6.5" x2="17.51" y2="6.5" /></svg>,
  },
  {
    label: 'X (Twitter)',
    href: 'https://x.com/pitchnestapp',
    icon: <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>,
  },
  { label: 'WhatsApp', href: 'https://wa.me/2349058718400', icon: <MessageCircle size={16} aria-hidden="true" /> },
];

export function SiteFooter() {
  const link = 'text-sm text-ink-600 transition-colors hover:text-ink-950 dark:text-ink-400 dark:hover:text-ink-50';
  return (
    <footer className="border-t border-ink-200/80 bg-bg-main dark:border-ink-800 dark:bg-ink-950">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-10 px-4 py-14 sm:px-6 md:grid-cols-12">
        <div className="col-span-2 md:col-span-5">
          <LogoLink showText size="sm" />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-600 dark:text-ink-400">
            The investor rehearsal room for founders. Practise, get AI feedback, be investor ready.
          </p>
          <div className="mt-5 flex items-center gap-2">
            {SOCIAL.map((s) => (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noreferrer"
                aria-label={s.label}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink-200 text-ink-600 transition-colors hover:border-ink-300 hover:text-ink-950 dark:border-ink-800 dark:text-ink-400 dark:hover:border-ink-700 dark:hover:text-ink-50"
              >
                {s.icon}
              </a>
            ))}
          </div>
        </div>

        <nav className="md:col-span-2" aria-label="Product">
          <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">Product</h2>
          <ul className="mt-4 space-y-2.5">
            <li><Link to="/#product" className={link}>The rehearsal room</Link></li>
            <li><Link to="/#how-it-works" className={link}>How it works</Link></li>
            <li><Link to="/pricing" className={link}>Pricing</Link></li>
            <li><Link to="/opportunities" className={link}>Opportunities</Link></li>
            <li><Link to="/organization-login" className={link}>Organization sign in</Link></li>
          </ul>
        </nav>

        <nav className="md:col-span-2" aria-label="Legal">
          <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">Legal</h2>
          <ul className="mt-4 space-y-2.5">
            <li><Link to="/privacy" className={link}>Privacy</Link></li>
            <li><Link to="/terms" className={link}>Terms</Link></li>
            <li><Link to="/refunds" className={link}>Refunds</Link></li>
            <li><Link to="/delete-account" className={link}>Delete account</Link></li>
          </ul>
        </nav>

        <div className="col-span-2 md:col-span-3">
          <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">Talk to us</h2>
          <ul className="mt-4 space-y-2.5">
            <li><a href="mailto:pitchnestapp@gmail.com" className={cn(link, 'inline-flex items-center gap-2 break-all')}><Mail size={14} className="shrink-0" aria-hidden="true" /> pitchnestapp@gmail.com</a></li>
            <li><a href="tel:09058718400" className={cn(link, 'inline-flex items-center gap-2')}><Phone size={14} className="shrink-0" aria-hidden="true" /> 09058718400</a></li>
            <li><a href="https://wa.me/2349058718400" target="_blank" rel="noreferrer" className={cn(link, 'inline-flex items-center gap-2')}><MessageCircle size={14} className="shrink-0" aria-hidden="true" /> WhatsApp</a></li>
            <li><Link to="/support" className={link}>Support</Link></li>
          </ul>
        </div>
      </div>
      <div className="mx-auto flex max-w-6xl flex-col gap-2 border-t border-ink-200/80 px-4 py-6 text-xs text-ink-500 dark:text-ink-400 dark:border-ink-800 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>&copy; {new Date().getFullYear()} PitchNest AI. All rights reserved.</p>
        <p>Private by default. Share only what you choose.</p>
      </div>
    </footer>
  );
}
