import { cn } from '../../lib/utils';

/**
 * How AI investors are represented everywhere: the rehearsal room, reports,
 * replays and marketing previews. One identity per investor (a colour pair
 * and an initial) so founders can tell who is speaking at a glance, without
 * photos that would imply real people.
 *
 * The panel is Marcus, Sarah and Chen; the coach is Riley. The other names are
 * kept for older sessions whose transcripts mention them.
 */

type Tone = { from: string; to: string; ring: string; text: string; soft: string };

const TONES: Record<string, Tone> = {
  marcus: { from: '#15805c', to: '#0b392b', ring: 'ring-brand-400', text: 'text-brand-700 dark:text-brand-300', soft: 'bg-brand-50 dark:bg-brand-500/10' },
  sarah: { from: '#f5b03a', to: '#9a5d10', ring: 'ring-spot-400', text: 'text-spot-700 dark:text-spot-300', soft: 'bg-spot-50 dark:bg-spot-400/10' },
  chen: { from: '#7487ba', to: '#283047', ring: 'ring-dusk-400', text: 'text-dusk-600 dark:text-dusk-300', soft: 'bg-dusk-50 dark:bg-dusk-400/10' },
  riley: { from: '#f5b03a', to: '#0d573f', ring: 'ring-spot-400', text: 'text-spot-700 dark:text-spot-300', soft: 'bg-spot-50 dark:bg-spot-400/10' },
  elena: { from: '#e3735b', to: '#62251b', ring: 'ring-clay-400', text: 'text-clay-700 dark:text-clay-300', soft: 'bg-clay-50 dark:bg-clay-400/10' },
  david: { from: '#a29e95', to: '#2a2a28', ring: 'ring-ink-400', text: 'text-ink-700 dark:text-ink-300', soft: 'bg-ink-100 dark:bg-ink-800' },
  james: { from: '#3fa57d', to: '#191e2d', ring: 'ring-brand-400', text: 'text-brand-700 dark:text-brand-300', soft: 'bg-brand-50 dark:bg-brand-500/10' },
  taylor: { from: '#9baad1', to: '#39466b', ring: 'ring-dusk-400', text: 'text-dusk-600 dark:text-dusk-300', soft: 'bg-dusk-50 dark:bg-dusk-400/10' },
};

const FALLBACK: Tone = { from: '#737069', to: '#1a1a19', ring: 'ring-ink-400', text: 'text-ink-700 dark:text-ink-300', soft: 'bg-ink-100 dark:bg-ink-800' };

export function investorTone(name: string | null | undefined): Tone {
  const normalized = (name ?? '').toLowerCase();
  const key = Object.keys(TONES).find((candidate) => normalized.includes(candidate));
  return key ? TONES[key] : FALLBACK;
}

export function investorInitials(name: string | null | undefined) {
  return (
    (name ?? '')
      .split(/\s+/)
      .map((part) => part.replace(/[^a-z]/gi, '').charAt(0))
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'AI'
  );
}

/**
 * The avatar as an image URL, for places that need an <img> (and for the
 * rehearsal room, which already renders one). The arc in the corner is the
 * brand motif; it carries no meaning of its own.
 */
export function investorAvatarDataUrl(name: string): string {
  const { from, to } = investorTone(name);
  const initials = investorInitials(name);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="160" height="160" rx="80" fill="url(#g)"/><path d="M28 150a52 52 0 0 1 104 0" fill="none" stroke="white" stroke-opacity=".22" stroke-width="5"/><path d="M48 150a32 32 0 0 1 64 0" fill="none" stroke="white" stroke-opacity=".16" stroke-width="5"/><text x="80" y="94" text-anchor="middle" font-family="'Bricolage Grotesque',Figtree,Arial,sans-serif" font-size="52" font-weight="600" fill="white">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const AVATAR_SIZES = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-xl',
  xl: 'h-24 w-24 text-3xl',
} as const;

type InvestorAvatarProps = {
  name: string;
  size?: keyof typeof AVATAR_SIZES;
  /** Shows the investor's ring, e.g. while they are speaking. */
  active?: boolean;
  /** Greys the avatar out (a panelist who has left the deal). */
  muted?: boolean;
  className?: string;
};

export function InvestorAvatar({ name, size = 'md', active, muted, className }: InvestorAvatarProps) {
  const tone = investorTone(name);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full font-display font-semibold text-white transition-[box-shadow,filter] duration-300',
        AVATAR_SIZES[size],
        active && cn('ring-2 ring-offset-2 ring-offset-white dark:ring-offset-ink-950', tone.ring),
        muted && 'grayscale opacity-60',
        className,
      )}
      style={{ backgroundImage: `linear-gradient(135deg, ${tone.from}, ${tone.to})` }}
    >
      {investorInitials(name)}
    </span>
  );
}
