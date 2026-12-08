import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

/**
 * Pay-as-you-go credits on the website (owner decision, 6 Dec 2026): packs of
 * 30, 60 or 150 minutes for $5, $9 or $20, 1 credit = 1 minute, minutes last
 * 12 months. Every price comes from a synthetic server answer.
 */

const { billingState, upgradeMock, buyCreditsMock, refreshMock, authState, publicPriceState } = vi.hoisted(() => ({
  billingState: { current: null as any },
  upgradeMock: vi.fn(async (_selection?: unknown) => true),
  buyCreditsMock: vi.fn(async (_selection?: unknown) => true),
  refreshMock: vi.fn(async () => {}),
  authState: { current: { user: null as any, authFetch: vi.fn(), refreshUser: vi.fn(async () => {}) } },
  publicPriceState: { current: null as any },
}));

vi.mock('../../contexts/BillingContext', () => ({
  useBilling: () => ({
    info: billingState.current, loaded: true, upgrade: upgradeMock, buyCredits: buyCreditsMock,
    cancelSubscription: vi.fn(), refresh: refreshMock,
  }),
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => authState.current,
}));
vi.mock('../../hooks/usePublicPrice', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../hooks/usePublicPrice')>()),
  usePublicPrice: () => publicPriceState.current,
}));
vi.mock('../../components/ThemeToggle', () => ({ ThemeToggle: () => null }));
vi.mock('../../components/Logo', () => ({ LogoLink: () => null }));
vi.mock('../../lib/authStorage', () => ({ getAuthToken: () => 'test-token' }));

import { readPacks } from '../../hooks/usePublicPrice';
import { minutesLabel, pricePerMinute } from '../../lib/billing';
import { UpgradeProvider, useUpgrade } from '../../components/ui/UpgradeModal';
import PricingPage from '../../pages/PricingPage';
import BillingSection from '../../pages/settings/BillingSection';
import BillingReturn from '../../pages/BillingReturn';

const PACKS = [
  { minutes: 30, amount: 5, currency: 'USD', purchasable: true },
  { minutes: 60, amount: 9, currency: 'USD', purchasable: true },
  { minutes: 150, amount: 20, currency: 'USD', purchasable: true },
];

function billingInfo(overrides: Record<string, unknown> = {}) {
  return {
    plan: 'free',
    expiresAt: null,
    isTrial: false,
    trialDaysRemaining: 0,
    billingEnabled: true,
    price: { amount: 25, currency: 'USD', days: 30 },
    catalog: [],
    currencies: ['USD'],
    subscription: null,
    offer: { freeMonths: 0, eligible: false },
    discountCodes: false,
    freeSessions: { used: 2, limit: 2 },
    packs: PACKS,
    credits: { balance: 45, held: 0, nextExpiryAt: '2027-12-06T00:00:00.000Z', lots: [
      { id: 'lot-1', source: 'purchase', txRef: 'pn-1', minutesGranted: 60, minutesLeft: 45, expiresAt: '2027-12-06T00:00:00.000Z', createdAt: '2026-12-06T00:00:00.000Z' },
    ] },
    ...overrides,
  };
}

