import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  PlusCircle,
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
 * The one frame every app page sits in, signed in or not: grouped sidebar,
 * account actions and a phone tab bar. Public pages render here for visitors
 * too; private pages are wrapped in ProtectedRoute inside this layout.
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
  { test: (p) => p.startsWith('/dashboard'), title: 'Practice dashboard', area: 'Private AI practice' },
  { test: (p) => p.startsWith('/setup'), title: 'Pre-Pitch Room', area: 'Private AI practice' },
  { test: (p) => p.startsWith('/archive'), title: 'My Pitches', area: 'Private AI practice' },
  { test: (p) => p.startsWith('/my-programs'), title: 'My programs', area: 'Organization programs' },
  { test: (p) => p.startsWith('/replay'), title: 'Pitch Replay', area: 'Private AI practice' },
  { test: (p) => p.startsWith('/report'), title: 'Pitch report', area: 'Private AI practice' },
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
      <div className="flex cursor-default select-none items-center gap-3 rounded-xl px-3 py-2 text-ink-300 dark:text-ink-600">
        <Icon size={17} strokeWidth={2} />
        <span className="text-[13px] font-medium">{item.label}</span>
        <span className="ml-auto rounded-md border border-ink-200 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-ink-400 dark:border-ink-700 dark:text-ink-500">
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
        'flex items-center gap-3 rounded-xl px-3 py-2 transition-all duration-200',
        active
          ? 'bg-brand-50 font-semibold text-brand-700 shadow-[inset_3px_0_0_var(--color-spot-400)] dark:bg-brand-950/40 dark:text-brand-200 dark:shadow-[inset_3px_0_0_var(--color-spot-300)]'
          : 'font-medium text-ink-500 hover:bg-ink-50 hover:text-ink-800 dark:text-ink-400 dark:hover:bg-ink-800/50 dark:hover:text-ink-200',
      )}
    >
      <Icon size={17} strokeWidth={active ? 2.25 : 2} />
      <span className="text-[13px]">{item.label}</span>
    </Link>
  );
};

