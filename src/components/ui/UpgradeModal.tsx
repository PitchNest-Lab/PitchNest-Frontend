import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { Sparkles, Check, X, Loader2 } from "lucide-react";
import { useBilling, type BillingTerm } from "../../contexts/BillingContext";
import { defaultBillingMode, dollarEquivalent, formatMoney, minutesLabel } from "../../lib/billing";
import { CONTACT_EMAIL } from "../../lib/legal";

/**
 * The single upgrade prompt for the whole app.
 *
 * WHY A PROVIDER. Several unrelated surfaces need to raise this — a locked
 * duration in Pre-Pitch Setup, the PDF buttons on the report, the end of a free
 * session in the live room, and a refusal coming back from the server. Threading modal state through each of them would mean
 * three copies of the same markup drifting apart. Callers just do
 * `const { showUpgrade } = useUpgrade()`.
 *
 * WHY RADIX. Every other modal in this codebase is a hand-rolled `fixed
 * inset-0` div — none of them trap focus, close on Escape, or set aria-modal.
 * @radix-ui/react-dialog was already a dependency and unused; this gets all of
 * that for free rather than adding a ninth inaccessible overlay.
 */

export type UpgradeReason = "duration" | "sessions" | "pdf" | "generic" | "free_ended" | "credits";

/** Free-session count, or the minutes a session needed, for the prompt's copy. */
export interface UpgradeDetail {
  used?: number | null;
  limit?: number | null;
  /** Credits only: the minutes the session needed and the founder's balance. */
  needed?: number | null;
  balance?: number | null;
}

interface UpgradeContextValue {
  showUpgrade: (reason?: UpgradeReason, detail?: UpgradeDetail) => void;
}

const UpgradeContext = createContext<UpgradeContextValue>({
  showUpgrade: () => { },
});

export function useUpgrade() {
  return useContext(UpgradeContext);
}

/**
 * Headline and lead copy per trigger, so the prompt answers what was clicked.
 *
 * Every claim in here has to survive comparison with what the billing backend
 * will actually grant once the payment clears. This modal sells Pro Founder
 * (by the week or the month), so the honest delta against Free is exactly five
 * things: unlimited sessions instead of two in total, sessions up to 40 minutes
 * instead of 4, the downloadable PDF, the prescriptive half of the report
 * (next steps + reading the room), and live market research. Personas and the
 * multi-VC panel are available on Free, so they are not listed as benefits.
 */
function copyFor(reason: UpgradeReason, detail: UpgradeDetail): { title: string; lead: string } {
  const limit = detail.limit && detail.limit > 0 ? detail.limit : 2;
  switch (reason) {
    case "free_ended": {
      const left = typeof detail.used === "number" ? Math.max(0, limit - detail.used) : null;
      const remaining =
        left === null ? "" : left === 0 ? `That was your last free session. ` : `You have ${left} free session${left === 1 ? "" : "s"} left. `;
      return {
        title: "Your free session has ended",
        lead: `Free sessions run 4 minutes. ${remaining}Your short report is on its way. Subscribe, or get a 1-week pass, for longer sessions and unlimited practice.`,
      };
    }
    case "credits": {
      const needs = typeof detail.needed === "number" && typeof detail.balance === "number"
        ? `This session needs ${minutesLabel(detail.needed)} and you have ${minutesLabel(detail.balance)}. `
        : "";
      return {
        title: "Not enough minutes",
        lead: `${needs}Buy more minutes, choose a shorter session, or subscribe for unlimited practice.`,
      };
    }
    case "sessions":
      return {
        title: `You've used your ${limit} free sessions`,
        lead: "The free plan includes 2 sessions of 4 minutes. Subscribe, or get a 1-week pass before your next pitch, to keep practising.",
      };
    case "duration":
      return {
        title: "Longer sessions are on paid plans",
        lead: "Free sessions run 4 minutes. Founder runs up to 20 minutes and Pro Founder up to 40, so the panel has room to dig in.",
      };
    case "pdf":
      return {
        title: "The full report is a Pro feature",
        lead: "Your score, radar and risks stay on screen on every plan. Pro adds the downloadable PDF and the written action plan.",
      };
    default:
      return {
        title: "Upgrade to Pro",
        lead: "Unlimited sessions, longer pitch durations, the downloadable PDF report, your prioritised next steps, and live market research in the panel.",
      };
  }
}

