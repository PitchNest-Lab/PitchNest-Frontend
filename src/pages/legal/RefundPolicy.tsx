import React from 'react';
import { Link } from 'react-router-dom';
import LegalLayout from '../../components/LegalLayout';
import { CONTACT_EMAIL, REFUNDS_LAST_UPDATED } from '../../lib/legal';

export default function RefundPolicy() {
  return (
    <LegalLayout title="Refunds & Cancellations" lastUpdated={REFUNDS_LAST_UPDATED}>
      <p>
        This policy explains how cancelling and refunds work for PitchNest plans. It forms part of our{' '}
        <Link to="/terms">Terms of Service</Link>.
      </p>

      <h2>1. Free plan</h2>
      <p>
        New accounts start on the Free plan: two practice sessions of four minutes each. No card is needed and nothing
        is charged, so there is nothing to refund. Accounts that were given a free trial of Pro access before November 4, 2026 keep it until it ends, then move to
        the Free plan unless they subscribe.
      </p>

      <h2>2. How plans renew</h2>
      <ul>
        <li>
          <strong>Automatic renewal:</strong> your card is charged at the start of each period, monthly or yearly, until
          you cancel.
        </li>
        <li>
          <strong>Manual renewal:</strong> you pay once for a period. Nothing is charged again unless you start another
          payment.
        </li>
        <li>
          <strong>1-week pass:</strong> you pay once for 7 days of a plan. It never renews; you can buy another week
          whenever you need one.
        </li>
        <li>
          <strong>Pay-as-you-go minutes:</strong> you pay once for a pack of minutes (1 credit = 1 minute of a practice
          session). A pack never renews, and its minutes last 12 months from the day you buy it.
        </li>
      </ul>
      <p>
        The price, currency and renewal option are shown before you pay. A plan keeps the amount you subscribed at for
        as long as it renews.
      </p>

      <h2>3. Cancelling</h2>
      <p>
        You can cancel automatic renewal at any time in Settings, under Billing. Future charges stop, and you keep your
        plan until the end of the period you have paid for. A manual plan, a 1-week pass or a pack of minutes has nothing
        to cancel: it ends when its paid period ends, or when its minutes are used or expire.
      </p>

      <h2>4. Refunds</h2>
      <ul>
        <li>
          <strong>Your first monthly or yearly plan:</strong> if PitchNest isn&apos;t right for you, ask within 7 days of
          your first payment for a monthly or yearly plan and we will refund it in full.
        </li>
        <li>
          <strong>1-week pass:</strong> ask within 48 hours of buying it and we will refund it in full.
        </li>
        <li>
          <strong>Pack of minutes:</strong> ask within 48 hours of buying it, before any of its minutes are used, and we
          will refund it in full. A pack whose minutes have been used is not refundable.
        </li>
        <li>
          <strong>After that:</strong> later payments, including renewals, are not refundable, and we don&apos;t refund
          unused time in a period or unused minutes, including after you cancel. If you don&apos;t want another period,
          cancel before your renewal date.
        </li>
        <li>
          <strong>Mistaken or duplicate charges:</strong> if you were charged twice for the same period, or charged after
          cancelling, we refund the extra charge in full.
        </li>
      </ul>

      <h2>5. How refunds are paid</h2>
      <p>
        Refunds go back to the original payment method through our payment provider, Flutterwave, in the currency you
        paid. They usually arrive within 5 to 10 business days, depending on your bank. When a payment is refunded, the
        paid access or minutes it bought end.
      </p>

      <h2>6. How to ask</h2>
      <p>
        Email <a href={`mailto:${CONTACT_EMAIL}?subject=Refund%20request`}>{CONTACT_EMAIL}</a> from the address on your
        account, with the date and amount of the payment, and the payment reference if you have it. Deleting your account
        does not request a refund by itself, so ask for any refund you are owed first.
      </p>

      <h2>7. Your rights</h2>
      <p>This policy does not limit any rights you have under the consumer law where you live.</p>
    </LegalLayout>
  );
}