beforeEach(() => {
  billingState.current = billingInfo();
  authState.current = { user: { id: 7, accountType: 'user', plan: 'free' }, authFetch: vi.fn(), refreshUser: vi.fn(async () => {}) };
  publicPriceState.current = {
    amount: 25, currency: 'USD', days: 30, catalog: [], currencies: ['USD'], billingEnabled: true,
    freeMonths: 0, discountCodes: false, packs: PACKS, loaded: true,
  };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('reading packs and prices', () => {
  it('keeps only well-formed packs from the server, smallest first', () => {
    expect(readPacks([
      { minutes: 60, amount: 9, currency: 'USD', purchasable: true },
      { minutes: 30, amount: 5, currency: 'USD', purchasable: true, baseAmount: 5, baseCurrency: 'USD' },
      { minutes: 'ten', amount: 1, currency: 'USD' },
      { minutes: 10, amount: -1, currency: 'USD' },
      { minutes: 10, amount: 1, currency: 'usd' },
    ]).map((pack) => pack.minutes)).toEqual([30, 60]);
    expect(readPacks(null)).toEqual([]);
  });

  it('labels minutes and the price of one', () => {
    expect([minutesLabel(1), minutesLabel(60)]).toEqual(['1 minute', '60 minutes']);
    expect(pricePerMinute({ amount: 9, minutes: 60, currency: 'USD' })).toBe('$0.15');
    expect(pricePerMinute({ amount: 21800, minutes: 150, currency: 'NGN' })).toMatch(/145/);
  });
});

describe('pricing page', () => {
  const renderPricing = () => render(<MemoryRouter initialEntries={['/pricing']}><PricingPage /></MemoryRouter>);

  it('sells packs under the plans, with the price of a minute', async () => {
    renderPricing();
    const section = screen.getByRole('region', { name: 'Pay as you go' });
    expect(within(section).getByText('30 minutes')).toBeTruthy();
    expect(within(section).getByText('$9')).toBeTruthy();
    expect(within(section).getByText(/\$0\.15 a minute/)).toBeTruthy();
    expect(within(section).getByText(/credits last 12 months · you have 45 minutes left/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(section).getByRole('button', { name: 'Buy 60 minutes' }));
    });
    expect(buyCreditsMock).toHaveBeenCalledWith({ minutes: 60, currency: 'USD' });
  });

  it('shows no pack section while packs are not on sale', () => {
    billingState.current = billingInfo({ packs: [] });
    publicPriceState.current = { ...publicPriceState.current, packs: [] };
    renderPricing();
    expect(screen.queryByRole('region', { name: 'Pay as you go' })).toBeNull();
  });

  it('sends visitors to sign up first', () => {
    authState.current = { ...authState.current, user: null };
    renderPricing();
    const section = screen.getByRole('region', { name: 'Pay as you go' });
    expect(within(section).getByRole('link', { name: 'Buy 30 minutes' }).getAttribute('href')).toBe('/signup');
  });
});

function Trigger({ reason, detail }: { reason: any; detail?: any }) {
  const { showUpgrade } = useUpgrade();
  return <button type="button" onClick={() => showUpgrade(reason, detail)}>open prompt</button>;
}

describe('upgrade prompt', () => {
  it('says when a session needs more minutes, and offers the 60-minute pack', async () => {
    render(<MemoryRouter><UpgradeProvider><Trigger reason="credits" detail={{ needed: 20, balance: 7 }} /></UpgradeProvider></MemoryRouter>);
    fireEvent.click(screen.getByText('open prompt'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Not enough minutes')).toBeTruthy();
    expect(within(dialog).getByText(/This session needs 20 minutes and you have 7 minutes\./)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /60 minutes · \$9, no subscription/ }));
    });
    expect(buyCreditsMock).toHaveBeenCalledWith({ minutes: 60, currency: 'USD' });
  });

  it('offers no pack while packs are not on sale', () => {
    billingState.current = billingInfo({ packs: [] });
    render(<MemoryRouter><UpgradeProvider><Trigger reason="free_ended" /></UpgradeProvider></MemoryRouter>);
    fireEvent.click(screen.getByText('open prompt'));
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /no subscription/ })).toBeNull();
  });
});

describe('settings: billing', () => {
  it('shows the minutes left, when they expire, and buys more', async () => {
    render(<MemoryRouter><BillingSection /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: '45 minutes left' })).toBeTruthy();
    expect(screen.getByText(/45 minutes of 60 left · expires/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Buy 150 minutes · \$20/ }));
    });
    expect(buyCreditsMock).toHaveBeenCalledWith({ minutes: 150, currency: 'USD' });
  });

  it('shows no minutes group to someone with no minutes while packs are not on sale', () => {
    billingState.current = billingInfo({ packs: [], credits: { balance: 0, held: 0, nextExpiryAt: null, lots: [] } });
    render(<MemoryRouter><BillingSection /></MemoryRouter>);
    expect(screen.queryByText('Pay as you go')).toBeNull();
  });

  it('still offers to cancel a renewal after the paid period recorded here has ended', () => {
    // Local plan already back to Free while Flutterwave still holds an active,
    // auto-renewing subscription (for example after a declined renewal).
    billingState.current = billingInfo({
      plan: 'free',
      subscription: {
        status: 'active', plan: 'pro', term: 'monthly', amount: 25, currency: 'USD', billingMode: 'auto_renew',
        autoRenew: true, nextChargeAt: '2026-12-20T00:00:00.000Z', lastPaymentStatus: 'failed',
      },
    });
    render(<MemoryRouter><BillingSection /></MemoryRouter>);
    expect(screen.getByText(/still set to renew/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel subscription' })).toBeTruthy();
  });

  it('offers no cancel button when nothing renews', () => {
    render(<MemoryRouter><BillingSection /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'Cancel subscription' })).toBeNull();
  });
});

describe('return from buying minutes', () => {
  it('says how many minutes were added once the server confirms the pack', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url === '/api/billing/confirm'
        ? { status: 'successful', kind: 'credit_pack', credits: 60 }
        : { plan: 'free', credits: { balance: 60, lots: [] } },
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <MemoryRouter initialEntries={['/billing/return/credits?status=successful&tx_ref=pn-7-1-abc&transaction_id=12345']}>
        <Routes><Route path="/billing/return/credits" element={<BillingReturn kind="credits" />} /></Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('60 minutes added')).toBeTruthy();
    expect(screen.getByText(/last 12 months/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/billing/confirm', expect.objectContaining({ method: 'POST' }));
  });

  it('also succeeds when the new minutes appear under this checkout', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url === '/api/billing/confirm'
        ? { status: 'pending', kind: 'credit_pack', credits: 30 }
        : { plan: 'free', credits: { balance: 30, lots: [{ id: 'l', txRef: 'pn-7-2-def', minutesGranted: 30, minutesLeft: 30 }] } },
    })));
    render(
      <MemoryRouter initialEntries={['/billing/return/credits?status=successful&tx_ref=pn-7-2-def&transaction_id=777']}>
        <Routes><Route path="/billing/return/credits" element={<BillingReturn kind="credits" />} /></Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('30 minutes added')).toBeTruthy(), { timeout: 3000 });
  });
});
