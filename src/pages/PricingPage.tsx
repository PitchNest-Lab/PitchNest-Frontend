import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Check, Clock, Gift, Hammer, Loader2, Minus, Sparkles, Tag, Users, X } from "lucide-react";
import { previewDiscount, type DiscountQuote } from "../api/challenges";
import { cn } from "../lib/utils";
import { ThemeToggle } from "../components/ThemeToggle";
import { LogoLink } from "../components/Logo";
import { SiteHeader } from "../components/marketing/SiteChrome";
import { getPlans, IN_DEVELOPMENT, type Plan } from "../lib/plans";
import { usePublicPrice } from "../hooks/usePublicPrice";
import { useAuth } from "../contexts/AuthContext";
import { useBilling, type BillingMode, type BillingTerm, type PaidPlan } from "../contexts/BillingContext";
import { currencyName, defaultBillingMode, dollarEquivalent, formatMoney, freeMonthsLabel, hasPaidPlan, minutesLabel, pricePerMinute, termPeriod } from "../lib/billing";
import type { CreditPack } from "../hooks/usePublicPrice";
import { setPreferredCurrency } from "../lib/currency";
import { CONTACT_EMAIL } from "../lib/legal";

/**
 * Plans and the first-subscription offer.
 *
 * Public by design — someone deciding whether to sign up must be able to read
 * the full plan comparison without an account. Signed in, each card starts
 * checkout for its plan directly.
 *
 * Every price and the free-month offer come from the server (the public price
 * endpoint, or the signed-in user's plan endpoint, which also says whether
 * THIS user still qualifies). Nothing here can promise what checkout won't
 * record. Prices are in the visitor's currency when the server offers it, and
 * checkout pays in the currency of the price on the card.
 */

/**
 * Rows are explicit rather than derived so the matrix reads like a spec.
 *
 * Every row is verified against what the product actually does today:
 * backend/src/services/entitlementService.ts for the four plan-level gates
 * (session count, session length, the PDF, live market research), and the
 * paywall boundary in pages/PostPitchReport.tsx for the fifth.
 *
 * THE FIFTH DELTA IS EASY TO MISS. On the report, everything down to the score
 * radar, sentiment, strengths and risks is readable on every plan. The
 * prescriptive half — "Reading the Room" and "Actionable Next Steps" — is blurred
 * for anyone without live research, i.e. for Free AND for a paying Founder. So
 * that row is Pro-only, and the score row above it is genuinely open to all.
 */
type Cellv = string | boolean;
const MATRIX: { label: string; free: Cellv; founder: Cellv; pro: Cellv; enterprise: Cellv }[] = [
  { label: "Practice sessions", free: "2 in total", founder: "Unlimited", pro: "Unlimited", enterprise: "Unlimited" },
  { label: "Session length", free: "4 min", founder: "10–20 min", pro: "10–40 min", enterprise: "10–40 min" },
  { label: "AI investor personas", free: "All 10", founder: "All 10", pro: "All 10", enterprise: "All 10" },
  { label: "Multi-VC panel simulation", free: true, founder: true, pro: true, enterprise: true },
  { label: "1-on-1 coach mode", free: true, founder: true, pro: true, enterprise: true },
  { label: "Deck-aware questioning", free: true, founder: true, pro: true, enterprise: true },
  { label: "Readiness score, radar, strengths & risks", free: true, founder: true, pro: true, enterprise: true },
  { label: "Downloadable PDF report", free: false, founder: true, pro: true, enterprise: true },
  { label: "Prioritised next steps & reading the room", free: false, founder: false, pro: true, enterprise: true },
  { label: "Live market research in panel", free: false, founder: false, pro: true, enterprise: true },
  { label: "Organisation account & cohort seats", free: false, founder: false, pro: false, enterprise: true },
  { label: "Cohort dashboard & founder drill-down", free: false, founder: false, pro: false, enterprise: true },
  { label: "Weekly & monthly cohort reports", free: false, founder: false, pro: false, enterprise: true },
  { label: "Enrolment link & QR for your founders", free: false, founder: false, pro: false, enterprise: true },
];

const DESCRIPTIONS: Record<"free" | "founder" | "pro", string> = {
  free: "Rehearse with the full AI investor panel and see where your pitch stands.",
  founder: "Practise as often as you need, with longer sessions and a report to keep.",
  pro: "Everything for an active raise: the longest sessions, live market research and prioritised next steps.",
};

const CARD_PLAN: Record<"founder" | "pro", PaidPlan> = { founder: "prep", pro: "pro" };
const RANK: Record<string, number> = { free: 0, prep: 1, pro: 2 };

