import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "../contexts/AuthContext";
import { readBillingModes, readCurrencies, readPacks, type CreditPack } from "../hooks/usePublicPrice";
import { usePreferredCurrency } from "../lib/currency";

/**
 * Loads what the current account is entitled to and wires the "Upgrade" action
 * to a real checkout.
 *
 * Upgrade is deliberately a single function on one context rather than an
 * inline fetch in each paywall surface. Several places raise it (Pre-Pitch
 * Setup, the report page, Settings), and they all need the same behaviour:
 * ask the server to start a checkout for a chosen SKU, redirect to Flutterwave's
 * hosted page, and surface a failure without dumping the user at a dead end.
 *
 * Prices are loaded in the visitor's preferred currency (lib/currency), and a
 * checkout pays in the currency of the price the buyer was shown.
 */

export type PaidPlan = "prep" | "pro";
/** "weekly" is the 1-week pass: one payment for 7 days that never renews. */
export type BillingTerm = "weekly" | "monthly" | "annual";
export type BillingMode = "auto_renew" | "manual";

/** One purchasable SKU, priced server-side. */
export interface CatalogItem {
  plan: PaidPlan;
  term: BillingTerm;
  amount: number;
  currency: string;
  days: number;
  /** True only when the server will currently accept checkout for this SKU. */
  purchasable: boolean;
  billingModes: BillingMode[];
  /** On a converted price only: the dollar price it was converted from. */
  baseAmount?: number;
  baseCurrency?: string;
}

/** The auto-renewing subscription behind a paid plan. */
export interface SubscriptionInfo {
  plan: PaidPlan;
  term: BillingTerm;
  amount: number;
  currency: string;
  status: "active" | "cancelled";
  billingMode: BillingMode;
  lastPaymentStatus: "pending" | "successful" | "failed" | null;
  renewalFailureCount: number;
  /** True while Flutterwave will keep charging. */
  autoRenew: boolean;
  nextChargeAt: string | null;
  cancelledAt: string | null;
}

/** Free months added to a first subscription, and whether this user gets them. */
export interface OfferInfo {
  freeMonths: number;
  eligible: boolean;
}

interface BillingInfo {
  /** What the server says we have right now. */
  plan: "free" | "prep" | "pro";
  /** ISO timestamp when the paid period ends, or null if it never expires. */
  expiresAt: string | null;
  /** The free signup trial (full Pro access, no card). */
  isTrial: boolean;
  trialDaysRemaining: number;
  /** Whether a real checkout is even possible (FLW keys configured). */
  billingEnabled: boolean;
  /** Headline price (Pro monthly), for single-number surfaces. */
  price: {
    amount: number;
    currency: string;
    days: number;
  } | null;
  /** Every configured SKU (plan × term), including checkout availability. */
  catalog: CatalogItem[];
  /** Currencies the server can price in right now, dollars first. */
  currencies: string[];
  /** The active subscription, else the most recent one; null if none ever. */
  subscription: SubscriptionInfo | null;
  offer: OfferInfo;
  /** A discount code is switched on (staff tools), so the pricing page shows its code box. */
  discountCodes: boolean;
  /** Free plan only: how many of its sessions (2 in total) are used. Null otherwise or unknown. */
  freeSessions: FreeSessions | null;
  /** Pay-as-you-go credit packs on sale; empty while packs are not sold. */
  packs: CreditPack[];
  /** The founder's minutes, whatever their plan. Null when unknown. */
  credits: CreditInfo | null;
}

export interface FreeSessions {
  used: number;
  limit: number;
}

export type { CreditPack };

/** One purchase (or grant) of minutes, with what is left of it. */
export interface CreditLot {
  id: string;
  source: "purchase" | "grant";
  txRef: string | null;
  minutesGranted: number;
  minutesLeft: number;
  expiresAt: string;
  createdAt: string;
}

/** Pay-as-you-go minutes: 1 credit = 1 minute of pitching; each purchase lasts 12 months. */
export interface CreditInfo {
  /** Minutes the founder can spend now. */
  balance: number;
  /** Minutes held by a session that is still running. */
  held: number;
  /** When the soonest unused minutes expire. */
  nextExpiryAt: string | null;
  lots: CreditLot[];
}

const DEFAULT_INFO: BillingInfo = {
  plan: "free",
  expiresAt: null,
  isTrial: false,
  trialDaysRemaining: 0,
  billingEnabled: false,
  price: null,
  catalog: [],
  currencies: [],
  subscription: null,
  offer: { freeMonths: 0, eligible: false },
  discountCodes: false,
  freeSessions: null,
  packs: [],
  credits: null,
};

