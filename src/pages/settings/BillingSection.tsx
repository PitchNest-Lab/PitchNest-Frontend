import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Gift, Loader2 } from 'lucide-react';
import { useBilling, type CreditPack } from '../../contexts/BillingContext';
import { formatDate, formatMoney, freeMonthsLabel, hasPaidPlan, minutesLabel, planName, termPeriod } from '../../lib/billing';
import { CONTACT_EMAIL } from '../../lib/legal';
import { getPlans } from '../../lib/plans';
import { PRICING_PATH } from '../../lib/routes';
import { accentButton, dangerButton, primaryButton, SectionHeader, secondaryButton, SettingsGroup } from './shared';

const PLAN_CARD_ID: Record<string, 'free' | 'founder' | 'pro'> = { free: 'free', prep: 'founder', pro: 'pro' };

export default function BillingSection() {
  const { info, loaded, cancelSubscription, buyCredits } = useBilling();
  const [buying, setBuying] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const paid = hasPaidPlan(info);
  const sub = info.subscription;
  const renewing = paid && sub?.autoRenew === true;
  // Cancelling stays available whenever Flutterwave may still charge, even if
  // the paid period recorded here has ended (the two can disagree for a while).
  const canCancel = sub?.autoRenew === true;
  const showOffer = !paid && info.offer.eligible && info.offer.freeMonths > 0;
  const displayPlan = paid ? info.plan : info.isTrial ? 'pro' : 'free';
  const features = useMemo(
    () => getPlans({ amount: null, currency: null, days: null }).find((p) => p.id === PLAN_CARD_ID[displayPlan])?.features ?? [],
    [displayPlan],
  );

  // Pay as you go: minutes the founder has, and the packs on sale.
  const credits = info.credits;
  const packsOnSale = info.packs.filter((pack) => pack.purchasable);
  const unlimited = paid && !info.expiresAt;
  const showCredits = Boolean(credits && (credits.balance > 0 || credits.held > 0)) || (packsOnSale.length > 0 && !unlimited);
  const buyPack = async (pack: CreditPack) => {
    setBuying(pack.minutes);
    // On success the browser leaves for Flutterwave, so only failure clears this.
    const ok = await buyCredits({ minutes: pack.minutes, currency: pack.currency });
    if (!ok) setBuying(null);
  };

  const confirmCancel = async () => {
    setCancelling(true);
    const result = await cancelSubscription();
    setCancelling(false);
    setConfirming(false);
    setNotice(
      result.ok
        ? { tone: 'ok', text: `Auto-renew is off. You keep ${planName(info.plan)} until ${formatDate(info.expiresAt)}.` }
        : { tone: 'error', text: result.message || "Couldn't cancel right now. Please try again." },
    );
  };

  if (!loaded) {
    return (
      <>
        <SectionHeader title="Billing" description="Your plan and payments." />
        <div className="flex min-h-[30vh] items-center justify-center" role="status" aria-label="Loading">
          <Loader2 size={20} className="animate-spin text-ink-400" />
        </div>
      </>
    );
  }

  const pass = paid && sub?.status === 'active' && sub.term === 'weekly';
  const freeSessions = info.freeSessions;
  let status: string;
  if (paid && sub && sub.autoRenew) {
    const price = `${formatMoney(sub.amount, sub.currency)} a ${termPeriod(sub.term)}`;
    status = `Renews automatically at ${price}.${sub.nextChargeAt ? ` Next payment around ${formatDate(sub.nextChargeAt)}.` : ''}`;
  } else if (pass) {
    status = `1-week pass. Ends on ${formatDate(info.expiresAt)}; it doesn't renew. Buy another week, or subscribe, to keep practising.`;
  } else if (paid && sub && sub.billingMode === 'manual') {
    status = `Manual renewal. Renew before ${formatDate(info.expiresAt)} to keep access.`;
  } else if (paid && sub && !sub.autoRenew) {
    status = `Auto-renew is off. You keep this plan until ${formatDate(info.expiresAt)}, then move to Free.`;
  } else if (paid) {
    status = info.expiresAt ? `Active until ${formatDate(info.expiresAt)}. This plan doesn't renew.` : "Your plan doesn't expire.";
  } else if (canCancel) {
    status = "Your paid period has ended, but your subscription is still set to renew. Cancel it below if you don't want to be charged again.";
  } else if (info.isTrial) {
    status = `Full Pro access during your free trial. ${info.trialDaysRemaining} day${info.trialDaysRemaining === 1 ? '' : 's'} left.`;
  } else if (freeSessions) {
    const left = Math.max(0, freeSessions.limit - freeSessions.used);
    const minutes = info.credits?.balance ?? 0;
    status = left > 0
      ? `${left} of ${freeSessions.limit} free sessions left, 4 minutes each.`
      : minutes >= 5
        ? `You've used your ${freeSessions.limit} free sessions. Your ${minutesLabel(minutes)} below pay for your next sessions.`
        : `You've used your ${freeSessions.limit} free sessions. Subscribe, or get a 1-week pass, to keep practising.`;
  } else {
    status = '2 free sessions in total, 4 minutes each.';
  }

  const badge = renewing ? 'Active' : pass ? '1-week pass' : paid && sub?.billingMode === 'manual' ? 'Manual renewal' : paid && sub ? 'Ends soon' : paid ? 'Active' : info.isTrial ? 'Trial' : null;

  return (
    <>
      <SectionHeader title="Billing" description="Your plan and payments." />

      {showOffer && (
        <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-accent/70 bg-accent-soft p-5 dark:border-accent/25 dark:bg-accent/5 sm:flex-row sm:items-center">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
            <Gift size={20} />
          </span>
          <div className="flex-1">
            <p className="text-sm font-semibold text-ink-900 dark:text-ink-100">
              Your first subscription comes with {freeMonthsLabel(info.offer.freeMonths)}
            </p>
            <p className="mt-0.5 text-xs text-ink-600 dark:text-ink-400">
              Pay for any plan and we add the extra time on top. It renews at the normal price after that, and you can cancel any time.
            </p>
          </div>
          <Link to={PRICING_PATH} className={accentButton}>See plans</Link>
        </div>
      )}

      <SettingsGroup title="Current plan">
        <div className="p-5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-semibold text-ink-900 dark:text-ink-100">
              {paid ? planName(info.plan) : info.isTrial ? 'Pro trial' : 'Free'}
            </h2>
            {badge && (
              <span className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
                {badge}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">{status}</p>
          {sub?.lastPaymentStatus === 'failed' && sub.autoRenew && (
            <p className="mt-2 text-sm text-spot-600 dark:text-spot-400">
              The latest renewal attempt was declined. Flutterwave may retry automatically; update your card or contact support if it continues.
            </p>
          )}
          {paid && info.expiresAt && renewing && (
            <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">Paid through {formatDate(info.expiresAt)}.</p>
          )}

          {features.length > 0 && (
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {features.map((feature) => (
                <li key={feature} className="flex items-start gap-2 text-sm text-ink-600 dark:text-ink-400">
                  <Check size={15} className="mt-0.5 shrink-0 text-positive-500" /> {feature}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            {!info.billingEnabled ? (
              <a href={`mailto:${CONTACT_EMAIL}?subject=Upgrade%20my%20PitchNest%20plan`} className={primaryButton}>
                Contact us to upgrade
              </a>
            ) : paid ? (
              <Link to={PRICING_PATH} className={secondaryButton}>Change plan</Link>
            ) : (
              <Link to={PRICING_PATH} className={primaryButton}>{showOffer ? 'Claim offer' : 'Upgrade'}</Link>
            )}
            {canCancel && info.billingEnabled && (
              <button type="button" onClick={() => setConfirming(true)} className={dangerButton}>
                Cancel subscription
              </button>
            )}
          </div>
          {notice && (
            <p className={notice.tone === 'ok' ? 'mt-3 text-sm text-positive-600 dark:text-positive-400' : 'mt-3 text-sm text-clay-600'}>
              {notice.text}
            </p>
          )}
        </div>
      </SettingsGroup>

      {showCredits && (
        <SettingsGroup title="Pay as you go">
          <div className="p-5">
            <h2 className="tabular text-lg font-semibold text-ink-950 dark:text-ink-50">{minutesLabel(credits?.balance ?? 0)} left</h2>
            <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">
              1 credit = 1 minute of pitching, with Pro Founder features for that session. Minutes you don't use come back.
              {credits && credits.held > 0 ? ` ${minutesLabel(credits.held)} are held by a session in progress.` : ''}
              {credits?.nextExpiryAt ? ` Your soonest minutes expire on ${formatDate(credits.nextExpiryAt)}.` : ''}
            </p>
            {paid && credits && credits.balance > 0 && (
              <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">Your plan covers your sessions now; your minutes wait until you need them.</p>
            )}
            {credits && credits.lots.length > 0 && (
              <ul className="mt-3 space-y-1 text-xs text-ink-600 dark:text-ink-400">
                {credits.lots.map((lot) => (
                  <li key={lot.id}>
                    {minutesLabel(lot.minutesLeft)} of {lot.minutesGranted} left · expires {formatDate(lot.expiresAt)}
                  </li>
                ))}
              </ul>
            )}
            {info.billingEnabled && !unlimited && packsOnSale.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {packsOnSale.map((pack) => (
                  <button
                    key={pack.minutes}
                    type="button"
                    disabled={buying !== null}
                    onClick={() => void buyPack(pack)}
                    className={`${secondaryButton} disabled:opacity-60`}
                  >
                    {buying === pack.minutes && <Loader2 size={14} className="animate-spin" />}
                    Buy {minutesLabel(pack.minutes)} · {formatMoney(pack.amount, pack.currency)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </SettingsGroup>
      )}

      <p className="px-1 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
        Payments are handled by Flutterwave. Automatic plans renew by card until you cancel; manual plans,
        1-week passes and minutes never charge again without your approval. Either way, you keep what you've paid for.
      </p>

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
          <div className="w-full max-w-sm rounded-2xl border border-ink-200 bg-white p-6 shadow-xl dark:border-ink-800 dark:bg-ink-900">
            <h2 id="cancel-title" className="text-lg font-semibold text-ink-900 dark:text-ink-100">Cancel your subscription?</h2>
            <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">
              You won't be charged again. You keep {planName(info.plan)} until {formatDate(info.expiresAt)}, then your account
              moves to Free. Your reports stay readable.
            </p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setConfirming(false)} className={`${secondaryButton} flex-1`}>
                Keep plan
              </button>
              <button
                type="button"
                onClick={confirmCancel}
                disabled={cancelling}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-clay-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-clay-700 disabled:opacity-50"
              >
                {cancelling ? <Loader2 size={16} className="animate-spin" /> : 'Cancel subscription'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
