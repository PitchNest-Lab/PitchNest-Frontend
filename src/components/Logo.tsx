import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';

/**
 * The PitchNest logo. The artwork is fixed: never redraw, recolour or crop it.
 *
 *   mark   /icon.svg  the circle and "P" mark. Used beside the wordmark and
 *                     anywhere the logo is smaller than 48px, where the
 *                     lettering inside the badge would be unreadable.
 *   badge  /logo.png  the full badge with "PITCHNEST" inside. Used alone, at
 *                     48px and up (auth, verification, empty app states).
 *
 * Both files are the original approved artwork. docs/DESIGN_SYSTEM.md, "Logo".
 */

const SIZES = {
  xs: 'w-7 h-7',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-12 h-12',
  xl: 'w-16 h-16',
} as const;

type LogoSize = keyof typeof SIZES;

type LogoMarkProps = {
  size?: LogoSize;
  /** 'badge' shows the full lettered badge (only at lg and xl). */
  variant?: 'mark' | 'badge';
  className?: string;
};

export function LogoMark({ size = 'md', variant = 'mark', className }: LogoMarkProps) {
  return (
    <img
      src={variant === 'badge' ? '/logo.png' : '/icon.svg'}
      alt="PitchNest"
      width={64}
      height={64}
      className={cn(SIZES[size], 'shrink-0 rounded-full object-cover', className)}
    />
  );
}

type LogoProps = Omit<LogoMarkProps, 'variant'> & {
  showText?: boolean;
  textClassName?: string;
  className?: string;
};

export function Logo({ size = 'md', showText = false, className, textClassName }: LogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      {showText && (
        <span
          className={cn(
            'font-display font-semibold tracking-[-0.03em] text-ink-950 dark:text-ink-50',
            size === 'xs' && 'text-[15px]',
            size === 'sm' && 'text-base',
            size === 'md' && 'text-lg',
            size === 'lg' && 'text-xl',
            size === 'xl' && 'text-2xl',
            textClassName,
          )}
        >
          PitchNest
        </span>
      )}
    </div>
  );
}

type LogoLinkProps = LogoProps & {
  to?: string;
};

export function LogoLink({ to = '/', ...props }: LogoLinkProps) {
  return (
    <Link to={to} className="w-fit rounded-lg transition-opacity hover:opacity-90" aria-label="PitchNest home">
      <Logo {...props} />
    </Link>
  );
}