function readCredits(raw: any): CreditInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const balance = Number(raw.balance);
  const held = Number(raw.held);
  if (!Number.isInteger(balance) || balance < 0) return null;
  const lots: CreditLot[] = Array.isArray(raw.lots)
    ? raw.lots.flatMap((lot: any) =>
        typeof lot?.id === "string" && Number.isInteger(lot?.minutesLeft) && Number.isInteger(lot?.minutesGranted)
          ? [{
              id: lot.id,
              source: lot.source === "grant" ? "grant" : "purchase",
              txRef: typeof lot.txRef === "string" ? lot.txRef : null,
              minutesGranted: lot.minutesGranted,
              minutesLeft: lot.minutesLeft,
              expiresAt: String(lot.expiresAt),
              createdAt: String(lot.createdAt),
            } satisfies CreditLot]
          : [])
    : [];
  return {
    balance,
    held: Number.isInteger(held) && held > 0 ? held : 0,
    nextExpiryAt: typeof raw.nextExpiryAt === "string" ? raw.nextExpiryAt : null,
    lots,
  };
}

function readFreeSessions(raw: any): FreeSessions | null {
  const used = Number(raw?.used);
  const limit = Number(raw?.limit);
  return Number.isInteger(used) && used >= 0 && Number.isInteger(limit) && limit > 0 ? { used, limit } : null;
}

function readOffer(raw: any): OfferInfo {
  const freeMonths = Number(raw?.freeMonths);
  return {
    freeMonths: Number.isInteger(freeMonths) && freeMonths > 0 ? freeMonths : 0,
    eligible: raw?.eligible === true,
  };
}

interface BillingContextValue {
  info: BillingInfo;
  /** True once the plan endpoint has answered (so we never flash "free"). */
  loaded: boolean;
  /**
   * Starts a purchase. Defaults to the headline Pro monthly in dollars; pass a
   * selection to buy a different SKU, and the currency of the price the buyer
   * was shown. Returns false if it couldn't, having already told the user why.
   * When true the caller should expect a redirect.
   */
  upgrade: (selection?: { plan?: PaidPlan; term?: BillingTerm; currency?: string; billingMode?: BillingMode; discountCode?: string }) => Promise<boolean>;
  /**
   * Buys a pack of minutes (a one-time payment) in the currency of the price
   * the buyer was shown. Same contract as upgrade: false if it couldn't, true
   * when the browser is about to leave for the checkout.
   */
  buyCredits: (selection: { minutes: number; currency?: string }) => Promise<boolean>;
  /** Turns off auto-renew. Paid time already bought is kept. */
  cancelSubscription: () => Promise<{ ok: boolean; message?: string }>;
  refresh: () => Promise<void>;
}

const BillingContext = createContext<BillingContextValue>({
  info: DEFAULT_INFO,
  loaded: false,
  upgrade: async () => false,
  buyCredits: async () => false,
  cancelSubscription: async () => ({ ok: false }),
  refresh: async () => {},
});

export function useBilling() {
  return useContext(BillingContext);
}

/**
 * Leaves for the hosted checkout our API returned, after checking the link.
 * The live site only ever leaves for Flutterwave's live checkout. Local and
 * DEV builds use Flutterwave's test mode, whose page is hosted elsewhere, so
 * there any https link from our own API is accepted.
 */
function followPaymentLink(body: any): boolean {
  let paymentUrl: URL;
  try {
    paymentUrl = new URL(String(body?.paymentLink || ""));
  } catch {
    console.error("checkout returned an invalid paymentLink");
    window.alert("Couldn't start checkout. Please try again in a moment.");
    return false;
  }
  const liveSite = /(^|\.)pitchnest\.app$/.test(window.location.hostname);
  if (
    paymentUrl.protocol !== "https:" ||
    (liveSite && paymentUrl.hostname !== "checkout.flutterwave.com") ||
    paymentUrl.username ||
    paymentUrl.password
  ) {
    console.error("checkout returned an untrusted paymentLink origin");
    window.alert("Couldn't start checkout. Please try again in a moment.");
    return false;
  }
  window.location.assign(paymentUrl.toString());
  return true;
}

