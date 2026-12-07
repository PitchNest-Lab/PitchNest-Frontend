import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

/**
 * The subscription model (owner's decision, 5 Dec 2026): Founder $15 a month or
 * $6 for a week, Pro Founder $25 or $10 for a week, the 1-week pass never
 * renews, and Free is 2 sessions in total of 4 minutes each. Every price here
 * comes from a synthetic server catalogue, as it does in the app.
 */

const { billingState, upgradeMock, showUpgradeMock, authState, publicPriceState } = vi.hoisted(() => ({
  billingState: { current: null as any },
  upgradeMock: vi.fn(async (_selection?: unknown) => true),
  showUpgradeMock: vi.fn(),
  authState: { current: { user: null as any, authFetch: vi.fn() } },
  publicPriceState: { current: null as any },
}));

vi.mock('../../contexts/BillingContext', () => ({
  useBilling: () => ({ info: billingState.current, loaded: true, upgrade: upgradeMock, cancelSubscription: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => authState.current,
}));
vi.mock('../../hooks/usePublicPrice', () => ({
  usePublicPrice: () => publicPriceState.current,
}));
vi.mock('../../components/ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('../../components/Logo', () => ({ LogoLink: () => null }));

import { getPlans } from '../../lib/plans';
import { FREE_SESSION_MINUTES, planDurations } from '../../lib/entitlements';
import { termPeriod } from '../../lib/billing';
import { UpgradeProvider, useUpgrade } from '../../components/ui/UpgradeModal';
import PricingPage from '../../pages/PricingPage';

function item(plan: 'prep' | 'pro', term: 'weekly' | 'monthly' | 'annual', amount: number) {
  return {
    plan,
    term,
    amount,
    currency: 'USD',
    days: term === 'weekly' ? 7 : term === 'monthly' ? 30 : 365,
    purchasable: true,
    billingModes: term === 'weekly' ? ['manual'] : ['auto_renew', 'manual'],
  };
}

const CATALOG = [
  item('prep', 'weekly', 6),
  item('prep', 'monthly', 15),
  item('prep', 'annual', 150),
  item('pro', 'weekly', 10),
  item('pro', 'monthly', 25),
  item('pro', 'annual', 250),
];

function billingInfo(overrides: Record<string, unknown> = {}) {
  return {
    plan: 'free',
    expiresAt: null,
    isTrial: false,
    trialDaysRemaining: 0,
    billingEnabled: true,
    price: { amount: 25, currency: 'USD', days: 30 },
    catalog: CATALOG,
    currencies: ['USD'],
    subscription: null,
    offer: { freeMonths: 0, eligible: false },
    discountCodes: false,
    freeSessions: { used: 1, limit: 2 },
    packs: [],
    credits: null,
    ...overrides,
  };
}

beforeEach(() => {
  billingState.current = billingInfo();
  authState.current = { user: null, authFetch: vi.fn() };
  publicPriceState.current = {
    amount: 25,
    currency: 'USD',
    days: 30,
    catalog: CATALOG,
    currencies: ['USD'],
    billingEnabled: true,
    freeMonths: 0,
    discountCodes: false,
    packs: [],
    loaded: true,
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('plan catalogue', () => {
  it('describes Free as 2 sessions of 4 minutes', () => {
    const free = getPlans({ amount: null, currency: null, days: null }).find((plan) => plan.id === 'free')!;
    expect(free.features).toContain('2 free live sessions (4 min each)');
    expect(free.features.join(' ')).not.toMatch(/week/);
  });

  it('shows the monthly price with the 1-week pass under it, both from the server', () => {
    const plans = getPlans({ amount: 25, currency: 'USD', days: 30, catalog: CATALOG });
    const founder = plans.find((plan) => plan.id === 'founder')!;
    const pro = plans.find((plan) => plan.id === 'pro')!;
    expect(founder.price).toBe('$15 /mo');
    expect(founder.weekPrice).toBe('or $6 for 1 week');
    expect(pro.price).toBe('$25 /mo');
    expect(pro.weekPrice).toBe('or $10 for 1 week');
    // No catalogue, no invented number.
    expect(getPlans({ amount: null, currency: null, days: null }).find((plan) => plan.id === 'pro')!.weekPrice).toBe('');
  });

  it('pins Free to 4 minutes and keeps the paid lengths', () => {
    expect(FREE_SESSION_MINUTES).toBe(4);
    expect(planDurations('free')).toEqual([4]);
    expect(planDurations('prep')).toEqual([10, 20]);
    expect(planDurations('pro')).toEqual([10, 20, 30, 40]);
    expect(planDurations('free', true)).toEqual([10, 20, 30, 40]);
  });

  it('names the period each term buys', () => {
    expect([termPeriod('weekly'), termPeriod('monthly'), termPeriod('annual')]).toEqual(['week', 'month', 'year']);
  });
});

function Trigger({ reason, detail }: { reason: any; detail?: any }) {
  const { showUpgrade } = useUpgrade();
  return <button type="button" onClick={() => showUpgrade(reason, detail)}>open prompt</button>;
}

function renderPrompt(reason: string, detail?: Record<string, unknown>) {
  render(
    <MemoryRouter>
      <UpgradeProvider>
        <Trigger reason={reason} detail={detail} />
      </UpgradeProvider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText('open prompt'));
  return screen.getByRole('dialog');
}

describe('upgrade prompt', () => {
  it('says the free session has ended and offers a week or a month of Pro Founder', async () => {
    const dialog = renderPrompt('free_ended', { used: 1, limit: 2 });
    expect(within(dialog).getByText('Your free session has ended')).toBeTruthy();
    expect(within(dialog).getByText(/You have 1 free session left\./)).toBeTruthy();
    expect(within(dialog).getByText(/short report is on its way/)).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: 'Compare plans' }).getAttribute('href')).toBe('/pricing');

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /1 week · \$10/ }));
    });
    expect(upgradeMock).toHaveBeenCalledWith({ plan: 'pro', term: 'weekly', currency: 'USD', billingMode: 'manual' });
  });

  it('says when the last free session is used, and a month starts on automatic renewal for dollars', async () => {
    const dialog = renderPrompt('free_ended', { used: 2, limit: 2 });
    expect(within(dialog).getByText(/That was your last free session\./)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /1 month · \$25/ }));
    });
    expect(upgradeMock).toHaveBeenCalledWith({ plan: 'pro', term: 'monthly', currency: 'USD', billingMode: 'auto_renew' });
  });

  it('explains a refused third session', () => {
    const dialog = renderPrompt('sessions', { used: 2, limit: 2 });
    expect(within(dialog).getByText("You've used your 2 free sessions")).toBeTruthy();
    expect(within(dialog).getByText(/2 sessions of 4 minutes/)).toBeTruthy();
  });

  it('drops the 1-week button when the server does not sell the pass', () => {
    billingState.current = billingInfo({ catalog: CATALOG.map((entry) => entry.term === 'weekly' ? { ...entry, purchasable: false } : entry) });
    const dialog = renderPrompt('free_ended');
    expect(within(dialog).queryByRole('button', { name: /1 week/ })).toBeNull();
    expect(within(dialog).getByRole('button', { name: /1 month · \$25/ })).toBeTruthy();
  });
});

