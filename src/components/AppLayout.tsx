import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Plus,
  Megaphone,
  History,
  Settings,
  Bell,
  Search,
  Menu,
  X,
  Download,
  Sparkles,
  MessageSquare,
  ShieldCheck,
  Compass,
  MessagesSquare,
  UserRound,
  CalendarDays,
  Presentation,
  Landmark,
  Rocket,
  Briefcase,
  Mic,
  Trophy,
} from 'lucide-react';
import { Link, useLocation, Outlet, useNavigate } from 'react-router-dom';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { cn } from '../lib/utils';
import { hasPaidPlan } from '../lib/billing';
import { ThemeToggle } from './ThemeToggle';
import { useAuth } from '../contexts/AuthContext';
import { useBilling } from '../contexts/BillingContext';
import { LogoLink, LogoMark } from './Logo';
import { InstallPrompt } from './InstallPrompt';
import { AccountMenu } from './layout/AccountMenu';
import { NOTIFICATIONS_TAB_PATH, PRICING_PATH, SUBSCRIPTION_TAB_PATH } from '../lib/routes';
import { useNotifications } from '../hooks/useNotifications';
import { useEcosystemFeatures } from '../hooks/useEcosystemFeatures';
import type { AppNotification } from '../api/notifications';
import { getStoredUser } from '../lib/authStorage';
import { SURFACE_VISIBILITY } from '../config/surfaceVisibility';

/**
 * The one frame every app page sits in, signed in or not: a quiet sidebar
 * with the "new rehearsal" action always one click away, a slim top bar, and
 * a phone tab bar. Public pages render here for visitors too; private pages
 * are wrapped in ProtectedRoute inside this layout.
 */

type IconType = React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

interface NavItem {
  icon: IconType;
  label: string;
  path: string;
  /** Not built yet: shown greyed out with a tag. */
  tag?: 'Soon' | 'Later';
}