function NavGroup({ label, items, pathname, onNavigate }: { label: string; items: NavItem[]; pathname: string; onNavigate: () => void }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="mb-1.5 mt-5 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-400 dark:text-ink-500">{label}</p>
      <div className="flex flex-col gap-0.5">
        {items.map((item) => (
          <SidebarItem key={item.label} item={item} active={!item.tag && isActivePath(pathname, item.path)} onClick={onNavigate} />
        ))}
      </div>
    </div>
  );
}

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

  // Keep the founder menu focused on practice, feedback and opportunities.
  // The practice dashboard is the founder's start page.
  const toolItems: NavItem[] = [
    { icon: LayoutDashboard, label: 'Practice dashboard', path: '/dashboard' },
    { icon: PlusCircle, label: 'Pre-Pitch Room', path: '/setup' },
    { icon: History, label: 'Pitch Replays', path: '/replay' },
    { icon: Megaphone, label: 'My Pitches', path: '/archive' },
    ...(SURFACE_VISIBILITY.businessWorkspace ? [{ icon: Briefcase, label: 'My Workspace', path: '/workspace/businesses' }] : []),
    { icon: Landmark, label: 'My programs', path: '/my-programs' },
  ];
  const exploreItems: NavItem[] = [
    ...(SURFACE_VISIBILITY.discovery ? [{ icon: Compass, label: 'Discover', path: '/discover' }] : []),
    ...(ecosystemFeatures.pitchArena ? [{ icon: Presentation, label: 'Pitch Arena', path: '/pitches' }] : []),
    ...(ecosystemFeatures.community ? [{ icon: MessagesSquare, label: 'Community', path: '/community' }] : []),
    { icon: CalendarDays, label: 'Opportunity Hub', path: '/opportunities' },
  ];
  const ecosystemItems: NavItem[] = [];

  // Put the core practice loop and opportunities in the phone tab bar.
  const mobileTabs: NavItem[] = [
    { icon: Mic, label: 'Practice', path: '/dashboard' },
    { icon: PlusCircle, label: 'New pitch', path: '/setup' },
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
          className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-ink-200 text-ink-500 outline-none transition-colors hover:text-ink-700 dark:border-ink-800 dark:text-ink-400 dark:hover:text-ink-200"
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        >
          <Bell size={17} />
          {unreadCount > 0 && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 animate-pulse rounded-full border-2 border-white bg-clay-500 dark:border-ink-950" />
          )}
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={10}
          className="z-50 flex w-[min(340px,calc(100vw-1.5rem))] flex-col gap-3 rounded-2xl border border-ink-200 bg-white p-4 shadow-xl outline-none dark:border-ink-800 dark:bg-ink-900"
        >
          <div className="flex items-center justify-between border-b border-ink-100 pb-2 dark:border-ink-800">
            <span className="text-xs font-bold text-ink-900 dark:text-ink-100">Notifications</span>
            {unreadCount > 0 && (
              <button onClick={() => void markAllRead()} className="cursor-pointer text-[10px] font-bold text-brand-500 hover:text-brand-600">
                Mark all as read
              </button>
            )}
          </div>

          <div className="custom-scrollbar flex max-h-70 flex-col gap-2 overflow-y-auto pr-1">
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-ink-400 dark:text-ink-600">
                <Bell size={24} className="mx-auto mb-2 opacity-40" />
                <p className="text-xs font-medium">No notifications yet</p>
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
                      'relative flex cursor-pointer gap-3 rounded-xl border border-transparent p-2.5 outline-none transition-colors hover:bg-ink-50 focus:bg-ink-50 dark:hover:bg-ink-800/50 dark:focus:bg-ink-800/50',
                      !item.read && 'bg-brand-50/40 hover:border-brand-100 dark:bg-brand-500/5 dark:hover:border-brand-500/20',
                    )}
                  >
                    <div className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      challenge
                        ? 'bg-spot-50 text-spot-500 dark:bg-spot-950/20'
                        : item.type === 'business_update'
                        ? 'bg-positive-50 text-positive-500 dark:bg-positive-950/20'
                        : item.type === 'community_reply'
                          ? 'bg-dusk-50 text-dusk-500 dark:bg-dusk-950/20'
                          : item.type === 'founder_update' || item.type === 'founder_business'
                            ? 'bg-spot-50 text-spot-600 dark:bg-spot-950/20'
                            : 'bg-brand-50 text-brand-500 dark:bg-brand-950/20',
                    )}>
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0 flex-1 pr-3 font-sans">
                      <div className="flex items-start justify-between gap-1">
                        <p className={cn('truncate text-xs font-bold text-ink-900 dark:text-ink-100', !item.read && 'text-brand-600 dark:text-brand-400')}>{item.title}</p>
                        <span className="mt-0.5 shrink-0 text-[9px] text-ink-400 dark:text-ink-500">{timeAgo(item.createdAt)}</span>
                      </div>
                      {item.excerpt && (
                        <p className="mt-0.5 line-clamp-2 break-words text-[10px] leading-relaxed text-ink-500 dark:text-ink-400">{item.excerpt}</p>
                      )}
                    </div>
                    {!item.read && (
                      <span className="absolute right-2 top-1/2 h-1.5 w-1.5 shrink-0 -translate-y-1/2 rounded-full bg-brand-500" />
                    )}
                  </DropdownMenu.Item>
                );
              })
            )}
          </div>

          <div className="flex justify-end border-t border-ink-100 pt-2 dark:border-ink-800">
            <Link
              to={NOTIFICATIONS_TAB_PATH}
              className="flex items-center gap-1 text-[10px] font-bold text-ink-400 hover:text-ink-600 dark:hover:text-ink-300"
            >
              <Settings size={10} /> Notification settings
            </Link>
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );

  return (
    <div className="min-h-screen bg-bg-main font-sans transition-colors duration-300 dark:bg-ink-950">

      {/* Mobile drawer overlay */}
      <div
        className={cn(
          'fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity duration-300 lg:hidden',
          isMobileMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={closeMenu}
      />

      {/* Sidebar (a drawer below 1024px) */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-ink-200/80 bg-white/95 px-4 pb-4 pt-5 backdrop-blur-xl transition-transform duration-300 ease-in-out dark:border-ink-800/80 dark:bg-ink-900/95 lg:translate-x-0',
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Main navigation"
      >
        <div className="flex shrink-0 items-center justify-between px-1">
          <LogoLink to={signedIn ? '/dashboard' : '/'} showText size="md" />
          <div className="flex items-center gap-1 lg:hidden">
            <ThemeToggle />
            <button
              onClick={closeMenu}
              className="cursor-pointer rounded-lg p-2 text-ink-500 transition-colors hover:bg-ink-100 dark:text-ink-400 dark:hover:bg-ink-800"
              aria-label="Close navigation"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <nav className="custom-scrollbar -mx-1 mt-1 flex-1 overflow-y-auto px-1 pb-2">
          <NavGroup label="My founder tools" items={toolItems} pathname={location.pathname} onNavigate={closeMenu} />
          <NavGroup label="Explore" items={exploreItems} pathname={location.pathname} onNavigate={closeMenu} />
          <NavGroup label="Ecosystem" items={ecosystemItems} pathname={location.pathname} onNavigate={closeMenu} />
        </nav>

        {isInstallable && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="btn-primary mt-3 flex w-full shrink-0 cursor-pointer items-center justify-center gap-2 py-2 text-xs"
          >
            <Download size={14} /> Install App
          </button>
        )}

        {!isLoading && !signedIn && (
          <div className="mt-3 shrink-0 rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 to-brand-50 p-4 dark:border-brand-900/50 dark:from-brand-950/40 dark:to-brand-950/20">
            <p className="eyebrow text-[10px]">Your AI edge</p>
            <p className="mt-1.5 text-sm font-bold text-ink-900 dark:text-ink-100">Practice privately. Show up ready.</p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-500 dark:text-ink-400">
              Rehearse with AI investors, then share your business when you choose.
            </p>
            {/* Both come back to this page afterwards (lib/returnTo). */}
            <Link to="/signup" state={{ from: location }} onClick={closeMenu} className="btn-accent mt-3 w-full py-2 text-xs">
              Create free account
            </Link>
            <Link to="/login" state={{ from: location }} onClick={closeMenu} className="mt-2 block text-center text-[11px] font-bold text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200">
              Log in
            </Link>
          </div>
        )}

        {signedIn && (
          <div className="-mx-1 border-t border-ink-200/80 px-1 dark:border-ink-800/80">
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
        <header className="sticky top-0 z-30 border-b border-ink-200/80 bg-white/85 backdrop-blur-xl dark:border-ink-800/80 dark:bg-ink-950/85">
          <div className="flex min-w-0 h-16 items-center gap-3 px-4 md:px-8">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="flex shrink-0 cursor-pointer items-center justify-center rounded-xl border border-ink-200 p-2 text-ink-600 transition-colors hover:bg-ink-100 dark:border-ink-800 dark:text-ink-300 dark:hover:bg-ink-900 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <LogoMark size="xs" className="hidden sm:block lg:hidden" />

            <div className="flex min-w-0 items-baseline gap-2">
              <span className="truncate font-display text-base font-semibold text-ink-950 dark:text-white sm:text-lg">{pageTitle}</span>
              <span className="hidden text-ink-300 dark:text-ink-700 md:inline">/</span>
              <span className="hidden truncate text-xs font-medium text-ink-400 md:inline">{pageArea}</span>
            </div>

            <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2">
              {searchesPitches && <form onSubmit={submitSearch} className="relative hidden w-56 md:block xl:w-72" role="search">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 dark:text-ink-500" size={15} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search your pitches..."
                  aria-label="Search your pitches"
                  className="input-field py-2 pl-9 text-sm"
                />
              </form>}

              <div className="hidden md:block"><ThemeToggle /></div>
              {notificationBell}

              {signedIn && billingLoaded && (
                <Link
                  to={isPaid ? SUBSCRIPTION_TAB_PATH : PRICING_PATH}
                  className={cn(
                    'hidden items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors xl:inline-flex',
                    isPaid
                      ? 'bg-ink-100 text-ink-700 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-200 dark:hover:bg-ink-700'
                      : 'text-white gradient-brand hover:opacity-95',
                  )}
                >
                  {isPaid ? <ShieldCheck size={14} /> : <Sparkles size={14} />}
                  {isPaid ? 'View plan' : 'Upgrade'}
                </Link>
              )}

              {!isLoading && !signedIn && (
                <Link to="/login" state={{ from: location }} className="btn-ghost hidden px-3 py-2 text-xs sm:inline-flex">Log in</Link>
              )}

              {SURFACE_VISIBILITY.businessWorkspace && <Link to={showcasePath} className="btn-accent px-3 py-2 text-xs sm:px-4">
                <Rocket size={14} className="hidden sm:block" />
                <span className="hidden sm:inline">Showcase business</span>
                <span className="sm:hidden">Showcase</span>
              </Link>}
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
          {/* Pages load on demand; this boundary keeps the sidebar and header
              on screen while the next page's code downloads. */}
          <React.Suspense
            fallback={
              <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading">
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-ink-200 border-t-brand-500 dark:border-ink-800 dark:border-t-brand-400" />
              </div>
            }
          >
            <Outlet />
          </React.Suspense>
        </main>

        <footer className="border-t border-ink-200/70 px-4 pb-24 pt-5 text-[11px] text-ink-400 dark:border-ink-800/70 dark:text-ink-600 md:px-8 lg:pb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>© {new Date().getFullYear()} PitchNest · Practise privately, share intentionally.</span>
            <nav className="flex flex-wrap gap-4" aria-label="Footer">
              <Link to="/pricing" className="hover:text-ink-600 dark:hover:text-ink-300">Pricing</Link>
              <Link to="/privacy" className="hover:text-ink-600 dark:hover:text-ink-300">Privacy</Link>
              <Link to="/terms" className="hover:text-ink-600 dark:hover:text-ink-300">Terms</Link>
              <Link to="/refunds" className="hover:text-ink-600 dark:hover:text-ink-300">Refunds</Link>
              <Link to="/support" className="hover:text-ink-600 dark:hover:text-ink-300">Support</Link>
            </nav>
          </div>
        </footer>
      </div>

      {/* Phone tab bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-ink-200 bg-white/95 px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl dark:border-ink-800 dark:bg-ink-950/95 lg:hidden"
        aria-label="Quick navigation"
      >
        {mobileTabs.map((tab) => {
          const active = isActivePath(location.pathname, tab.path);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.path}
              to={tab.path}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex min-w-[56px] flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors',
                active ? 'text-ink-950 dark:text-white' : 'text-ink-400 dark:text-ink-500',
              )}
            >
              {active && <span className="absolute -top-1.5 h-1 w-8 rounded-full bg-accent-strong dark:bg-accent" />}
              <Icon size={20} strokeWidth={active ? 2.3 : 2} />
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