describe('pricing page', () => {
  function renderPricing() {
    return render(
      <MemoryRouter initialEntries={['/pricing']}>
        <PricingPage />
      </MemoryRouter>,
    );
  }

  it('offers 1 week, Monthly and Yearly, and a pass never renews', () => {
    renderPricing();
    const periods = screen.getByRole('radiogroup', { name: 'Billing period' });
    expect(within(periods).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['1 week', 'Monthly', 'YearlySave 17%']);

    // Monthly by default, with the new prices.
    expect(screen.getByText('$15')).toBeTruthy();
    expect(screen.getByText('$25')).toBeTruthy();

    fireEvent.click(within(periods).getByRole('radio', { name: '1 week' }));
    expect(screen.getByText('$6')).toBeTruthy();
    expect(screen.getByText('$10')).toBeTruthy();
    expect(screen.getAllByText('/ week')).toHaveLength(2);
    expect(screen.getByText('One payment of $10 for 7 days. It doesn\'t renew.')).toBeTruthy();
    expect(screen.getByText(/A 1-week pass is one payment for 7 days/)).toBeTruthy();
    // One-time only: there is no renewal choice to make.
    expect(screen.queryByRole('radiogroup', { name: 'Renewal option' })).toBeNull();
  });

  it('compares Free as 2 sessions in total of 4 minutes', () => {
    renderPricing();
    const row = (label: string) => screen.getByRole('rowheader', { name: label }).closest('tr')!;
    expect(within(row('Practice sessions')).getByText('2 in total')).toBeTruthy();
    expect(within(row('Session length')).getByText('4 min')).toBeTruthy();
  });

  it('starts a one-time weekly checkout for a signed-in founder', async () => {
    authState.current = { user: { id: 7, accountType: 'user', plan: 'free' }, authFetch: vi.fn() };
    renderPricing();
    fireEvent.click(screen.getByRole('radio', { name: '1 week' }));
    const passButtons = screen.getAllByRole('button', { name: 'Get a 1-week pass' });
    expect(passButtons).toHaveLength(2);
    await act(async () => {
      fireEvent.click(passButtons[passButtons.length - 1]);
    });
    await waitFor(() => expect(upgradeMock).toHaveBeenCalled());
    expect(upgradeMock.mock.calls[0][0]).toMatchObject({ term: 'weekly', billingMode: 'manual', currency: 'USD' });
  });

  it('does not sell a pass on top of a plan that renews automatically', () => {
    authState.current = { user: { id: 7, accountType: 'user', plan: 'prep' }, authFetch: vi.fn() };
    billingState.current = billingInfo({
      plan: 'prep',
      expiresAt: '2027-01-05T00:00:00.000Z',
      freeSessions: null,
      subscription: {
        plan: 'prep', term: 'monthly', amount: 15, currency: 'USD', status: 'active', billingMode: 'auto_renew',
        lastPaymentStatus: 'successful', renewalFailureCount: 0, autoRenew: true, nextChargeAt: null, cancelledAt: null,
      },
    });
    renderPricing();
    fireEvent.click(screen.getByRole('radio', { name: '1 week' }));
    expect(screen.getAllByText('Your plan already renews').length).toBeGreaterThan(0);
  });
});