function timeAgo(value: string): string {
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d` : new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isActivePath(pathname: string, path: string) {
  if (path === '/discover') return pathname === '/discover' || pathname.startsWith('/businesses/');
  return pathname === path || pathname.startsWith(`${path}/`);
}

const PRACTICE_AREA = /^\/(dashboard|setup|archive|replay|report)(\/|$)/;

const PAGE_INFO: Array<{ test: (pathname: string) => boolean; title: string; area: string }> = [
  { test: (p) => p === '/discover', title: 'Discover', area: 'Founder ecosystem' },
  { test: (p) => p.startsWith('/businesses/'), title: 'Business profile', area: 'Founder ecosystem' },
  { test: (p) => p.startsWith('/founders/'), title: 'Founder', area: 'Founder ecosystem' },
  { test: (p) => p.startsWith('/pitches'), title: 'Pitch Arena', area: 'Founder ecosystem' },
  { test: (p) => p.startsWith('/community'), title: 'Community', area: 'Founder ecosystem' },
  { test: (p) => p.startsWith('/opportunities/challenges/'), title: 'Challenge', area: 'Opportunities' },
  { test: (p) => p.startsWith('/opportunities'), title: 'Opportunity Hub', area: 'Opportunities' },
  { test: (p) => p.startsWith('/workspace'), title: 'My workspace', area: 'Your businesses' },
  { test: (p) => p.startsWith('/dashboard'), title: 'Dashboard', area: 'Private practice' },
  { test: (p) => p.startsWith('/setup'), title: 'New rehearsal', area: 'Private practice' },
  { test: (p) => p.startsWith('/archive'), title: 'My pitches', area: 'Private practice' },
  { test: (p) => p.startsWith('/my-programs'), title: 'My programs', area: 'Organization programs' },
  { test: (p) => p.startsWith('/replay'), title: 'Replay', area: 'Private practice' },
  { test: (p) => p.startsWith('/report'), title: 'Pitch report', area: 'Private practice' },
  { test: (p) => p.startsWith('/settings'), title: 'Settings', area: 'Your account' },
  { test: (p) => p.startsWith('/staff'), title: 'Staff tools', area: 'PitchNest team' },
];

function pageInfo(pathname: string) {
  return PAGE_INFO.find((entry) => entry.test(pathname)) ?? { title: 'PitchNest', area: 'Founder ecosystem' };
}

const SidebarItem = ({ item, active, onClick }: { item: NavItem; active: boolean; onClick?: () => void }) => {
  const Icon = item.icon;
  if (item.tag) {
    return (
      <div className="flex cursor-default select-none items-center gap-3 rounded-lg px-3 py-2 text-ink-400 dark:text-ink-600">
        <Icon size={17} strokeWidth={1.9} />
        <span className="text-sm font-medium">{item.label}</span>
        <span className="ml-auto rounded-md border border-ink-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-500 dark:text-ink-400 dark:border-ink-700">
          {item.tag}
        </span>
      </div>
    );
  }
  return (
    <Link
      to={item.path}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150',
        active
          ? 'bg-white font-semibold text-ink-950 shadow-xs ring-1 ring-ink-200/80 dark:bg-ink-900 dark:text-ink-50 dark:ring-ink-800'
          : 'font-medium text-ink-600 hover:bg-ink-100/70 hover:text-ink-950 dark:text-ink-400 dark:hover:bg-ink-900/70 dark:hover:text-ink-100',
      )}
    >
      <Icon size={17} strokeWidth={active ? 2.2 : 1.9} className={active ? 'text-brand-600 dark:text-brand-400' : undefined} />
      <span>{item.label}</span>
    </Link>
  );
};

function NavGroup({ label, items, pathname, onNavigate }: { label: string; items: NavItem[]; pathname: string; onNavigate: () => void }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="mb-1.5 mt-6 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400">{label}</p>
      <div className="flex flex-col gap-0.5">
        {items.map((item) => (
          <SidebarItem key={item.label} item={item} active={!item.tag && isActivePath(pathname, item.path)} onClick={onNavigate} />
        ))}
      </div>
    </div>
  );
}

const iconButton =
  'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-950 dark:text-ink-400 dark:hover:bg-ink-800 dark:hover:text-ink-50';

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, user, isLoading } = useAuth();
  // Organization accounts browse public pages like visitors: founder tools,
  // notifications and plans belong to user accounts.
  const founder = user && user.accountType !== 'organization' ? user : null;
  const signedIn = Boolean(founder);
  // From the billing context, not the localStorage copy below — a cached user
  // object would keep showing the upsell to someone who just upgraded. The trial
  // reports plan "pro" too, so paid means a plan that is not the trial.
  const { info: billing, loaded: billingLoaded } = useBilling();
  const isPaid = hasPaidPlan(billing);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstallable(false);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setIsInstallable(false);
  };

  const [userData, setUserData] = useState<{ name: string; email?: string; bio?: string; avatarUrl?: string; role?: string }>({ name: 'Founder' });

  const loadUserData = () => {
    const storedUser = getStoredUser();
    if (storedUser) {
      try { setUserData(JSON.parse(storedUser)); } catch (e) {}
    }
  };

  useEffect(() => {
    loadUserData();
    window.addEventListener('userUpdate', loadUserData);
    return () => {
      window.removeEventListener('userUpdate', loadUserData);
    };
  }, []);

  // Server-backed notifications (questions on your businesses, updates from
  // businesses you follow). The hook does nothing for visitors.
  const {
    items: notifications,
    unreadCount,
    refresh: refreshNotifications,
    markRead,
    markAllRead,
  } = useNotifications();
  const ecosystemFeatures = useEcosystemFeatures();

  // The old placeholder stored fake items in the browser; clear the leftovers.
  useEffect(() => {
    try { localStorage.removeItem('notifications'); } catch {}
  }, []);

  const handleNotificationClick = (item: AppNotification) => {
    if (!item.read) void markRead(item.id);
    navigate(item.link);
  };

  // Close mobile drawer on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  // Escape closes the phone drawer.
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsMobileMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMobileMenuOpen]);

  // Keep the founder menu focused on practice, feedback and opportunities.
  // The dashboard is the founder's start page; "New rehearsal" is the button
  // above the menu, so it is not repeated here.
  const toolItems: NavItem[] = [
    { icon: LayoutDashboard, label: 'Dashboard', path: '/dashboard' },
    { icon: Megaphone, label: 'My pitches', path: '/archive' },
    { icon: History, label: 'Replays', path: '/replay' },
    ...(SURFACE_VISIBILITY.businessWorkspace ? [{ icon: Briefcase, label: 'My workspace', path: '/workspace/businesses' }] : []),
  ];
  const programItems: NavItem[] = [
    { icon: Landmark, label: 'My programs', path: '/my-programs' },
  ];
  const exploreItems: NavItem[] = [
    ...(SURFACE_VISIBILITY.discovery ? [{ icon: Compass, label: 'Discover', path: '/discover' }] : []),
    ...(ecosystemFeatures.pitchArena ? [{ icon: Presentation, label: 'Pitch Arena', path: '/pitches' }] : []),
    ...(ecosystemFeatures.community ? [{ icon: MessagesSquare, label: 'Community', path: '/community' }] : []),
    { icon: CalendarDays, label: 'Opportunity Hub', path: '/opportunities' },
  ];

  // Put the core practice loop and opportunities in the phone tab bar.
  const mobileTabs: NavItem[] = [
    { icon: Mic, label: 'Practice', path: '/dashboard' },
    { icon: Plus, label: 'Rehearse', path: '/setup' },
    { icon: Megaphone, label: 'My pitches', path: '/archive' },
    { icon: CalendarDays, label: 'Opportunities', path: '/opportunities' },
  ];

  const { title: pageTitle, area: pageArea } = pageInfo(location.pathname);
  const searchesPitches = signedIn && PRACTICE_AREA.test(location.pathname);
  const showcasePath = signedIn ? '/workspace/businesses?new=1' : '/signup';
  const closeMenu = () => setIsMobileMenuOpen(false);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    // Search is only shown on practice pages; the archive owns that filtering.
    navigate(`/archive?q=${encodeURIComponent(q)}`);
    setSearchQuery('');
  };

  const notificationBell = signedIn && (
    <DropdownMenu.Root onOpenChange={(open) => { if (open) void refreshNotifications(); }}>
      <DropdownMenu.Trigger asChild>
        <button
          className={iconButton}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        >
          <Bell size={18} />
          {unreadCount > 0 && (
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-spot-500 ring-2 ring-bg-main dark:ring-ink-950" />
          )}
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 flex w-[min(360px,calc(100vw-1.5rem))] flex-col rounded-2xl border border-ink-200 bg-white shadow-xl outline-none dark:border-ink-800 dark:bg-ink-900"
        >
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3 dark:border-ink-800">
            <span className="text-sm font-semibold text-ink-950 dark:text-ink-50">Notifications</span>
            {unreadCount > 0 && (
              <button onClick={() => void markAllRead()} className="cursor-pointer text-xs font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-300">
                Mark all as read
              </button>
            )}
          </div>

          <div className="custom-scrollbar flex max-h-80 flex-col gap-1 overflow-y-auto p-2">
            {notifications.length === 0 ? (
              <div className="px-4 py-10 text-center text-ink-500 dark:text-ink-400">
                <Bell size={22} className="mx-auto mb-2 opacity-50" aria-hidden="true" />
                <p className="text-sm">You’re all caught up.</p>
              </div>
            ) : (
              notifications.map((item) => {
                const challenge = item.type.startsWith('challenge_');
                const Icon =
                  challenge ? Trophy :
                  item.type === 'business_update' ? Megaphone :
                  item.type === 'community_reply' ? MessagesSquare :
                  item.type === 'founder_update' || item.type === 'founder_business' ? UserRound :
                  MessageSquare;
                return (
                  <DropdownMenu.Item
                    key={item.id}
                    onSelect={() => handleNotificationClick(item)}
                    className={cn(
                      'relative flex cursor-pointer gap-3 rounded-xl p-2.5 outline-none transition-colors hover:bg-ink-50 focus:bg-ink-50 dark:hover:bg-ink-800/60 dark:focus:bg-ink-800/60',
                      !item.read && 'bg-spot-50/60 dark:bg-spot-400/5',
                    )}
                  >
                    <div className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      challenge ? 'bg-spot-100 text-spot-800 dark:bg-spot-400/15 dark:text-spot-300' : 'bg-ink-100 text-ink-700 dark:bg-ink-800 dark:text-ink-300',
                    )}>
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0 flex-1 pr-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-[13px] font-semibold text-ink-950 dark:text-ink-50">{item.title}</p>
                        <span className="mt-0.5 shrink-0 text-[11px] text-ink-500 dark:text-ink-400">{timeAgo(item.createdAt)}</span>
                      </div>
                      {item.excerpt && (
                        <p className="mt-0.5 line-clamp-2 break-words text-xs leading-relaxed text-ink-600 dark:text-ink-400">{item.excerpt}</p>
                      )}
                    </div>
                    {!item.read && (
                      <span className="absolute right-2.5 top-1/2 h-1.5 w-1.5 shrink-0 -translate-y-1/2 rounded-full bg-spot-500" aria-label="Unread" />
                    )}
                  </DropdownMenu.Item>
                );
              })
            )}
          </div>

          <div className="flex justify-end border-t border-ink-100 px-4 py-2.5 dark:border-ink-800">
            <Link
              to={NOTIFICATIONS_TAB_PATH}
              className="flex items-center gap-1.5 text-xs font-medium text-ink-600 hover:text-ink-950 dark:text-ink-400 dark:hover:text-ink-100"
            >
              <Settings size={12} /> Notification settings
            </Link>
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );

  return (
    <div className="min-h-screen bg-bg-main font-sans text-ink-900 dark:bg-ink-950 dark:text-ink-100">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-lg dark:focus:bg-ink-900">
        Skip to content
      </a>

      {/* Mobile drawer overlay */}
      <div
        className={cn(
          'fixed inset-0 z-40 bg-ink-950/50 transition-opacity duration-300 lg:hidden',
          isMobileMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={closeMenu}
        aria-hidden="true"
      />

      {/* Sidebar (a drawer below 1024px) */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-ink-200/80 bg-bg-main px-3 pb-3 pt-4 transition-transform duration-300 ease-[var(--ease-stage)] dark:border-ink-800 dark:bg-ink-950 lg:translate-x-0',
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Main navigation"
      >
        <div className="flex shrink-0 items-center justify-between px-2">
          <LogoLink to={signedIn ? '/dashboard' : '/'} showText size="sm" />
          <button
            onClick={closeMenu}
            className={cn(iconButton, 'lg:hidden')}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        {signedIn && (
          <Link to="/setup" onClick={closeMenu} className="btn-primary mx-1 mt-5 justify-start gap-2.5 py-2.5" data-tour="nav-new-rehearsal">
            <Plus size={17} strokeWidth={2.4} /> New rehearsal
          </Link>
        )}

        <nav className="custom-scrollbar -mx-1 mt-1 flex-1 overflow-y-auto px-1 pb-2">
          <NavGroup label="Practice" items={toolItems} pathname={location.pathname} onNavigate={closeMenu} />
          <NavGroup label="Programs" items={programItems} pathname={location.pathname} onNavigate={closeMenu} />
          <NavGroup label="Explore" items={exploreItems} pathname={location.pathname} onNavigate={closeMenu} />
        </nav>

        {isInstallable && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="btn-secondary mx-1 mb-2 shrink-0 py-2 text-xs"
          >
            <Download size={14} /> Install app
          </button>
        )}

        {!isLoading && !signedIn && (
          <div className="mx-1 mt-3 shrink-0 rounded-2xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900">
            <p className="text-sm font-semibold text-ink-950 dark:text-ink-50">Practise privately. Show up ready.</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-600 dark:text-ink-400">
              Rehearse with AI investors, then share your business when you choose.
            </p>
            {/* Both come back to this page afterwards (lib/returnTo). */}
            <Link to="/signup" state={{ from: location }} onClick={closeMenu} className="btn-primary mt-3 w-full py-2 text-xs">
              Create free account
            </Link>
            <Link to="/login" state={{ from: location }} onClick={closeMenu} className="mt-2 block text-center text-xs font-semibold text-ink-600 hover:text-ink-950 dark:text-ink-400 dark:hover:text-ink-100">
              Sign in
            </Link>
          </div>
        )}

        {signedIn && (
          <div className="border-t border-ink-200/80 pt-1 dark:border-ink-800">
            <AccountMenu
              name={userData.name || founder?.name || 'Founder'}
              email={userData.email || founder?.email}
              avatarUrl={userData.avatarUrl || founder?.avatarUrl}
              onNavigate={closeMenu}
              onLogout={handleLogout}
            />
          </div>
        )}
      </aside>

      {/* Main column */}
      <div className="flex min-h-screen min-w-0 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-ink-200/70 bg-bg-main/90 backdrop-blur-md dark:border-ink-800 dark:bg-ink-950/90">
          <div className="flex h-14 min-w-0 items-center gap-3 px-4 md:px-8">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className={cn(iconButton, '-ml-1.5 lg:hidden')}
              aria-label="Open navigation"
              aria-expanded={isMobileMenuOpen}
            >
              <Menu size={20} />
            </button>
            <LogoMark size="xs" className="hidden sm:block lg:hidden" />

            <div className="flex min-w-0 items-baseline gap-2">
              <span className="truncate font-display text-base font-semibold tracking-[-0.02em] text-ink-950 dark:text-ink-50">{pageTitle}</span>
              <span className="hidden truncate text-xs text-ink-500 dark:text-ink-400 md:inline">{pageArea}</span>
            </div>

            <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1.5">
              {searchesPitches && <form onSubmit={submitSearch} className="relative mr-1 hidden w-56 md:block xl:w-72" role="search">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" size={15} aria-hidden="true" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search your pitches"
                  aria-label="Search your pitches"
                  className="input-field h-9 py-1.5 pl-9 text-sm"
                />
              </form>}

              {signedIn && billingLoaded && (
                <Link
                  to={isPaid ? SUBSCRIPTION_TAB_PATH : PRICING_PATH}
                  className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-700 transition-colors hover:bg-ink-100 hover:text-ink-950 dark:text-ink-300 dark:hover:bg-ink-800 dark:hover:text-ink-50 xl:inline-flex"
                >
                  {isPaid ? <ShieldCheck size={14} className="text-brand-600 dark:text-brand-400" /> : <Sparkles size={14} className="text-spot-600 dark:text-spot-400" />}
                  {isPaid ? 'Your plan' : 'Plans'}
                </Link>
              )}

              <div className="hidden md:block"><ThemeToggle /></div>
              {notificationBell}

              {!isLoading && !signedIn && (
                <Link to="/login" state={{ from: location }} className="btn-ghost hidden px-3 py-1.5 text-xs sm:inline-flex">Sign in</Link>
              )}

              {SURFACE_VISIBILITY.businessWorkspace && <Link to={showcasePath} className="btn-accent px-3 py-1.5 text-xs sm:px-4">
                <Rocket size={14} className="hidden sm:block" />
                <span className="hidden sm:inline">Showcase business</span>
                <span className="sm:hidden">Showcase</span>
              </Link>}
            </div>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 outline-none md:px-8 md:py-8">
          {/* Pages load on demand; this boundary keeps the sidebar and header
              on screen while the next page's code downloads. */}
          <React.Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading">
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600 dark:border-ink-800 dark:border-t-brand-400" />
              </div>
            }
          >
            <Outlet />
          </React.Suspense>
        </main>

        <footer className="border-t border-ink-200/70 px-4 pb-24 pt-5 text-xs text-ink-500 dark:text-ink-400 dark:border-ink-800 md:px-8 lg:pb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>© {new Date().getFullYear()} PitchNest · Practise privately, share intentionally.</span>
            <nav className="flex flex-wrap gap-4" aria-label="Footer">
              <Link to="/pricing" className="hover:text-ink-900 dark:hover:text-ink-200">Pricing</Link>
              <Link to="/privacy" className="hover:text-ink-900 dark:hover:text-ink-200">Privacy</Link>
              <Link to="/terms" className="hover:text-ink-900 dark:hover:text-ink-200">Terms</Link>
              <Link to="/refunds" className="hover:text-ink-900 dark:hover:text-ink-200">Refunds</Link>
              <Link to="/support" className="hover:text-ink-900 dark:hover:text-ink-200">Support</Link>
            </nav>
          </div>
        </footer>
      </div>

      {/* Phone tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-ink-200 bg-bg-main/95 px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md dark:border-ink-800 dark:bg-ink-950/95 lg:hidden"
        aria-label="Quick navigation"
      >
        {mobileTabs.map((tab) => {
          const active = isActivePath(location.pathname, tab.path);
          const Icon = tab.icon;
          const primary = tab.path === '/setup';
          return (
            <Link
              key={tab.path}
              to={tab.path}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-h-12 min-w-[56px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] font-medium transition-colors',
                active ? 'text-ink-950 dark:text-ink-50' : 'text-ink-500 dark:text-ink-400',
              )}
            >
              {primary ? (
                <span className={cn('flex h-7 w-10 items-center justify-center rounded-full', active ? 'bg-brand-600 text-white' : 'bg-brand-600/10 text-brand-700 dark:bg-brand-400/15 dark:text-brand-300')}>
                  <Icon size={18} strokeWidth={2.4} />
                </span>
              ) : (
                <span className="flex h-7 items-center">
                  <Icon size={20} strokeWidth={active ? 2.2 : 1.9} className={active ? 'text-brand-600 dark:text-brand-400' : undefined} />
                </span>
              )}
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {/* Phone install reminder (iOS + Android), dismissible */}
      <InstallPrompt />
    </div>
  );
}