const BENEFITS = [
  "Unlimited sessions (Free gives you 2 in total)",
  "Sessions up to 40 minutes (Free is 4)",
  "Downloadable PDF of the full written report",
  "Your prioritised next steps and room-read feedback",
  "Live market research woven into the panel",
];

export const UpgradeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<UpgradeReason>("generic");
  const [detail, setDetail] = useState<UpgradeDetail>({});
  const [starting, setStarting] = useState<BillingTerm | "credits" | null>(null);
  const { info, upgrade, buyCredits } = useBilling();

  // No hardcoded fallback amount. If the server catalogue hasn't answered yet,
  // the buttons drop the price — naming a figure the checkout might not match
  // is worse than naming none. The checkout page states the real amount before
  // any money moves. A local-currency price carries its dollar value.
  const proMonthly = info.catalog.find((item) => item.plan === "pro" && item.term === "monthly");
  // The 1-week pass is offered only while the server sells it.
  const proWeekly = info.catalog.find((item) => item.plan === "pro" && item.term === "weekly" && item.purchasable);
  const monthPrice = proMonthly ? formatMoney(proMonthly.amount, proMonthly.currency) : "";
  const weekPrice = proWeekly ? formatMoney(proWeekly.amount, proWeekly.currency) : "";
  // Pay as you go: the 60-minute pack (or the first on sale), no subscription.
  const onSale = info.packs.filter((pack) => pack.purchasable);
  const pack = onSale.find((item) => item.minutes === 60) ?? onSale[0];

  const buyPack = async () => {
    if (!pack) return;
    setStarting("credits");
    const ok = await buyCredits({ minutes: pack.minutes, currency: pack.currency });
    if (!ok) setStarting(null);
  };

  const showUpgrade = useCallback((r: UpgradeReason = "generic", d: UpgradeDetail = {}) => {
    setReason(r);
    setDetail(d);
    setOpen(true);
  }, []);

  const value = useMemo(() => ({ showUpgrade }), [showUpgrade]);
  const copy = copyFor(reason, detail);

  const buy = async (term: BillingTerm) => {
    setStarting(term);
    // This prompt sells Pro Founder (it fires on Pro-gated walls); Founder is
    // chosen on the plans page. It pays in the currency of the price on the
    // button. A pass is always a one-time payment; a month starts on that
    // price's default renewal option, as some currencies offer manual only.
    const ok = await upgrade(
      term === "weekly"
        ? { plan: "pro", term: "weekly", currency: proWeekly?.currency, billingMode: "manual" }
        : {
          plan: "pro",
          term: "monthly",
          currency: proMonthly?.currency ?? info.price?.currency,
          billingMode: defaultBillingMode(
            proMonthly,
            info.subscription?.status === "active" ? info.subscription.billingMode : null,
          ),
        },
    );
    if (!ok) setStarting(null);
  };

  const buttonBase =
    "flex flex-1 flex-col items-center justify-center rounded-xl py-2.5 text-sm font-bold transition-colors disabled:opacity-60";

  return (
    <UpgradeContext.Provider value={value}>
      {children}

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          {/* Above the live room's grading screen (z-100): a free session's end opens this over it. */}
          <Dialog.Overlay className="fixed inset-0 z-110 bg-ink-950/60 data-[state=open]:animate-in data-[state=open]:fade-in" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-110 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-ink-200 bg-white p-6 shadow-xl focus:outline-none dark:border-ink-800 dark:bg-ink-900"
            aria-describedby="upgrade-lead"
          >
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-spot-100 dark:bg-spot-400/10">
              <Sparkles className="text-spot-700 dark:text-spot-300" size={22} strokeWidth={1.8} aria-hidden="true" />
            </div>

            <Dialog.Title className="mb-2 pr-8 font-display text-xl font-semibold tracking-[-0.02em] text-ink-950 dark:text-ink-50">
              {copy.title}
            </Dialog.Title>
            <Dialog.Description
              id="upgrade-lead"
              className="mb-5 text-sm leading-relaxed text-ink-500 dark:text-ink-400"
            >
              {copy.lead}
            </Dialog.Description>

            <ul className="mb-6 space-y-2">
              {BENEFITS.map((b) => (
                <li key={b} className="flex items-center gap-2.5 text-sm text-ink-700 dark:text-ink-300">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-positive-50 dark:bg-positive-500/10">
                    <Check size={12} className="text-positive-600 dark:text-positive-400" strokeWidth={3} />
                  </span>
                  {b}
                </li>
              ))}
            </ul>

            {info.billingEnabled ? (
              <div className="flex gap-3">
                {proWeekly && (
                  <button
                    type="button"
                    disabled={starting !== null}
                    onClick={() => void buy("weekly")}
                    className={`${buttonBase} border border-brand-200 text-brand-700 hover:bg-brand-50 dark:border-brand-500/40 dark:text-brand-200 dark:hover:bg-brand-500/10`}
                  >
                    <span className="flex items-center gap-2">
                      {starting === "weekly" && <Loader2 size={16} className="animate-spin" />}
                      {starting === "weekly" ? "Starting…" : weekPrice ? `1 week · ${weekPrice}` : "1-week pass"}
                    </span>
                    <span className="text-[11px] font-medium opacity-70">Pro Founder, doesn't renew</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={starting !== null}
                  onClick={() => void buy("monthly")}
                  className={`${buttonBase} bg-brand-500 text-white hover:bg-brand-600`}
                >
                  <span className="flex items-center gap-2">
                    {starting === "monthly" && <Loader2 size={16} className="animate-spin" />}
                    {starting === "monthly" ? "Starting…" : monthPrice ? `1 month · ${monthPrice}` : "Upgrade to Pro"}
                  </span>
                  <span className="text-[11px] font-medium text-white/70">
                    Pro Founder{proMonthly && dollarEquivalent(proMonthly) ? ` ${dollarEquivalent(proMonthly)}` : ""}
                  </span>
                </button>
              </div>
            ) : null}
            {info.billingEnabled && pack && (
              <button
                type="button"
                disabled={starting !== null}
                onClick={() => void buyPack()}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-ink-200 py-2.5 text-sm font-bold text-ink-700 transition-colors hover:bg-ink-50 disabled:opacity-60 dark:border-ink-700 dark:text-ink-200 dark:hover:bg-ink-800"
              >
                {starting === "credits" && <Loader2 size={16} className="animate-spin" />}
                {starting === "credits" ? "Starting…" : `${minutesLabel(pack.minutes)} · ${formatMoney(pack.amount, pack.currency)}, no subscription`}
              </button>
            )}
            {!info.billingEnabled && (
              /* Billing keys aren't configured, so there is no checkout to
                 send anyone to. A mail link is honest; a dead button is not.
                 Address comes from lib/legal.ts, the same one the terms,
                 privacy and support pages publish. */
              <a
                href={`mailto:${CONTACT_EMAIL}?subject=Upgrade%20to%20PitchNest%20Pro`}
                className="flex w-full items-center justify-center rounded-xl bg-brand-500 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-600"
              >
                Contact us to upgrade
              </a>
            )}

            <div className="mt-4 flex items-center justify-between text-sm">
              <Link
                to="/pricing"
                onClick={() => setOpen(false)}
                className="font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300"
              >
                Compare plans
              </Link>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="rounded-lg px-3 py-1.5 font-semibold text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-700 dark:text-ink-400 dark:hover:bg-ink-800"
                >
                  Not now
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close"
                className="absolute right-4 top-4 rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-600 dark:text-ink-400 dark:hover:bg-ink-800"
              >
                <X size={18} />
              </button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </UpgradeContext.Provider>
  );
};