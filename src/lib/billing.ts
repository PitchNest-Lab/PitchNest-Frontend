import type { BillingMode, BillingTerm } from "../contexts/BillingContext";

/**
 * Display helpers for plans and prices. Amounts always come from the server;
 * these only decide how to print them.
 */

export type PlanId = "free" | "prep" | "pro";

/**
 * The renewal option a buyer starts on, among those the price offers: their
 * current subscription's when it is on offer; otherwise manual renewal for a
 * local-currency price, where bank transfer and other local methods work and
 * banks often refuse to save a card for renewals; and automatic card renewal
 * for dollars.
 */
export function defaultBillingMode(
  item: { billingModes: BillingMode[]; baseAmount?: number } | null | undefined,
  current?: BillingMode | null,
): BillingMode {
  const modes: BillingMode[] = item?.billingModes?.length ? item.billingModes : ["auto_renew"];
  if (current && modes.includes(current)) return current;
  if (item?.baseAmount !== undefined && modes.includes("manual")) return "manual";
  return modes.includes("auto_renew") ? "auto_renew" : "manual";
}

/** The customer-facing name of a plan as the server reports it. */
export function planName(plan: string | null | undefined): string {
  if (plan === "pro") return "Pro Founder";
  if (plan === "prep" || plan === "founder") return "Founder";
  if (plan === "enterprise") return "Hubs & Accelerators";
  return "Free";
}

/** "$15", "$9.99", "₦5,000". Whole amounts drop the decimals. */
export function formatMoney(amount: number, currency: string): string {
  const whole = Number.isInteger(amount);
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

/**
 * "≈ $7.67" beside a local-currency price: the server's dollar value for it
 * (the dollar price it was converted from, or a fixed price's value at today's
 * rate). Empty for a dollar price. `share` prices a part of it, such as a
 * discounted first month.
 */
export function dollarEquivalent(
  item: { baseAmount?: number; baseCurrency?: string } | null | undefined,
  share = 1,
): string {
  if (item?.baseAmount === undefined || !item.baseCurrency) return "";
  return `≈ ${formatMoney(Math.round(item.baseAmount * share * 100) / 100, item.baseCurrency)}`;
}

/** "Nigerian Naira" for NGN, in the visitor's language; the code itself if unknown. */
export function currencyName(currency: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "currency" }).of(currency) ?? currency;
  } catch {
    return currency;
  }
}

/** "week", "month", "year": the period one payment of a term buys. */
export function termPeriod(term: BillingTerm): "week" | "month" | "year" {
  return term === "weekly" ? "week" : term === "annual" ? "year" : "month";
}

/** "1 minute", "60 minutes". */
export function minutesLabel(minutes: number): string {
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/** What one minute of a pack costs, for example "$0.15" or "₦218". */
export function pricePerMinute(pack: { amount: number; minutes: number; currency: string }): string {
  const step = pack.amount / pack.minutes >= 10 ? 1 : 100;
  return formatMoney(Math.round((pack.amount / pack.minutes) * step) / step, pack.currency);
}

/** "1 month free", "2 months free". */
export function freeMonthsLabel(months: number): string {
  return `${months} month${months === 1 ? "" : "s"} free`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * True for a plan someone pays for (or was given), as opposed to the free
 * trial: during the trial the server reports plan "pro" with no expiry.
 */
export function hasPaidPlan(info: { plan: string; isTrial: boolean; expiresAt: string | null }): boolean {
  if (info.plan !== "pro" && info.plan !== "prep") return false;
  return Boolean(info.expiresAt) || !info.isTrial;
}

/**
 * The one-line plan status under a name: "Free", "Pro trial · 12 days left",
 * "Pro Founder". A paid plan wins over the trial.
 */
export function planStatusLine(info: {
  plan: string;
  isTrial: boolean;
  trialDaysRemaining: number;
  expiresAt: string | null;
}): string {
  if (!hasPaidPlan(info) && info.isTrial) {
    const days = Math.max(0, info.trialDaysRemaining);
    return `Pro trial · ${days} day${days === 1 ? "" : "s"} left`;
  }
  return planName(info.plan);
}
