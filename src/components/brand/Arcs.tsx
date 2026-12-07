import React from 'react';
import { cn } from '../../lib/utils';

/**
 * The Arc: PitchNest's signature visual element.
 *
 * Concentric arcs rising from a stage line. They echo the curves in the
 * logo's mark and stand for a voice carrying out into a room, and for the
 * path from preparation to opportunity. Three uses, one shape:
 *
 *   ArcField   decorative backdrop (landing, auth, empty states)
 *   ScoreArc   a 0–100 score as a half-circle gauge (reports, dashboard)
 *   VoiceArcs  who is speaking in the rehearsal room, driven by real audio
 *
 * See docs/DESIGN_SYSTEM.md, "Signature element".
 */

type ArcTone = 'spot' | 'brand' | 'ink' | 'light';

const STROKE: Record<ArcTone, string> = {
  spot: 'stroke-spot-400',
  brand: 'stroke-brand-500 dark:stroke-brand-400',
  ink: 'stroke-ink-300 dark:stroke-ink-700',
  light: 'stroke-white',
};

/** Points of a half-circle opening upward, centred on (cx, cy). */
function halfArc(cx: number, cy: number, r: number) {
  return `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
}

type ArcFieldProps = {
  /** How many arcs. */
  rings?: number;
  tone?: ArcTone;
  /** Draw the arcs in once when they mount. */
  draw?: boolean;
  /** Emphasise the innermost arc in the spotlight colour. */
  spotlight?: boolean;
  className?: string;
};

/** Decorative concentric arcs. Always aria-hidden: it carries no meaning. */
export function ArcField({ rings = 6, tone = 'ink', draw = false, spotlight = true, className }: ArcFieldProps) {
  const size = 400;
  const cx = size / 2;
  const cy = size / 2;
  const step = (size / 2 - 8) / rings;
  return (
    <svg
      viewBox={`0 0 ${size} ${size / 2 + 2}`}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn('pointer-events-none select-none', className)}
    >
      {Array.from({ length: rings }, (_, i) => {
        const r = step * (i + 1);
        const length = Math.PI * r;
        const inner = i === 0 && spotlight;
        return (
          <path
            key={i}
            d={halfArc(cx, cy, r)}
            strokeWidth={inner ? 2.5 : 1.25}
            strokeLinecap="round"
            className={cn(inner ? STROKE.spot : STROKE[tone], draw && 'animate-arc-draw')}
            style={{
              opacity: inner ? 1 : Math.max(0.18, 0.75 - i * (0.55 / rings)),
              ...(draw ? ({ '--arc-length': length, animationDelay: `${i * 90}ms` } as React.CSSProperties) : null),
            }}
          />
        );
      })}
    </svg>
  );
}

type ScoreBand = 'strong' | 'steady' | 'early' | 'none';

/** Shared score banding so every gauge and chip reads a score the same way. */
export function scoreBand(value: number | null | undefined): ScoreBand {
  if (value == null || Number.isNaN(value)) return 'none';
  if (value >= 70) return 'strong';
  if (value >= 50) return 'steady';
  return 'early';
}

const BAND_STROKE: Record<ScoreBand, string> = {
  strong: 'stroke-positive-500 dark:stroke-positive-400',
  steady: 'stroke-spot-500 dark:stroke-spot-400',
  early: 'stroke-clay-500 dark:stroke-clay-400',
  none: 'stroke-ink-300 dark:stroke-ink-700',
};

type ScoreArcProps = {
  /** 0–100, or null when there is no score (never invent one). */
  value: number | null | undefined;
  /** Visible label under the number, e.g. "Pitch performance". */
  label?: string;
  /** Overrides the band colour (e.g. 'brand' for a neutral read). */
  tone?: 'band' | 'brand' | 'spot';
  size?: 'sm' | 'md' | 'lg';
  /** Text shown in place of the number when value is null. */
  emptyText?: string;
  /** Hide from assistive tech when nearby text already states the score. */
  decorative?: boolean;
  className?: string;
};

const SCORE_SIZES = {
  sm: { w: 96, stroke: 7, num: 'text-2xl', label: 'text-[10px]' },
  md: { w: 148, stroke: 9, num: 'text-4xl', label: 'text-[11px]' },
  lg: { w: 200, stroke: 11, num: 'text-5xl', label: 'text-xs' },
} as const;

/** A score out of 100 as a half-circle gauge with the number set inside. */
export function ScoreArc({ value, label, tone = 'band', size = 'md', emptyText = 'N/A', decorative = false, className }: ScoreArcProps) {
  const dims = SCORE_SIZES[size];
  const r = (dims.w - dims.stroke) / 2;
  const cx = dims.w / 2;
  const cy = dims.w / 2;
  const length = Math.PI * r;
  const has = value != null && !Number.isNaN(value);
  const clamped = has ? Math.max(0, Math.min(100, value as number)) : 0;
  const stroke =
    tone === 'brand' ? 'stroke-brand-500 dark:stroke-brand-400' :
    tone === 'spot' ? 'stroke-spot-400' :
    BAND_STROKE[scoreBand(has ? clamped : null)];

  return (
    <div
      className={cn('relative inline-flex flex-col items-center', className)}
      {...(decorative
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': has ? `${label ? `${label}: ` : ''}${Math.round(clamped)} out of 100` : `${label ? `${label}: ` : ''}no score` })}
    >
      <div className="relative" style={{ width: dims.w }}>
        <svg width={dims.w} height={dims.w / 2 + dims.stroke / 2} viewBox={`0 0 ${dims.w} ${dims.w / 2 + dims.stroke / 2}`} fill="none" aria-hidden="true" className="block">
          <path d={halfArc(cx, cy, r)} strokeWidth={dims.stroke} strokeLinecap="round" className="stroke-ink-100 dark:stroke-ink-800" />
          {has && clamped > 0 && (
            <path
              d={halfArc(cx, cy, r)}
              strokeWidth={dims.stroke}
              strokeLinecap="round"
              className={cn(stroke, 'transition-[stroke-dashoffset] duration-700 ease-[var(--ease-stage)]')}
              strokeDasharray={length}
              strokeDashoffset={length * (1 - clamped / 100)}
            />
          )}
        </svg>
        <span
          aria-hidden="true"
          className={cn('tabular absolute inset-x-0 bottom-0 text-center font-display font-semibold leading-none tracking-tight text-ink-950 dark:text-ink-50', dims.num)}
        >
          {has ? Math.round(clamped) : emptyText}
        </span>
      </div>
      {label && (
        <span aria-hidden="true" className={cn('mt-2 text-center font-semibold uppercase tracking-[0.12em] text-ink-500 dark:text-ink-400', dims.label)}>{label}</span>
      )}
    </div>
  );
}

export type VoiceState = 'idle' | 'connecting' | 'listening' | 'speaking' | 'thinking' | 'muted' | 'offline';

type VoiceArcsProps = {
  state: VoiceState;
  /**
   * Live loudness 0–1 from the actual audio stream. Omit when no level is
   * available: the arcs then show the state only, never an invented waveform.
   */
  level?: number;
  /** spot for the founder's own voice, brand for investors (default). */
  tone?: 'brand' | 'spot' | 'light';
  className?: string;
  children?: React.ReactNode;
};

/**
 * Arcs above an avatar that show whose voice is in the room. Speaking with a
 * level: arcs open with the real loudness. Listening or connecting: a slow
 * breath. Thinking: the inner arc only. Muted or offline: arcs hidden.
 */
export function VoiceArcs({ state, level, tone = 'brand', className, children }: VoiceArcsProps) {
  const color = tone === 'spot' ? 'stroke-spot-400' : tone === 'light' ? 'stroke-white' : 'stroke-brand-400';
  const live = state === 'speaking';
  const amp = live ? Math.max(0.15, Math.min(1, level ?? 0.55)) : 0;
  const visible = state !== 'muted' && state !== 'offline' && state !== 'idle';
  const rings = [0, 1, 2];

  return (
    <div className={cn('relative inline-flex items-end justify-center', className)}>
      <svg
        viewBox="0 0 120 64"
        fill="none"
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -top-[46%] left-1/2 w-[150%] max-w-none -translate-x-1/2 transition-opacity duration-300',
          visible ? 'opacity-100' : 'opacity-0',
          (state === 'listening' || state === 'connecting') && 'animate-arc-breathe',
        )}
      >
        {rings.map((i) => {
          const r = 26 + i * 12;
          const shown = state === 'thinking' ? i === 0 : true;
          const opacity = live ? Math.max(0, amp - i * 0.28) + 0.12 : 0.55 - i * 0.15;
          return (
            <path
              key={i}
              d={halfArc(60, 62, r)}
              strokeWidth={i === 0 ? 3 : 2}
              strokeLinecap="round"
              className={cn(color, 'transition-[opacity] duration-150')}
              style={{ opacity: shown ? opacity : 0 }}
            />
          );
        })}
      </svg>
      {children}
    </div>
  );
}