export const BillingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authFetch } = useAuth();
  const preferredCurrency = usePreferredCurrency();
  const [info, setInfo] = useState<BillingInfo>(DEFAULT_INFO);
  const [loaded, setLoaded] = useState(false);
  // The account `info` was loaded for. The signed-out defaults (billing off,
  // no prices) must never stand in for a signed-in account's plan while it loads.
  const loadedFor = useRef<unknown>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await authFetch(`/api/billing/plan?currency=${encodeURIComponent(preferredCurrency)}`);
      if (!res.ok) {
        console.warn("billing/plan failed with", res.status);
        setInfo(DEFAULT_INFO);
        return;
      }
      const body = await res.json();
      setInfo({
        plan: body.plan ?? "free",
        expiresAt: body.expiresAt ?? null,
        isTrial: body.isTrial === true,
        trialDaysRemaining: Number(body.trialDaysRemaining) || 0,
        billingEnabled: !!body.billingEnabled,
        price: body.price ?? null,
        catalog: Array.isArray(body.catalog)
          ? body.catalog.map((item: any) => ({
              ...item,
              purchasable: item?.purchasable === true,
              billingModes: readBillingModes(item?.billingModes),
            }))
          : [],
        currencies: readCurrencies(body.currencies),
        subscription:
          body.subscription && typeof body.subscription === "object"
            ? {
                ...body.subscription,
                status: body.subscription.status === "cancelled" ? "cancelled" : "active",
                billingMode: body.subscription.billingMode === "manual" ? "manual" : "auto_renew",
                lastPaymentStatus:
                  body.subscription.lastPaymentStatus === "failed" || body.subscription.lastPaymentStatus === "pending"
                    ? body.subscription.lastPaymentStatus
                    : body.subscription.lastPaymentStatus === "successful" ? "successful" : null,
                renewalFailureCount: Number(body.subscription.renewalFailureCount) || 0,
              }
            : null,
        offer: readOffer(body.offer),
        discountCodes: body.discountCodes === true,
        freeSessions: readFreeSessions(body.freeSessions),
        packs: readPacks(body.packs),
        credits: readCredits(body.credits),
      });
    } catch (err) {
      console.warn("billing/plan threw:", err);
      setInfo(DEFAULT_INFO);
    } finally {
      setLoaded(true);
    }
  }, [authFetch, preferredCurrency]);

  // Keep the context in step with /me: the plan changes after checkout, on
  // expiry, and when an admin comps or revokes access. Skipped while logged
  // out — /api/billing/plan is an authenticated route, so an anonymous refresh
  // could only ever 401 (and did, on every landing-page load). A change of
  // preferred currency makes a new `refresh`, which re-prices the plan.
  useEffect(() => {
    if (!user?.id) {
      loadedFor.current = null;
      setInfo(DEFAULT_INFO);
      setLoaded(true);
      return;
    }
    if (loadedFor.current !== user.id) {
      // A sign-in (or a restored session): not loaded until this account's
      // plan answers. Later refreshes keep showing the plan they replace.
      loadedFor.current = user.id;
      setLoaded(false);
    }
    refresh();
  }, [user?.id, user?.plan, refresh]);

  const upgrade = useCallback(
    async (selection?: { plan?: PaidPlan; term?: BillingTerm; currency?: string; billingMode?: BillingMode; discountCode?: string }): Promise<boolean> => {
      try {
        // Only send keys the caller set; the server defaults the rest to the
        // headline Pro monthly in dollars. The amount is NEVER sent — the server
        // prices the SKU itself, in the currency named here.
        const payload: Record<string, string> = {};
        if (selection?.plan) payload.plan = selection.plan;
        if (selection?.term) payload.term = selection.term;
        if (selection?.currency) payload.currency = selection.currency;
        if (selection?.billingMode) payload.billingMode = selection.billingMode;
        // A code is priced and checked again on the server; it makes the
        // checkout a one-time payment.
        if (selection?.discountCode) payload.discountCode = selection.discountCode;
        const hasBody = Object.keys(payload).length > 0;

        const res = await authFetch("/api/billing/checkout", {
          method: "POST",
          headers: hasBody ? { "Content-Type": "application/json" } : undefined,
          body: hasBody ? JSON.stringify(payload) : undefined,
        });
        const body = await res.json().catch(() => ({}));

        if (!res.ok) {
          console.error("checkout failed:", res.status, body);
          window.alert(
            body?.message ||
              "Couldn't start checkout right now. Please try again in a moment.",
          );
          return false;
        }

        // Deliberately NO optimistic upgrade: nothing is paid yet. Pro/Prep is
        // granted only after the server verifies the payment with Flutterwave
        // (on return, or by the webhook).
        return followPaymentLink(body);
      } catch (err) {
        console.error("upgrade threw:", err);
        window.alert("Couldn't start checkout. Please try again in a moment.");
        return false;
      }
    },
    [authFetch],
  );

  const buyCredits = useCallback(
    async (selection: { minutes: number; currency?: string }): Promise<boolean> => {
      try {
        // The amount is NEVER sent: the server prices the pack itself, in the
        // currency named here.
        const res = await authFetch("/api/billing/credits/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            minutes: selection.minutes,
            ...(selection.currency ? { currency: selection.currency } : {}),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          console.error("credit checkout failed:", res.status, body);
          window.alert(body?.message || "Couldn't start checkout right now. Please try again in a moment.");
          return false;
        }
        // Minutes are added only after the server verifies the payment.
        return followPaymentLink(body);
      } catch (err) {
        console.error("buyCredits threw:", err);
        window.alert("Couldn't start checkout. Please try again in a moment.");
        return false;
      }
    },
    [authFetch],
  );

  const cancelSubscription = useCallback(async () => {
    try {
      const res = await authFetch("/api/billing/subscription/cancel", { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, message: body?.error || "Couldn't cancel right now. Please try again." };
      await refresh();
      return { ok: true };
    } catch {
      return { ok: false, message: "Couldn't cancel right now. Please try again." };
    }
  }, [authFetch, refresh]);

  const value = useMemo(
    () => ({ info, loaded, upgrade, buyCredits, cancelSubscription, refresh }),
    [info, loaded, upgrade, buyCredits, cancelSubscription, refresh],
  );

  return <BillingContext.Provider value={value}>{children}</BillingContext.Provider>;
};
