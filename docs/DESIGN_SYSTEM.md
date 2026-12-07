# PitchNest design system ("Spotlight")

This is the reference for anyone changing the PitchNest website or app, human or AI agent.
Read it before adding a page or a component. The source of truth for values is
`src/index.css` (tokens and component classes) and `src/components/brand/` (signature
components). If this document and the code disagree, the code wins; then fix this document.

## 1. Brand idea

PitchNest is the investor rehearsal room for founders. The identity is built on the
**stage**: a founder steps into the light, faces the room, and leaves more confident.

- **Paper** (warm off-white) is the everyday working surface. Light mode is the default.
- **Stage ink** (near-black) is the rehearsal room and the brand's dark moments.
- **Spotlight** (marigold) is the signature accent: where the light falls.
- **Pine** (deep evergreen) is the interactive colour: buttons, links, selection, readiness.

Personality: premium, confident, welcoming, quiet. No neon, no purple-blue "AI" gradients,
no glass panels, no emoji, no decorative statistics.

## 2. Logo

The logo artwork is fixed. Never redraw, recolour, crop or put effects on it.

| Asset | Use |
|---|---|
| `public/icon.svg` | The circle and "P" mark. Beside the wordmark, and anywhere below 48px. |
| `public/logo.png` | The full badge with "PITCHNEST" lettering. Alone, at 48px and above. |

Use the `Logo`, `LogoMark` and `LogoLink` components (`src/components/Logo.tsx`); don't use
`<img src="/logo.png">` directly. The wordmark beside the mark is "PitchNest" set in the
display face, semibold, tight tracking. Leave clear space of at least half the mark's width
around it. The mark works on paper, white and stage ink without changes.

## 3. Colour

Tailwind's default palettes are switched off (`--color-*: initial` in `src/index.css`), so
`bg-sky-500` or `text-slate-600` produce nothing. Use only these scales:

| Scale | Role | Key steps |
|---|---|---|
| `ink` | Neutrals. 50 = warm paper, 950 = stage ink | text 900 / 600 (secondary) / 500 (meta); borders 200; dark surfaces 900, 950 |
| `brand` | Pine. Interactive: primary buttons, links, focus, selected states | 600 button, 700 link text, 50 selected tint; dark mode 400 |
| `spot` | Marigold spotlight. Signature accent, highlights, one key CTA per view | 400 fill (with ink-950 text), 700 text on paper, 300 text on dark |
| `positive` | Success and readiness. Alias of `brand` on purpose | same steps as brand |
| `clay` | Errors, risk, destructive actions | 600 button, 700 text, 50 tint |
| `dusk` | Quiet categorical blue-grey, for a third series or category | 500 |

Surfaces: `bg-bg-main` (page, `#faf9f6`), `bg-white` (cards), `dark:bg-ink-950` (page),
`dark:bg-ink-900` (cards). Legacy names `accent`, `accent-soft`, `accent-ink`, `accent-text`
still work and point at the spotlight.

Contrast (WCAG AA, checked): ink-900 and ink-600 on paper; ink-500 on paper (4.7:1) for
small meta text; white on brand-600; ink-950 on spot-400; white on clay-600. In dark mode
use ink-400 or lighter for body text; ink-500 is for large or non-essential text only.

Score colours come from one helper, `scoreBand()` in `src/components/brand/Arcs.tsx`:
70+ positive, 50–69 spot, below 50 clay. Don't invent other thresholds.

Mode colours (`MODE_BADGE_CLASSES`, `src/lib/sessionMode.ts`): Panel pine, Coach spot,
Solo ink.

## 4. Typography

| Family | Use |
|---|---|
| **Bricolage Grotesque** (500–700) | Headings, numbers, the wordmark (`font-display`; all `h1`–`h6` by default) |
| **Figtree** (400–700) | Everything else (`font-sans`, the body default) |

Both load from Google Fonts in `index.html` (allowed by the CSP). Scale:

- Page hero: `text-4xl sm:text-6xl lg:text-[4.25rem]`, `leading-[1.02]`, `tracking-[-0.035em]`
- Section heading: the `.section-heading` class
- Page title in the app: `font-display text-3xl sm:text-4xl tracking-[-0.03em]`
- Card title: `text-base font-semibold` or `text-lg font-semibold`
- Body: `text-base` (marketing) or `text-sm` (app), `leading-relaxed`
- Eyebrow: the `.eyebrow` class (11px, uppercase, spotlight text). One per section at most.
- Minimum size: 10px, and only for badges. Numbers that change (timers, scores, prices) use
  the `.tabular` class.

Use `font-semibold` for emphasis; avoid `font-extrabold`/`font-black` (the display face is
loaded up to 700).

## 5. Space, radius, elevation

- Spacing follows Tailwind's 4px scale. Page gutters: `px-4 sm:px-6` (marketing),
  `px-4 md:px-8` (app). Section rhythm on marketing pages: `py-20 lg:py-28`.
- Radius tokens are tightened in `@theme`: `rounded-xl` 10px (controls), `rounded-2xl`
  14px (cards), `rounded-3xl` 18px (large stage panels). Avoid `rounded-full` on buttons;
  keep it for avatars, dots and small badges.
- Shadows are warm and quiet: `shadow-xs` on cards, `shadow-md`/`shadow-lg` for popovers,
  `shadow-xl` for dialogs. Prefer a 1px `ink-200` border over a shadow.

## 6. Component classes (`src/index.css`)