function Cell({ value }: { value: string | boolean }) {
  if (value === true) return <Check size={16} className="mx-auto text-positive-500" aria-label="Included" />;
  if (value === false) return <Minus size={16} className="mx-auto text-ink-300 dark:text-ink-700" aria-label="Not included" />;
  return <span className="text-xs font-medium text-ink-600 dark:text-ink-400">{value}</span>;
}

export default function PricingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, authFetch } = useAuth();
  const signedIn = Boolean(user && user.accountType !== "organization");
  const publicPrice = usePublicPrice();
  const { info, loaded, upgrade, buyCredits } = useBilling();
  const [startingPack, setStartingPack] = useState<number | null>(null);
  const [term, setTerm] = useState<BillingTerm>("monthly");
  const [chosenMode, setChosenMode] = useState<BillingMode | null>(null);
  const [starting, setStarting] = useState<PaidPlan | null>(null);
  const linkedPlan = searchParams.get("plan");
  const [discountPlan, setDiscountPlan] = useState<PaidPlan>(linkedPlan === "pro" ? "pro" : "prep");
  // A discount code, from ?code= (the challenge page links here with it) or typed in.
  const linkedCode = (searchParams.get("code") || "").trim().toUpperCase().slice(0, 32);
  const [codeInput, setCodeInput] = useState(linkedCode);
  const [appliedCode, setAppliedCode] = useState(linkedCode);
  const [quote, setQuote] = useState<DiscountQuote | null>(null);
  const [codeError, setCodeError] = useState("");
  const [checkingCode, setCheckingCode] = useState(false);

  const useAccount = signedIn && loaded;
  const fromAccount = useAccount && info.catalog.length > 0;
  const catalog = fromAccount ? info.catalog : publicPrice.catalog;
  const currencies = fromAccount ? info.currencies : publicPrice.currencies;
  // The currency the server actually priced in, which may not be the one asked for.
  const shownCurrency = catalog[0]?.currency ?? "USD";
  const converted = catalog.some((item) => item.baseAmount !== undefined);
  const billingEnabled = useAccount ? info.billingEnabled : publicPrice.billingEnabled;
  // Staff switch codes on and off (Staff → Challenges → Discount); with none on,
  // there is no code box and a ?code= link is ignored.
  const codesOn = useAccount ? info.discountCodes : publicPrice.discountCodes;
  // Visitors see the offer as it stands for new subscribers; a signed-in user
  // sees it only while they still qualify. A 1-week pass never carries it.
  const freeMonths = term === "weekly"
    ? 0
    : useAccount
      ? info.offer.eligible ? info.offer.freeMonths : 0
      : publicPrice.freeMonths;
  const paid = useAccount && hasPaidPlan(info);
  const currentPlan = paid ? info.plan : "free";
  const currentSub = useAccount && info.subscription?.status === "active" ? info.subscription : null;

  const plans = useMemo(() => getPlans({ amount: null, currency: null, days: null }), []);
  // Pay-as-you-go packs, in the same currency as the plans. Empty while not on sale.
  const packs = fromAccount ? info.packs : publicPrice.packs;
  const credits = useAccount ? info.credits : null;
  const sku = (plan: PaidPlan, t: BillingTerm) => catalog.find((c) => c.plan === plan && c.term === t) ?? null;

  const proMonthly = sku("pro", "monthly");
  const proAnnual = sku("pro", "annual");
  const annualSaving =
    proMonthly && proAnnual && proAnnual.amount < proMonthly.amount * 12
      ? Math.round((1 - proAnnual.amount / (proMonthly.amount * 12)) * 100)
      : 0;
  const modeSku = sku(discountPlan, term) ?? sku(discountPlan, "monthly");
  const discountPlanLabel = discountPlan === "prep" ? "Founder" : "Pro Founder";

  // The server prices the code for THIS account, term and currency; what it
  // says is what checkout charges. The selected plan determines where it applies.
  useEffect(() => {
    if (!codesOn || !appliedCode || !signedIn || !loaded || !modeSku) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    setCheckingCode(true);
    setCodeError("");
    previewDiscount(authFetch, { code: appliedCode, plan: discountPlan, term, currency: modeSku.currency })
      .then((result) => {
        if (!cancelled) setQuote(result);
      })
      .catch((error) => {
        if (cancelled) return;
        setQuote(null);
        setCodeError(error?.message || "That code can't be used right now.");
      })
      .finally(() => {
        if (!cancelled) setCheckingCode(false);
      });
    return () => {
      cancelled = true;
    };
  }, [codesOn, appliedCode, signedIn, loaded, term, discountPlan, modeSku?.currency, modeSku?.amount, authFetch]);

  const codeApplies = Boolean(quote && quote.plan === discountPlan && quote.term === term && quote.currency === modeSku?.currency);
  const billingModes = codeApplies ? (["manual"] as BillingMode[]) : modeSku?.billingModes ?? ["auto_renew", "manual"];
  // The buyer's own pick while it is on offer; until then, the default for
  // this price (manual for local currencies, automatic for dollars). A code
  // means a one-time payment.
  const billingMode: BillingMode =
    codeApplies
      ? "manual"
      : chosenMode && billingModes.includes(chosenMode)
        ? chosenMode
        : defaultBillingMode(modeSku, currentSub?.billingMode);

  const close = () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(signedIn ? "/dashboard" : "/");
  };

  const startCheckout = async (plan: PaidPlan) => {
    setStarting(plan);
    const withCode = plan === discountPlan && codeApplies && quote ? quote.code : undefined;
    // On success the browser leaves for Flutterwave, so only failure clears this.
    const ok = await upgrade({ plan, term, currency: sku(plan, term)?.currency, billingMode, discountCode: withCode });
    if (!ok) setStarting(null);
  };

  const ctaFor = (plan: Plan) => {
    const buttonBase =
      "flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-colors";
    const quiet = cn(buttonBase, "border border-ink-200 text-ink-500 dark:border-ink-700 dark:text-ink-400 cursor-default");

    if (plan.id === "free") {
      if (!signedIn) {
        return <Link to="/signup" className={cn(buttonBase, "border border-ink-200 bg-white text-ink-800 hover:bg-ink-50 dark:border-ink-700 dark:bg-transparent dark:text-ink-100 dark:hover:bg-ink-800")}>Start free</Link>;
      }
      if (!loaded) return <span className={quiet}>Loading…</span>;
      return <span className={quiet}>{currentPlan === "free" ? "Your current plan" : "Included"}</span>;
    }
    if (plan.id === "enterprise") return null;

    const target = CARD_PLAN[plan.id];
    const selectedSku = sku(target, term);
    const withCode = target === discountPlan && codeApplies && quote !== null;
    const featured = plan.id === "pro";
    const action = cn(
      buttonBase,
      featured
        ? "bg-linear-to-r from-brand-600 to-brand-600 text-white shadow-md shadow-brand-600/25 hover:brightness-110"
        : "border border-brand-200 bg-white text-brand-700 hover:bg-brand-50 dark:border-brand-500/40 dark:bg-transparent dark:text-brand-200 dark:hover:bg-brand-500/10",
    );
    const label =
      withCode && quote
        ? `Pay ${formatMoney(quote.amount, quote.currency)} with ${quote.code}`
        : term === "weekly"
          ? "Get a 1-week pass"
          : freeMonths > 0 ? `Claim ${freeMonthsLabel(freeMonths)}` : plan.id === "pro" ? "Upgrade to Pro Founder" : "Get Founder";

    if (!signedIn) return <Link to="/signup" className={action}>{label}</Link>;
    // Until this account's plan answers, no button can say what it would do.
    if (!loaded) return <span className={quiet}>Loading…</span>;
    const sameSubscriptionChoice =
      currentSub &&
      currentSub.plan === target &&
      currentSub.term === term &&
      currentSub.currency === selectedSku?.currency &&
      currentSub.billingMode === billingMode &&
      billingMode !== "manual";
    if (sameSubscriptionChoice) {
      return <span className={quiet}>Your current plan</span>;
    }
    if (paid && RANK[currentPlan] > RANK[target]) return <span className={quiet}>Included in your plan</span>;
    // A pass on top of a renewing subscription would pay twice for the same access.
    if (term === "weekly" && currentSub?.billingMode === "auto_renew") {
      return <span className={quiet}>Your plan already renews</span>;
    }
    if (!billingEnabled || selectedSku?.purchasable !== true) {
      return <a href={`mailto:${CONTACT_EMAIL}?subject=Upgrade%20my%20PitchNest%20plan`} className={action}>Contact us to upgrade</a>;
    }
    const switching = Boolean(currentSub && currentSub.plan === target);
    const sameManualRenewal = Boolean(
      currentSub &&
      currentSub.billingMode === "manual" &&
      currentSub.plan === target &&
      currentSub.term === term &&
      currentSub.currency === selectedSku?.currency &&
      billingMode === "manual",
    );
    const modeAvailable = selectedSku?.billingModes.includes(billingMode) ?? false;
    if (!modeAvailable) {
      return <span className={quiet}>Choose another renewal option</span>;
    }
    return (
      <button type="button" onClick={() => void startCheckout(target)} disabled={starting !== null} className={cn(action, "cursor-pointer disabled:opacity-60")}>
        {starting === target && <Loader2 size={15} className="animate-spin" />}
        {switching
          ? sameManualRenewal
            ? term === "weekly" ? "Add another week" : "Renew now"
            : term === "weekly"
            ? "Add a 1-week pass"
            : currentSub?.currency !== selectedSku?.currency
            ? `Switch to ${selectedSku?.currency}`
            : currentSub?.billingMode !== billingMode
              ? billingMode === "manual" ? "Switch to manual renewal" : "Turn on automatic renewal"
              : `Switch to ${term === "annual" ? "yearly" : "monthly"}`
          : label}
      </button>
    );
  };

  const buyPack = async (pack: CreditPack) => {
    setStartingPack(pack.minutes);
    // On success the browser leaves for Flutterwave, so only failure clears this.
    const ok = await buyCredits({ minutes: pack.minutes, currency: pack.currency });
    if (!ok) setStartingPack(null);
  };

  const packCta = (pack: CreditPack) => {
    const buttonBase =
      "flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-sm font-semibold transition-colors";
    const quiet = cn(buttonBase, "border border-ink-200 text-ink-500 dark:border-ink-700 dark:text-ink-400 cursor-default");
    const action = cn(
      buttonBase,
      "border border-brand-200 bg-white text-brand-700 hover:bg-brand-50 dark:border-brand-500/40 dark:bg-transparent dark:text-brand-200 dark:hover:bg-brand-500/10",
    );
    const label = `Buy ${minutesLabel(pack.minutes)}`;
    if (!signedIn) return <Link to="/signup" className={action}>{label}</Link>;
    if (!loaded) return <span className={quiet}>Loading…</span>;
    // Unlimited (comped) access has no use for minutes.
    if (paid && !info.expiresAt) return <span className={quiet}>Your plan has no limit</span>;
    if (!billingEnabled || !pack.purchasable) {
      return <a href={`mailto:${CONTACT_EMAIL}?subject=Buy%20PitchNest%20minutes`} className={action}>Contact us to buy</a>;
    }
    return (
      <button type="button" onClick={() => void buyPack(pack)} disabled={startingPack !== null || starting !== null} className={cn(action, "cursor-pointer disabled:opacity-60")}>
        {startingPack === pack.minutes && <Loader2 size={15} className="animate-spin" />}
        {label}
      </button>
    );
  };

  // `approx` is the dollar value shown right beside a local-currency amount.
  const priceFor = (plan: Plan) => {
    if (plan.id === "free") return { amount: formatMoney(0, shownCurrency), unit: "· 2 sessions", approx: "", was: "" };
    if (plan.id === "enterprise") return { amount: "Custom", unit: "per seat", approx: "", was: "" };
    const item = sku(CARD_PLAN[plan.id], term);
    if (!item) {
      const pricingLoaded = useAccount ? loaded : publicPrice.loaded;
      return { amount: pricingLoaded ? "Unavailable" : "Loading…", unit: "", approx: "", was: "" };
    }
    if (CARD_PLAN[plan.id] === discountPlan && codeApplies && quote) {
      return {
        amount: formatMoney(quote.amount, quote.currency),
        unit: `first ${termPeriod(term)}`,
        approx: quote.listAmount > 0 ? dollarEquivalent(item, quote.amount / quote.listAmount) : "",
        was: `was ${formatMoney(quote.listAmount, quote.currency)}`,
      };
    }
    return {
      amount: formatMoney(item.amount, item.currency),
      unit: `/ ${termPeriod(term)}`,
      approx: dollarEquivalent(item),
      was: "",
    };
  };

  const cards = plans.filter((p) => p.id !== "enterprise");

  return (
    <div className="gradient-mesh min-h-screen font-sans text-ink-900 dark:text-ink-100">
      {signedIn ? (
        // Founders arrive here from inside the app (an upgrade prompt, the
        // plan link), so they get a way straight back rather than site menus.
        <header className="border-b border-ink-200/70 dark:border-ink-800">
          <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <LogoLink showText size="sm" />
            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              <button
                type="button"
                onClick={close}
                aria-label="Close plans"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink-950 dark:text-ink-400 dark:hover:bg-ink-800 dark:hover:text-ink-50"
              >
                <X size={20} />
              </button>
            </div>
          </nav>
        </header>
      ) : (
        <SiteHeader />
      )}

      <main className="mx-auto max-w-295 px-5 py-10 sm:px-7 sm:py-14">
        <div className="mb-8 text-center">
          <p className="eyebrow mb-3">Plans & pricing</p>
          <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            {freeMonths > 0 ? `Get your first ${freeMonths === 1 ? "month" : `${freeMonths} months`} free` : "Choose your plan"}
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-ink-500 dark:text-ink-400 sm:text-base">
            {freeMonths > 0
              ? `Subscribe to any plan and we add ${freeMonthsLabel(freeMonths).replace(" free", "")} on top. Choose automatic renewal or a one-time payment.`
              : "Pay for a week when you have a pitch coming up, or subscribe monthly or yearly. Subscriptions renew by card or by a one-time payment whenever you are ready."}
          </p>
        </div>

        {/* Discount code: shown only while staff have a code switched on. */}
        {codesOn && <div className="mx-auto mb-8 max-w-xl rounded-2xl border border-ink-200 bg-white/80 p-4 dark:border-ink-800 dark:bg-ink-900/70">
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              setAppliedCode(codeInput.trim().toUpperCase());
            }}
          >
            <label className="flex-1 text-xs font-bold text-ink-600 dark:text-ink-300">
              <span className="flex items-center gap-1.5"><Tag size={13} /> Discount code</span>
              <input
                value={codeInput}
                onChange={(event) => setCodeInput(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                maxLength={32}
                placeholder="e.g. PCHU01"
                autoComplete="off"
                className="input-field mt-1.5 text-sm uppercase"
              />
            </label>
            <button type="submit" disabled={!codeInput.trim() || checkingCode} className="btn-secondary px-4 py-3 text-sm disabled:opacity-50">
              {checkingCode && <Loader2 size={14} className="animate-spin" />} Apply
            </button>
          </form>
          {appliedCode && (
            <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-ink-600 dark:text-ink-300">
              Apply code to
              <select
                value={discountPlan}
                onChange={(event) => setDiscountPlan(event.target.value as PaidPlan)}
                className="cursor-pointer rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-xs dark:border-ink-700 dark:bg-ink-900"
              >
                <option value="prep">Founder</option>
                <option value="pro">Pro Founder</option>
              </select>
            </label>
          )}
          {!signedIn && appliedCode && (
            <p className="mt-2 text-xs text-ink-600 dark:text-ink-300">
              <Link to="/login" state={{ from: location }} className="font-bold text-brand-600 underline-offset-2 hover:underline dark:text-brand-400">Log in</Link>
              {" or "}
              <Link to="/signup" className="font-bold text-brand-600 underline-offset-2 hover:underline dark:text-brand-400">create a free account</Link>
              {` to use ${appliedCode}.`}
            </p>
          )}
          {signedIn && codeApplies && quote && (
            <p className="mt-2 text-xs font-semibold text-positive-700 dark:text-positive-400">
              {quote.code}: {quote.percentOff}% off your first {termPeriod(term)} of {discountPlanLabel},{" "}
              {formatMoney(quote.amount, quote.currency)} instead of {formatMoney(quote.listAmount, quote.currency)}. It is a one-time
              payment{term === "weekly" ? " and doesn't renew." : "; you renew manually at the normal price."}
              {freeMonths > 0 && !quote.combineWithOffer ? " The code replaces the free-month offer." : ""}
            </p>
          )}
          {signedIn && codeError && !checkingCode && (
            <p className="mt-2 text-xs font-semibold text-clay-600 dark:text-clay-400" role="alert">{codeError}</p>
          )}
        </div>}

        {/* Billing period and currency */}
        <div className="mb-10 flex flex-wrap items-center justify-center gap-3">
          <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-xl border border-ink-200 bg-white p-1 dark:border-ink-800 dark:bg-ink-900">
            {(["weekly", "monthly", "annual"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={term === option}
                onClick={() => setTerm(option)}
                className={cn(
                  "cursor-pointer rounded-lg px-5 py-2 text-sm font-medium transition-colors",
                  term === option
                    ? "bg-brand-50 font-semibold text-brand-700 shadow-sm dark:bg-brand-500/20 dark:text-brand-100"
                    : "text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200",
                )}
              >
                {option === "weekly" ? "1 week" : option === "monthly" ? "Monthly" : "Yearly"}
                {option === "annual" && annualSaving > 0 && (
                  <span className="ml-1.5 text-xs font-semibold text-positive-600 dark:text-positive-400">Save {annualSaving}%</span>
                )}
              </button>
            ))}
          </div>
          {currencies.length > 1 && (
            <label className="inline-flex items-center gap-2 text-sm text-ink-500 dark:text-ink-400">
              Currency
              <select
                value={shownCurrency}
                onChange={(event) => setPreferredCurrency(event.target.value)}
                className="cursor-pointer rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm font-medium text-ink-800 dark:border-ink-800 dark:bg-ink-900/70 dark:text-ink-100"
              >
                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {code} · {currencyName(code)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {billingModes.length > 1 && (
            <div role="radiogroup" aria-label="Renewal option" className="inline-flex rounded-xl border border-ink-200 bg-white p-1 dark:border-ink-800 dark:bg-ink-900">
              {billingModes.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={billingMode === mode}
                  onClick={() => setChosenMode(mode)}
                  className={cn(
                    "cursor-pointer rounded-lg px-4 py-2 text-sm font-medium transition-colors",
                    billingMode === mode
                      ? "bg-brand-50 font-semibold text-brand-700 shadow-sm dark:bg-brand-500/20 dark:text-brand-100"
                      : "text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-200",
                  )}
                >
                  {mode === "auto_renew" ? "Automatic renewal" : "Manual renewal"}
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="mx-auto -mt-5 mb-8 max-w-xl text-center text-xs text-ink-500 dark:text-ink-400">
          {term === "weekly"
            ? "A 1-week pass is one payment for 7 days of the plan. It never renews; buy another week whenever you need one."
            : billingMode === "auto_renew"
            ? "Automatic renewal is card-based on Flutterwave; you can cancel before the next charge."
            : "Manual renewal is a one-time checkout. Nothing is charged again without you starting another payment."}
        </p>

        {/* Plan cards */}
        <div className="mx-auto mb-10 grid max-w-5xl items-stretch gap-5 md:grid-cols-3">
          {cards.map((plan) => {
            const featured = plan.id === "pro";
            const price = priceFor(plan);
            const paidCard = plan.id === "founder" || plan.id === "pro";
            const recurring = paidCard ? sku(CARD_PLAN[plan.id as "founder" | "pro"], term) : null;
            const withCode = paidCard && CARD_PLAN[plan.id as "founder" | "pro"] === discountPlan && codeApplies && quote !== null;
            // A code that doesn't combine with the offer takes the free months' place.
            const cardFreeMonths = withCode && !quote!.combineWithOffer ? 0 : freeMonths;
            return (
              <div
                key={plan.id}
                className={cn(
                  "flex flex-col rounded-3xl border p-6 sm:p-7",
                  // On a phone the offer card leads; side by side it sits last.
                  featured && "order-first md:order-none",
                  featured
                    ? "border-brand-300 bg-linear-to-b from-brand-50 to-white shadow-xl shadow-brand-500/10 dark:border-brand-500/40 dark:from-brand-950/60 dark:to-ink-900/80 dark:shadow-none"
                    : "border-ink-200 bg-white dark:border-ink-800 dark:bg-ink-900/60",
                )}
              >
                <div className="flex h-6 items-center justify-between gap-2">
                  <p className="text-sm font-medium text-ink-700 dark:text-ink-300">{plan.name}</p>
                  {(featured || withCode) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent-ink">
                      {withCode ? <><Tag size={11} /> {quote!.percentOff}% off</> : cardFreeMonths > 0 ? <><Gift size={11} /> {freeMonthsLabel(cardFreeMonths)}</> : "Most popular"}
                    </span>
                  )}
                </div>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight">{plan.headline}</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-500 dark:text-ink-400 md:min-h-[4.5rem]">
                  {DESCRIPTIONS[plan.id as "free" | "founder" | "pro"]}
                </p>

                <div className="mt-5 flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-4xl font-semibold tracking-tight">{price.amount}</span>
                  {price.approx && (
                    <span className="text-lg font-medium text-ink-500 dark:text-ink-400" title="Value in US dollars at today's exchange rate">
                      {price.approx}
                    </span>
                  )}
                  <span className="text-sm text-ink-500 dark:text-ink-400">{price.unit}</span>
                  {price.was && <span className="text-xs text-ink-500 dark:text-ink-400">{price.was}</span>}
                </div>
                <p className="mt-1 h-5 text-xs font-semibold text-accent-text dark:text-accent">
                  {withCode
                    ? `With ${quote!.code}, then the normal price`
                    : paidCard && cardFreeMonths > 0 ? `+ ${freeMonthsLabel(cardFreeMonths)} on your first subscription` : ""}
                </p>

                <div className="mt-5">{ctaFor(plan)}</div>

                <div className="mt-6 flex-1">
                  <ul className="space-y-3">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5 text-sm text-ink-700 dark:text-ink-300">
                        <Check size={16} className={cn("mt-0.5 shrink-0", featured ? "text-brand-600 dark:text-brand-300" : "text-brand-600/70 dark:text-brand-400/70")} />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  {/* Announced, not included yet: a clock, not a tick, and the note under it. */}
                  {plan.comingSoon && plan.comingSoon.length > 0 && (
                    <ul className="mt-4 space-y-3 border-t border-dashed border-ink-200 pt-4 dark:border-ink-700">
                      {plan.comingSoon.map((item) => (
                        <li key={item} className="flex items-start gap-2.5 text-sm text-ink-500 dark:text-ink-400">
                          <Clock size={16} className="mt-0.5 shrink-0 text-ink-500 dark:text-ink-400" />
                          <span>
                            {item}{" "}
                            <span className="ml-0.5 whitespace-nowrap rounded-full border border-ink-200 px-1.5 py-0.5 text-[10px] font-semibold text-ink-500 dark:border-ink-700 dark:text-ink-400">
                              Coming soon
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {plan.note && (
                    <p className="mt-3 text-[11px] leading-relaxed text-ink-500 dark:text-ink-400">
                      <span className="font-bold uppercase tracking-wide text-ink-600 dark:text-ink-300">{plan.note.label}:</span>{" "}
                      {plan.note.text}
                    </p>
                  )}
                </div>

                <p className="mt-6 text-[11px] leading-relaxed text-ink-500 dark:text-ink-400">
                  {plan.id === "free"
                    ? "No card needed. Two 4-minute sessions to try the panel."
                    : recurring && term === "weekly"
                      ? `One payment of ${formatMoney(recurring.amount, recurring.currency)} for 7 days. It doesn't renew.`
                    : recurring
                      ? billingMode === "auto_renew"
                        ? `${cardFreeMonths > 0 ? "The free month applies to your first subscription only. " : ""}Renews at ${formatMoney(recurring.amount, recurring.currency)} ${term === "annual" ? "a year" : "a month"} until you cancel.`
                        : `${cardFreeMonths > 0 ? "The free month applies to your first subscription only. " : ""}One-time payment. Renew manually${withCode ? ` at ${formatMoney(recurring.amount, recurring.currency)}` : ""} when your paid period ends.`
                      : billingMode === "auto_renew" ? "Renews automatically until you cancel." : "One-time payment. Renew manually when you are ready."}
                </p>
              </div>
            );
          })}
        </div>

        {/* Pay as you go: credit packs, shown only while they are on sale. */}
        {packs.length > 0 && (
          <section aria-labelledby="payg-heading" className="mx-auto mb-10 max-w-5xl">
            <div className="mb-5 text-center">
              <p className="eyebrow mb-2">No plan needed</p>
              <h2 id="payg-heading" className="font-display text-2xl font-semibold tracking-tight">Pay as you go</h2>
              <p className="mx-auto mt-2 max-w-2xl text-sm text-ink-500 dark:text-ink-400">
                Buy minutes and use them whenever you have a pitch coming up. Each session paid with minutes gets the
                Pro Founder features: up to 40 minutes, live market research and the full report and PDF.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {packs.map((pack) => {
                const approx = dollarEquivalent(pack);
                return (
                  <div key={pack.minutes} className="flex flex-col rounded-2xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900/60">
                    <p className="text-sm font-medium text-ink-700 dark:text-ink-300">{minutesLabel(pack.minutes)}</p>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
                      <span className="text-3xl font-semibold tracking-tight">{formatMoney(pack.amount, pack.currency)}</span>
                      {approx && (
                        <span className="text-sm font-medium text-ink-500 dark:text-ink-400" title="Value in US dollars at today's exchange rate">
                          {approx}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">{pricePerMinute(pack)} a minute · one payment</p>
                    <div className="mt-4">{packCta(pack)}</div>
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-center text-xs text-ink-500 dark:text-ink-400">
              1 credit = 1 minute of pitching · minutes you don&apos;t use come back · credits last 12 months
              {credits && credits.balance > 0 ? ` · you have ${minutesLabel(credits.balance)} left` : ""}
            </p>
          </section>
        )}

        {converted && (
          <p className="mx-auto mb-8 max-w-xl text-center text-xs text-ink-500 dark:text-ink-400">
            The ≈ figure beside each price in {currencyName(shownCurrency)} is its value in US dollars at today's exchange rate.
            A plan keeps the amount you subscribed at for as long as it renews.
          </p>
        )}

        <p className="mb-16 flex flex-wrap items-center justify-center gap-1.5 text-center text-sm text-ink-500 dark:text-ink-400">
          <Users size={16} className="text-ink-400" />
          Running an accelerator, hub or cohort?
          <Link to="/support" className="font-semibold text-ink-900 underline underline-offset-4 hover:text-brand-700 dark:text-ink-100 dark:hover:text-brand-300">
            See Hubs & Accelerators
          </Link>
        </p>

        {/* Full comparison */}
        <h2 id="compare-plans-title" className="mb-3 text-base font-semibold">Compare plans in detail</h2>
        <p className="mb-2 text-xs text-ink-500 dark:text-ink-400 sm:hidden">
          Swipe sideways to compare every plan. Feature names stay pinned on the left.
        </p>
        {/* Focusable so keyboard users can scroll it sideways too; the global
            :focus-visible rule in index.css draws its ring in both themes. */}
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="compare-plans-title"
          className="overflow-x-auto rounded-2xl border border-ink-200 bg-white dark:border-ink-800 dark:bg-ink-900/60"
        >
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50 dark:border-ink-800 dark:bg-ink-900/60">
                <th scope="col" className="sticky left-0 z-20 min-w-44 bg-ink-50 px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-ink-500 dark:bg-ink-900 dark:text-ink-400">Feature</th>
                <th scope="col" className="w-28 px-4 py-3 text-xs font-bold uppercase tracking-wider text-ink-500 dark:text-ink-400">Free</th>
                <th scope="col" className="w-28 px-4 py-3 text-xs font-bold uppercase tracking-wider text-ink-500 dark:text-ink-400">Founder</th>
                <th scope="col" className="w-32 px-4 py-3 text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">Pro Founder</th>
                <th scope="col" className="w-32 px-4 py-3 text-xs font-bold uppercase tracking-wider text-ink-500 dark:text-ink-400">Hubs & Accelerators</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((row, i) => (
                <tr
                  key={row.label}
                  className={cn(
                    "border-b border-ink-100 last:border-0 dark:border-ink-800/60",
                    i % 2 === 1 && "bg-ink-50/40 dark:bg-ink-900/30",
                  )}
                >
                  <th scope="row" className={cn("sticky left-0 z-10 min-w-44 px-4 py-3 text-left font-medium text-ink-700 dark:text-ink-300", i % 2 === 1 ? "bg-ink-50 dark:bg-ink-900" : "bg-white dark:bg-ink-900")}>{row.label}</th>
                  <td className="px-4 py-3 text-center"><Cell value={row.free} /></td>
                  <td className="px-4 py-3 text-center"><Cell value={row.founder} /></td>
                  <td className="bg-brand-50/40 px-4 py-3 text-center dark:bg-brand-500/5"><Cell value={row.pro} /></td>
                  <td className="px-4 py-3 text-center"><Cell value={row.enterprise} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-4 text-xs text-ink-500 dark:text-ink-400">
          New accounts start on the Free plan: two sessions of four minutes each, and every report you generate
          stays readable. Upgrade, or buy a 1-week pass, whenever you need more sessions, longer sessions, the PDF
          report or the Pro tools. Hubs & Accelerators is priced custom per seat or cohort.
        </p>

        {/* Roadmap — deliberately OUTSIDE the comparison table, so nothing here
            sits in a column next to a price. */}
        <section className="mt-8 rounded-2xl border border-dashed border-ink-300 p-6 dark:border-ink-700 sm:p-7">
          <div className="mb-2 flex items-center gap-2">
            <Hammer size={15} className="text-ink-500 dark:text-ink-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-500 dark:text-ink-400">
              In development — not included in any plan
            </h2>
          </div>
          <p className="mb-5 max-w-2xl text-xs text-ink-500 dark:text-ink-400">
            None of this is built yet, none of it is purchasable, and nothing on this page charges you for it.
          </p>
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {IN_DEVELOPMENT.map((f) => (
              <li key={f.label} className="flex items-start gap-2.5">
                <Sparkles size={14} className="mt-0.5 shrink-0 text-ink-300 dark:text-ink-600" />
                <div>
                  <p className="text-xs font-bold text-ink-700 dark:text-ink-300">{f.label}</p>
                  <p className="text-xs text-ink-500 dark:text-ink-400">{f.blurb}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="mt-10 border-t border-ink-100 dark:border-ink-800/60">
        <div className="mx-auto flex max-w-295 flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-ink-500 dark:text-ink-400 sm:flex-row sm:px-7">
          <span>© {new Date().getFullYear()} PitchNest · Payments by Flutterwave</span>
          <div className="flex gap-4">
            <Link to="/privacy" className="hover:text-brand-600 dark:hover:text-brand-400">Privacy</Link>
            <Link to="/terms" className="hover:text-brand-600 dark:hover:text-brand-400">Terms</Link>
            <Link to="/refunds" className="hover:text-brand-600 dark:hover:text-brand-400">Refunds</Link>
            <Link to="/support" className="hover:text-brand-600 dark:hover:text-brand-400">Support</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
