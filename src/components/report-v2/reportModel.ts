// Presentation helpers for the Evaluation V2 report. Nothing here computes or
// adjusts a score: every number shown comes from the stored assessment, and a
// value the assessment did not produce stays "not available" (never 0).
import { MODE_LABELS } from '../../lib/sessionMode';

export type Row = Record<string, any>;
export type Exchange = Row & { id: string | number; ordinal?: number; kind?: string; result?: Row };

export const asObject = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
export const asArray = (value: unknown): any[] => Array.isArray(value) ? value : [];
export const safeText = (value: unknown): string => typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
export const scoreValue = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
export const listOfText = (value: unknown): string[] => asArray(value)
  .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  .map((item) => item.trim());

export function uniqueText(items: string[]): string[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** snake_case codes read as words; values a person typed stay as they are. */
export function humanize(value: unknown): string {
  const text = safeText(value).trim();
  if (!text) return '';
  if (/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/u.test(text)) {
    const spaced = text.replace(/[_-]+/gu, ' ');
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
  }
  return text;
}

export function excerpt(text: string, max: number): string {
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:.\s]+$/u, '')}…`;
}

// ── Assessment status and mode ──────────────────────────────────────────────

export type ReportStatus = 'pending' | 'processing' | 'complete' | 'partial' | 'failed' | 'insufficient_evidence' | 'unknown';
const STATUSES: ReportStatus[] = ['pending', 'processing', 'complete', 'partial', 'failed', 'insufficient_evidence'];

export function reportStatus(value: unknown): ReportStatus {
  const text = safeText(value);
  return (STATUSES as string[]).includes(text) ? text as ReportStatus : 'unknown';
}

export const STATUS_LABELS: Record<ReportStatus, string> = {
  pending: 'Analysing',
  processing: 'Analysing',
  complete: 'Complete',
  partial: 'Partly complete',
  failed: 'Analysis didn’t finish',
  insufficient_evidence: 'Not enough to assess',
  unknown: 'Unavailable',
};

export type ReportMode = 'panel' | 'coach' | 'solo';

export function reportMode(...candidates: unknown[]): ReportMode {
  for (const candidate of candidates) {
    const text = safeText(candidate).toLowerCase();
    if (text === 'panel' || text === 'coach' || text === 'solo') return text;
  }
  return 'panel';
}

export const modeLabel = (mode: ReportMode): string => MODE_LABELS[mode];

// ── Exchanges ───────────────────────────────────────────────────────────────

/** Kinds that are a question or prompt someone asked (not the opening pitch, not a retry). */
export const QUESTION_KINDS = new Set(['question', 'follow_up', 'clarification', 'challenge', 'coach_prompt']);
export const isPresentation = (exchange: Exchange) => exchange.kind === 'presentation_segment';
export const isRetry = (exchange: Exchange) => exchange.kind === 'retry';
export const isLocked = (exchange: Exchange) => exchange.contentLocked === true;
export const resultOf = (exchange: Exchange): Row => asObject(exchange.result);
export const detailsOf = (exchange: Exchange): Row => asObject(resultOf(exchange).details);
export const evaluationStatus = (exchange: Exchange): string => safeText(resultOf(exchange).status);
export const isEvaluated = (exchange: Exchange) => evaluationStatus(exchange) === 'evaluated';

export function exchangeId(exchange: Exchange): string {
  return String(exchange.id);
}

export function byOrdinal(a: Exchange, b: Exchange): number {
  return Number(a.ordinal ?? 0) - Number(b.ordinal ?? 0);
}

/** Stored Answer Performance score, or null when the answer was not scored. */
export function answerScore(exchange: Exchange): number | null {
  const result = resultOf(exchange);
  const detail = asObject(detailsOf(exchange).answerPerformance);
  const status = safeText(result.answerStatus ?? detail.state);
  if (status === 'not_answered' || status === 'insufficient_evidence' || !isEvaluated(exchange)) return null;
  if (detail.state && detail.state !== 'rated') return null;
  return scoreValue(result.answerPerformance) ?? scoreValue(detail.score);
}

export function businessState(exchange: Exchange): string {
  return safeText(asObject(detailsOf(exchange).businessEvidence).state || asObject(resultOf(exchange).businessEvidence).state);
}

/** Stored Business Evidence score, or null when it was not rated. */
export function businessScore(exchange: Exchange): number | null {
  if (!isEvaluated(exchange) || businessState(exchange) !== 'rated') return null;
  return scoreValue(asObject(detailsOf(exchange).businessEvidence).score) ?? scoreValue(asObject(resultOf(exchange).businessEvidence).score);
}

export function presentationNumbers(exchanges: Exchange[]): Map<string, { index: number; count: number }> {
  const segments = exchanges.filter(isPresentation).sort(byOrdinal);
  return new Map(segments.map((segment, index) => [exchangeId(segment), { index: index + 1, count: segments.length }]));
}

/** The name shown for a unit: the investor, or a meaningful presentation label. Never a blank or "Practice prompt". */
export function exchangeTitle(exchange: Exchange, mode: ReportMode, numbering?: { index: number; count: number }): string {
  if (isPresentation(exchange)) {
    if (mode === 'solo') return numbering && numbering.count > 1 ? `Presentation section ${numbering.index}` : 'Your presentation';
    if (!numbering || numbering.index === 1) return 'Opening presentation';
    return `Presentation, part ${numbering.index}`;
  }
  if (exchange.kind === 'coach_prompt' || isRetry(exchange)) return safeText(exchange.investor) || 'Riley';
  return safeText(exchange.investor) || 'Panel';
}

export function kindTag(exchange: Exchange): string {
  switch (exchange.kind) {
    case 'follow_up': return 'Follow-up';
    case 'challenge': return 'Challenge';
    case 'clarification': return 'Clarification';
    case 'retry': return 'Retry';
    default: return '';
  }
}

/** A short name for buttons that open an answer, e.g. "Sarah’s question". */
export function exchangeLinkLabel(exchange: Exchange, mode: ReportMode, numbering?: { index: number; count: number }): string {
  const title = exchangeTitle(exchange, mode, numbering);
  if (isPresentation(exchange)) return title;
  if (exchange.kind === 'coach_prompt') return 'Riley’s prompt';
  const noun = exchange.kind === 'follow_up' ? 'follow-up' : exchange.kind === 'challenge' ? 'challenge' : 'question';
  return title === 'Panel' ? `Panel ${noun}` : `${title}’s ${noun}`;
}

export const STRUCTURAL_SHORT: Record<string, string> = {
  no_response: 'No answer captured',
  interrupted_by_ai: 'Interrupted',
  cut_by_timer: 'Cut off by the timer',
  session_ended: 'Session ended',
  stt_unavailable: 'Speech not captured',
  stt_unclear: 'Speech unclear',
  not_assessed: 'Not assessed',
};

export const STRUCTURAL_NOTES: Record<string, string> = {
  no_response: 'No answer was captured for this question.',
  interrupted_by_ai: 'The panel interrupted this answer.',
  cut_by_timer: 'This answer was cut off when time ran out. That is not counted as a weak answer.',
  session_ended: 'The session ended before this answer finished.',
  stt_unavailable: 'Speech recognition was not available for this answer.',
  stt_unclear: 'The speech in this answer was not clear enough to assess.',
};

const UNANSWERED_STRUCTURAL = new Set(['no_response', 'cut_by_timer', 'interrupted_by_ai', 'session_ended', 'stt_unavailable', 'stt_unclear']);

export function isUnanswered(exchange: Exchange): boolean {
  const answerStatus = safeText(resultOf(exchange).answerStatus);
  return answerStatus === 'not_answered' || answerStatus === 'deflected' || UNANSWERED_STRUCTURAL.has(safeText(exchange.structuralStatus));
}

/** Status text for a list row when no score is shown; readable without colour. */
export function unscoredStatus(exchange: Exchange, assessment: ReportStatus): string {
  const status = evaluationStatus(exchange);
  if (status === 'failed') return assessment === 'partial' ? 'Not reviewed yet' : 'Not reviewed';
  if (status === 'pending' || status === '') return assessment === 'pending' || assessment === 'processing' ? 'Being reviewed' : 'Not reviewed';
  if (status === 'not_assessed') return STRUCTURAL_SHORT[safeText(exchange.structuralStatus)] ?? 'Not assessed';
  const answerStatus = safeText(resultOf(exchange).answerStatus);
  if (answerStatus === 'not_answered') return 'Not answered';
  return 'Not scored';
}

// ── Coverage counts ("3 of 4 questions reviewed") ──────────────────────────

/**
 * Counts for "N of M reviewed" copy. Denominators are the units that could be
 * assessed (result status other than not_assessed); unratable turns such as a
 * question with no answer are counted separately. Opening-presentation
 * segments are never counted as questions.
 */
export interface ReviewCounts {
  questions: number;
  questionsReviewed: number;
  presentations: number;
  presentationsReviewed: number;
  notAssessable: number;
}

export function reviewCounts(exchanges: Exchange[]): ReviewCounts {
  const assessable = exchanges.filter((exchange) => evaluationStatus(exchange) !== 'not_assessed');
  const questions = assessable.filter((exchange) => QUESTION_KINDS.has(safeText(exchange.kind)));
  const presentations = assessable.filter(isPresentation);
  return {
    questions: questions.length,
    questionsReviewed: questions.filter(isEvaluated).length,
    presentations: presentations.length,
    presentationsReviewed: presentations.filter(isEvaluated).length,
    notAssessable: exchanges.filter((exchange) => !isRetry(exchange) && evaluationStatus(exchange) === 'not_assessed').length,
  };
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);
const questionNouns = (mode: ReportMode): [string, string] => (mode === 'coach' ? ['coaching prompt', 'coaching prompts'] : ['question', 'questions']);

/** e.g. "3 of 4 questions reviewed · opening presentation reviewed". */
export function reviewSummary(counts: ReviewCounts, mode: ReportMode): string {
  const parts: string[] = [];
  if (mode === 'solo') {
    if (counts.presentations) parts.push(`${counts.presentationsReviewed} of ${counts.presentations} presentation ${plural(counts.presentations, 'section', 'sections')} reviewed`);
  } else {
    const [one, many] = questionNouns(mode);
    if (counts.questions) parts.push(`${counts.questionsReviewed} of ${counts.questions} ${plural(counts.questions, one, many)} reviewed`);
    if (counts.presentations) parts.push(counts.presentationsReviewed === counts.presentations ? 'opening presentation reviewed' : 'opening presentation not reviewed');
  }
  if (counts.notAssessable) parts.push(`${counts.notAssessable} couldn’t be assessed`);
  return parts.join(' · ');
}

/** One sentence for the partial notice, built only from accurate counts. */
export function partialSentence(counts: ReviewCounts, mode: ReportMode): string {
  if (mode === 'solo') return `We reviewed ${counts.presentationsReviewed} of ${counts.presentations} presentation ${plural(counts.presentations, 'section', 'sections')}.`;
  const [one, many] = questionNouns(mode);
  const questionPart = counts.questions ? `${counts.questionsReviewed} of ${counts.questions} ${plural(counts.questions, one, many)}` : '';
  const presentationPart = counts.presentationsReviewed > 0 ? 'your opening presentation' : '';
  if (questionPart && presentationPart) return `We reviewed ${questionPart} and ${presentationPart}.`;
  if (questionPart) return `We reviewed ${questionPart}.`;
  if (presentationPart) return `We reviewed ${presentationPart}.`;
  return 'Some of your answers were reviewed.';
}

/** "N of M answers reviewed so far" while the job runs; the opening presentation counts as one of the answers. */
export function processingProgress(exchanges: Exchange[]): { reviewed: number; total: number } {
  const units = exchanges.filter((exchange) => evaluationStatus(exchange) !== 'not_assessed');
  return { reviewed: units.filter(isEvaluated).length, total: units.length };
}

// ── Improvement plan ────────────────────────────────────────────────────────

const priorityOf = (item: Row) => {
  const value = Number(item.priority);
  return Number.isFinite(value) ? value : 99;
};

export function sortedPlan(plan: unknown): Row[] {
  return asArray(plan)
    .map(asObject)
    .filter((item) => safeText(item.what).trim())
    .map((item, index) => ({ item, index }))
    .sort((a, b) => priorityOf(a.item) - priorityOf(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

/** Exchange ids linked from the plan, highest priority first. */
export function priorityExchangeIds(plan: Row[]): string[] {
  return [...new Set(plan.flatMap((item) => asArray(item.relatedExchangeIds).map(String)))];
}

/** The answers behind the top-priority actions (at most two): the ones to work on first. */
export function priorityFocusIds(plan: Row[], limit = 2): string[] {
  if (!plan.length) return [];
  const best = Math.min(...plan.map(priorityOf));
  return [...new Set(plan.filter((item) => priorityOf(item) === best).flatMap((item) => asArray(item.relatedExchangeIds).map(String)))].slice(0, limit);
}

export const PRIORITY_LABELS: Record<number, string> = { 1: 'Priority 1', 2: 'Priority 2', 3: 'Priority 3' };

// ── Rubric names (the rubric's own dimension names, keyed by stable id) ─────

export const DIMENSION_NAMES: Record<string, string> = {
  A1: 'Clarity & structure',
  A2: 'Relevance & directness',
  A3: 'Specificity & command of detail',
  A4: 'Handling challenges',
  A5: 'Consistency',
  B1: 'Problem & customer',
  B2: 'Solution & value proposition',
  B3: 'Market',
  B4: 'Validation & traction',
  B5: 'Business model & unit economics',
  B6: 'Go-to-market',
  B7: 'Competition & differentiation',
  B8: 'Product & execution feasibility',
  B9: 'Team & founder–market fit',
  B10: 'Funding ask & use of capital',
  B11: 'Industry risk & regulation',
};

export const dimensionName = (id: unknown): string => DIMENSION_NAMES[safeText(id)] ?? humanize(id);

export const UNRATED_DIMENSION_LABELS: Record<string, string> = {
  not_assessed: 'Not covered in this session',
  insufficient_evidence: 'Not enough to judge',
  not_applicable: 'Not applicable',
};

export const TIER_LABELS: Record<string, string> = {
  core: 'Core at your stage',
  expected: 'Expected at your stage',
  supporting: 'Supporting at your stage',
  not_expected: 'Not expected at your stage',
  conditional: 'Depends on your business',
};

export function dimensionRows(value: unknown): Row[] {
  if (Array.isArray(value)) return value.map(asObject).filter((row) => row.id);
  return Object.values(asObject(value)).map(asObject).filter((row) => row.id);
}

export const IMPROVEMENT_TYPE_LABELS: Record<string, string> = {
  communication: 'How you said it',
  business: 'What you need',
  both: 'How you said it and what you need',
};

// ── Investors ───────────────────────────────────────────────────────────────

export const PANEL_ORDER = ['Marcus', 'Sarah', 'Chen'];

export const OUTCOME_LABELS: Record<string, string> = {
  interested: 'Interested',
  follow_up: 'Further discussion',
  more_evidence: 'More evidence needed',
  not_aligned: 'Not aligned',
  not_ready: 'Not ready yet',
  insufficient_information: 'Not enough to assess',
};

export const OUTCOME_STYLES: Record<string, string> = {
  interested: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-900',
  follow_up: 'bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:ring-sky-900',
  more_evidence: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900',
  not_aligned: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700',
  not_ready: 'bg-orange-50 text-orange-900 ring-orange-200 dark:bg-orange-950/40 dark:text-orange-200 dark:ring-orange-900',
  insufficient_information: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700',
};

/** Initial-avatar tones already used for the panel elsewhere in the product (landing previews). */
export const INVESTOR_TONES: Record<string, string> = {
  Marcus: 'bg-indigo-500',
  Sarah: 'bg-sky-500',
  Chen: 'bg-emerald-500',
  Riley: 'bg-violet-500',
};

export const LIVE_SIGNAL_LABELS: Record<string, string> = {
  warming: 'Warming',
  neutral: 'Neutral',
  cooling: 'Cooling',
  out: 'Out',
};

// ── Evidence and numerical checks ───────────────────────────────────────────

export const CHECK_LABELS: Record<string, string> = {
  C1: 'Customers × price compared with revenue',
  C2: 'Monthly compared with annual recurring revenue',
  C3: 'Gross margin',
  C4: 'Use of funds compared with the amount raised',
  C5: 'Runway (cash ÷ monthly burn)',
  C6: 'Growth rate',
  C7: 'Customer lifetime value',
  C8: 'Your deck compared with what you said',
  C9: 'Actual compared with projected figures',
  C10: 'Customers × unit cost compared with total direct cost',
};

export const CHECK_REASON_LABELS: Record<string, string> = {
  arithmetic: 'The arithmetic doesn’t add up.',
  deck_speech_conflict: 'Your deck and your answer give different figures.',
  projection_marked_actual: 'A projection was described as an actual result.',
  basis_mismatch: 'The same figure was described as both actual and projected.',
  missing_input: 'A figure needed for the check was missing.',
  currency: 'The currency wasn’t clear.',
  period: 'The time period wasn’t clear.',
  definition: 'The figures measure different things.',
};

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

/** "You stated" / "Calculated" pairs from a check's measurements; tolerances are internal and skipped. */
export function checkComparison(measurements: unknown): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [];
  for (const [key, raw] of Object.entries(asObject(measurements))) {
    const value = scoreValue(raw);
    if (value === null || /tolerance|threshold|periods/iu.test(key)) continue;
    const formatted = `${numberFormat.format(value)}${/percent/iu.test(key) ? '%' : ''}`;
    if (/^stated/u.test(key)) rows.push({ label: 'You stated', value: formatted });
    else if (/^spoken/u.test(key)) rows.push({ label: 'You said', value: formatted });
    else if (/^deck/u.test(key)) rows.push({ label: 'Your deck', value: formatted });
    else if (/^calculated/u.test(key)) rows.push({ label: 'Calculated from your figures', value: formatted });
    else if (/^expected/u.test(key)) rows.push({ label: 'Expected', value: formatted });
  }
  return rows;
}

export function evidenceView(ref: Row): { label: string; quote: string } {
  const quote = safeText(ref.quote).trim();
  if (ref.type === 'deck') return { label: `Your deck, page ${safeText(ref.page)}`, quote };
  if (ref.type === 'transcript') return { label: 'You said', quote };
  if (ref.type === 'check') return { label: `Number check: ${CHECK_LABELS[safeText(ref.checkId)] ?? safeText(ref.checkId)}`, quote: '' };
  if (ref.type === 'live_signal') return { label: 'Live reaction (preliminary)', quote: '' };
  return { label: 'Evidence', quote };
}

// ── Q&A navigation and suggested wording ────────────────────────────────────

/** "Question n of N" for investor questions and prompts (never the opening presentation or a retry). */
export function questionNumbers(exchanges: Exchange[]): Map<string, { index: number; count: number }> {
  const questions = exchanges.filter((exchange) => QUESTION_KINDS.has(safeText(exchange.kind))).sort(byOrdinal);
  return new Map(questions.map((question, index) => [exchangeId(question), { index: index + 1, count: questions.length }]));
}

/** The rubric area an answer was mainly about, from its stored ratings ("Product & execution feasibility"). */
export function topicLabel(exchange: Exchange): string {
  const details = detailsOf(exchange);
  const topic = safeText(details.topicCorrection)
    || safeText(asArray(asObject(details.businessEvidence).dims)[0])
    || safeText(asArray(asObject(details.answerPerformance).dims)[0]);
  return topic ? dimensionName(topic) : '';
}

/** "5 questions · opening presentation" — the presentation is never counted as a question. */
export function qaListSummary(items: Exchange[], mode: ReportMode): string {
  if (mode === 'solo') return `${items.length} presentation ${plural(items.length, 'section', 'sections')}`;
  const [one, many] = questionNouns(mode);
  const questions = items.filter((exchange) => QUESTION_KINDS.has(safeText(exchange.kind))).length;
  const presentations = items.filter(isPresentation).length;
  return [
    questions ? `${questions} ${plural(questions, one, many)}` : '',
    presentations ? (presentations === 1 ? 'opening presentation' : `${presentations} presentation parts`) : '',
  ].filter(Boolean).join(' · ');
}

export type SuggestionView =
  | { kind: 'wording'; text: string; derived: string[] }
  | { kind: 'structure'; reason: 'unsafe' | 'not_eligible'; steps: Array<{ label: string; text: string }> }
  | { kind: 'pending' }
  | { kind: 'not_needed' }
  | { kind: 'none' };

/**
 * Where the "stronger way to answer" stands for one answer. Uses the stored
 * code-owned suggestion record; older rows without it are read safely (an old
 * extractive fallback is the founder's own words, so it is never shown as a
 * suggestion). When there is no safe wording, the structure is built only from
 * the stored, validated feedback: the question, a quote of what worked, the
 * main gap and the next step.
 */
export function suggestionView(exchange: Exchange, assessment: ReportStatus): SuggestionView {
  if (!isEvaluated(exchange)) return { kind: 'none' };
  const details = detailsOf(exchange);
  const meta = asObject(details.suggestion);
  const status = safeText(meta.status);
  const text = safeText(details.strongerAnswer).trim();
  const legacyFallback = asArray(details.guardFlags).includes('extractive_fallback');
  if (text && !legacyFallback && (status === '' || status === 'grounded' || status === 'repaired')) {
    return { kind: 'wording', text, derived: asArray(meta.derived).map((item) => safeText(asObject(item).expression)).filter(Boolean) };
  }
  if (status === 'not_needed') return { kind: 'not_needed' };
  const running = assessment === 'pending' || assessment === 'processing';
  if (running && (status === 'missing' || status === 'rejected' || status === '')) return { kind: 'pending' };

  const steps: Array<{ label: string; text: string }> = [];
  const question = safeText(exchange.questionText).trim();
  steps.push({ label: 'Open with a direct answer', text: question && !isPresentation(exchange) ? `Answer “${excerpt(question, 120)}” in your first sentence.` : 'Say in one sentence what the business does and for whom.' });
  const quote = asArray(details.evidence).map(asObject).find((ref) => ref.type === 'transcript' && safeText(ref.quote).trim());
  if (quote) steps.push({ label: 'Keep what worked', text: `“${safeText(quote.quote).trim()}”` });
  const gap = listOfText(details.gaps)[0];
  if (gap) steps.push({ label: 'Add what was missing', text: gap });
  const next = listOfText(details.nextActions)[0];
  if (next) steps.push({ label: 'Close with your next step', text: next });
  if (steps.length < 2) return { kind: 'none' };
  return { kind: 'structure', reason: status === 'not_eligible' ? 'not_eligible' : 'unsafe', steps };
}

/** Splits suggested wording so [placeholders] can be marked as inputs the founder must supply. */
export function splitPlaceholders(text: string): Array<{ text: string; placeholder: boolean }> {
  return text.split(/(\[[^\]\n]{1,80}\])/u).filter(Boolean).map((part) => ({ text: part, placeholder: /^\[[^\]]+\]$/u.test(part) }));
}

// ── Formatting ──────────────────────────────────────────────────────────────

export function formatDate(value: unknown): string {
  const date = new Date(safeText(value));
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function formatDateTime(value: unknown): string {
  const date = new Date(safeText(value));
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatDuration(seconds: unknown): string {
  const total = Math.round(Number(seconds));
  if (!Number.isFinite(total) || total <= 0) return '';
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  if (!minutes) return `${rest} s`;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/** Delivery figures measured from speech: shown for awareness, never part of a score. */
export function deliveryItems(metrics: unknown): Array<[string, string]> {
  const m = asObject(metrics);
  const items: Array<[string, string]> = [];
  const num = (key: string) => scoreValue(m[key]);
  if (num('wordsPerMinute') !== null) items.push(['Speaking pace', `${num('wordsPerMinute')} words per minute`]);
  if (num('medianAnswerWords') !== null) items.push(['Typical answer length', `${num('medianAnswerWords')} words`]);
  if (num('founderWords') !== null) items.push(['Words spoken', String(num('founderWords'))]);
  if ((num('hintsShown') ?? 0) > 0) items.push(['Practice hints shown', String(num('hintsShown'))]);
  if ((num('cutByTimer') ?? 0) > 0) items.push(['Answers cut off by the timer', String(num('cutByTimer'))]);
  if ((num('interruptedByAi') ?? 0) > 0) items.push(['Answers interrupted by the panel', String(num('interruptedByAi'))]);
  return items;
}

/**
 * The backend writes this sentence as both headline explanations when its
 * synthesis returns no summary (be pipeline.ts). It describes the method, not
 * the pitch, so it is not shown as an assessment.
 */
export const GENERIC_EXPLANATION = 'Scores reflect the validated answer evidence shown in this assessment.';

// ── Headline scores ─────────────────────────────────────────────────────────

export type ScoreState = 'scored' | 'provisional' | 'not_scored' | 'not_applicable';

export interface ScoreView {
  key: 'pp' | 'ir';
  title: string;
  description: string;
  score: number | null;
  state: ScoreState;
  band: string;
  /**
   * The card's own one-line explanation (the backend now writes a different,
   * code-owned line per card). Older assessments repeated one summary in both;
   * that text is shown once, in Overall assessment, and the cards keep only
   * their neutral description.
   */
  explanation: string;
  unscoredReason: string;
  dimensions: Row[];
}

export function buildScoreViews(assessment: Row, mode: ReportMode, status: ReportStatus): { pp: ScoreView; ir: ScoreView; sharedSummary: string } {
  const scores = asObject(assessment.scores);
  const read = (key: 'pitchPerformance' | 'investmentReadiness') => {
    const detail = asObject(assessment[key]);
    const summary = asObject(scores[key]);
    return {
      detail,
      status: safeText(detail.status || summary.status),
      score: scoreValue(detail.score) ?? scoreValue(summary.score),
      explanation: safeText(detail.explanation).trim(),
    };
  };
  const pp = read('pitchPerformance');
  const ir = read('investmentReadiness');
  const usable = (text: string) => (text && text !== GENERIC_EXPLANATION ? text : '');
  const sharedSummary = pp.explanation && pp.explanation === ir.explanation ? usable(pp.explanation) : '';

  const view = (key: 'pp' | 'ir', raw: ReturnType<typeof read>): ScoreView => {
    const notApplicable = key === 'ir' && mode === 'solo';
    const state: ScoreState = notApplicable
      ? 'not_applicable'
      : raw.score === null || raw.status === 'not_scored'
        ? 'not_scored'
        : raw.status === 'provisional' ? 'provisional' : 'scored';
    const shown = state === 'scored' || state === 'provisional';
    const unscoredReason = notApplicable
      ? 'Solo practice has no investor questions, so readiness isn’t assessed.'
      : status === 'partial'
        ? 'Not scored yet. This needs the full analysis.'
        : key === 'pp'
          ? 'Not enough rated answers for a reliable score.'
          : 'Not enough business evidence for a readiness score at your stage.';
    return {
      key,
      title: key === 'pp' ? 'Pitch Performance' : 'Investment Readiness',
      description: key === 'pp'
        ? mode === 'solo'
          ? 'How clearly you presented your business.'
          : `How clearly you explained your business and answered ${mode === 'coach' ? 'Riley’s prompts' : 'the panel’s questions'}.`
        : 'How strong your business case looked for your stage. It is not a prediction of funding.',
      score: shown ? raw.score : null,
      state,
      band: shown ? safeText(raw.detail.band) : '',
      explanation: sharedSummary ? '' : usable(raw.explanation),
      unscoredReason: shown ? '' : unscoredReason,
      dimensions: dimensionRows(raw.detail.dimensions),
    };
  };
  return { pp: view('pp', pp), ir: view('ir', ir), sharedSummary };
}