| Class | Use |
|---|---|
| `.btn-primary` | The main action in an area (pine) |
| `.btn-accent` | The single spotlight action on a page (marigold, ink text) |
| `.btn-secondary` | Quiet alternative (white, bordered) |
| `.btn-ghost` | Tertiary text action |
| `.btn-danger` | Destructive; always behind a confirmation |
| `.card`, `.card-hover` | White surface, 1px border, 14px radius |
| `.input-field` | Every text input, select and textarea. `aria-invalid="true"` turns it red |
| `.chip` | Small neutral label |
| `.eyebrow`, `.section-heading`, `.section-subheading` | Marketing section headers |
| `.stage` | The dark rehearsal surface with the spotlight wash (dark in both themes) |
| `.gradient-mesh` | Very faint spotlight/pine wash behind a hero |
| `.custom-scrollbar` | Thin scrollbars in panels |

Settings pages reuse these through `primaryButton`/`secondaryButton`/`accentButton`
in `src/pages/settings/shared.tsx`.

## 7. Signature element: the Arc

Concentric arcs rising from a stage line. They echo the curves in the logo mark and stand
for a voice carrying into a room and the path from preparation to opportunity.
`src/components/brand/Arcs.tsx` provides three components:

| Component | Use | Rule |
|---|---|---|
| `ArcField` | Decorative backdrop (hero, auth panel, final CTA, empty states, 404) | Always `aria-hidden`. One per view. Low opacity. |
| `ScoreArc` | A 0–100 score as a half-circle gauge | Only for real stored scores; `null` shows "N/A". Use `decorative` when nearby text already states the score. |
| `VoiceArcs` | Who is speaking in the rehearsal room | Driven by real state. Pass `level` only from a real audio measurement; never animate a fake waveform. |

The small three-arc glyph (landing list bullets, `VoiceWaveform` in the room) is the same
motif at icon size.

## 8. Investors

`src/components/brand/Investor.tsx` gives every AI investor one identity: a colour pair and
initials, never a photo (photos would imply real people). Marcus is pine, Sarah marigold,
Chen dusk, Riley (coach) marigold to pine. Use `InvestorAvatar`, `investorTone()` (for name
colours in transcripts) and `investorAvatarDataUrl()` (when an `<img>` is required). The
report's `InvestorAvatar` primitive delegates to it.

## 9. Themes

- Light is the default. Users can choose Light, Dark or System in Settings → Appearance;
  the choice is stored in `localStorage.theme` and applied before first paint by
  `public/theme-init.js` (a file, because the CSP forbids inline scripts).
- Dark mode is designed, not inverted: stage-ink surfaces, warm-white text, pine buttons
  lifted to `brand-500`, spotlight focus rings.
- **The rehearsal room is always a stage.** `LivePitchRoom` puts `dark` and `.stage` on its
  root, so every `dark:` style applies there whatever the app theme is. This is deliberate:
  the room is a focused environment, like a stage or a cinema.

## 10. Layout patterns

- **Marketing pages** (landing, pricing for visitors, legal): `SiteHeader` + `SiteFooter`
  (`src/components/marketing/SiteChrome.tsx`), content in `max-w-6xl`.
- **Auth screens**: `AuthShell` (`src/components/auth/AuthShell.tsx`), the form on paper
  left, the brand stage right (hidden on phones). `AuthHeading`, `AuthDivider` and the
  `authLabel`/`authError`/`authAlert`/`authLink` class strings keep forms consistent.
  Labels are always visible.
- **App pages**: inside `AppLayout`, which provides the sidebar, the always-visible
  "New rehearsal" action, the top bar and the phone tab bar. Pages own their width
  (`max-w-6xl mx-auto` for most).
- **Setup**: numbered `SetupSection` cards with a sticky summary aside.

## 11. Responsive rules

- Design at 390px first for the app; check 820px (tablet) and 1440px.
- No horizontal page scroll at any width (the screenshot harness reports overflow).
- Touch targets are at least 44px in the rehearsal room and the phone tab bars.
- Two-column layouts collapse to one below `lg`; sticky asides become normal flow.

## 12. Accessibility

- Visible focus everywhere: a 2px pine outline (spotlight in dark), via `:focus-visible`.
- Every input has a visible `<label>` (or `aria-label` when the design truly has no room).
- Icon-only buttons need `aria-label`; toggles use `aria-pressed`; current nav items use
  `aria-current="page"`.
- The rehearsal room announces who has the floor in a polite live region, and the
  transcript is a polite live region (additions only).
- Reduced motion: `@media (prefers-reduced-motion: reduce)` stops animation and transitions
  except loading spinners, and `SectionReveal` renders content immediately.
- Destructive actions need a confirmation (End session takes two taps).

## 13. Motion

Short and purposeful: 150–300ms for controls, about 500ms for section reveals, using the
`--ease-stage` curve (`cubic-bezier(0.22, 1, 0.36, 1)`). Nothing animates continuously
except real activity (a speaking voice, a loading spinner, a live dot).

## 14. Rules for future work

1. Use tokens only. If a colour you need does not exist, add a step to a scale in
   `src/index.css` and document it here; never hard-code hex in components (SVG fills may
   use `var(--color-…)`).
2. Reuse the component classes and brand components before writing new styles.
3. Show only real data. No sample numbers in the product, no "coming soon" filler cards,
   no stats that are not backed by the API. Marketing illustrations carry an "Example" tag
   and are `aria-hidden`.
4. Keep presentation separate from session, voice, billing and evaluation logic. A design
   change should not need a change in those.
5. Check the page at 390px and 1440px, light and dark, before you call it done.
6. Merging a branch that started before the redesign: run
   `node scripts/migrate-palette-tokens.mjs src` on that branch first. It renames old
   palette classes (`sky-500` → `brand-500`, `slate-700` → `ink-700`, `rose-*` → `clay-*`,
   `amber-*` → `spot-*`, `emerald-*` → `positive-*`, `violet-*` → `dusk-*`) and changes
   nothing else, which removes most class-name conflicts.
