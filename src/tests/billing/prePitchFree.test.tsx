import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

/**
 * Pre-pitch setup on the Free plan: 4-minute sessions, the count of the 2 free
 * sessions, and a founder with none left is offered the plans instead of a
 * room the server would refuse.
 */

const { billingState, showUpgradeMock, authFetchMock } = vi.hoisted(() => ({
  billingState: { current: null as any },
  showUpgradeMock: vi.fn(),
  authFetchMock: vi.fn(),
}));

vi.mock('../../contexts/BillingContext', () => ({
  useBilling: () => ({ info: billingState.current, loaded: true }),
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ authFetch: authFetchMock, user: { id: 9, plan: 'free', isTrial: false } }),
}));
vi.mock('../../components/ui/UpgradeModal', () => ({
  useUpgrade: () => ({ showUpgrade: showUpgradeMock }),
}));
vi.mock('../../components/FirstTimeTour', () => ({ FirstTimeTour: () => null }));
vi.mock('../../api/businesses', () => ({ listBusinesses: async () => [] }));
vi.mock('../../api/founderPrograms', () => ({ fetchFounderPrograms: async () => [] }));
vi.mock('../../lib/analytics', () => ({ trackEvent: () => {} }));
vi.mock('../../hooks/useScreenCapture', () => ({
  useScreenCapture: () => ({ isCapturing: false, startCapture: async () => null, stopCapture: () => {} }),
}));
vi.mock('../../pages/LivePitchRoom', () => ({ default: () => null }));

import PrePitchSetup from '../../pages/PrePitchSetup';

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as Response;
}

/** The room stand-in shows the config the setup page handed over. */
function RoomProbe() {
  const location = useLocation();
  return <pre data-testid="room-config">{JSON.stringify((location.state as any)?.pitchConfig ?? null)}</pre>;
}

function renderSetup() {
  return render(
    <MemoryRouter initialEntries={['/setup']}>
      <Routes>
        <Route path="/setup" element={<PrePitchSetup />} />
        <Route path="/room" element={<><p>live room</p><RoomProbe /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

const creditInfo = (balance: number) => ({ balance, held: 0, nextExpiryAt: '2027-12-06T00:00:00.000Z', lots: [] });

// jsdom has no ResizeObserver; the Radix switches on the form measure with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  authFetchMock.mockImplementation(async (url: string) => jsonResponse(url === '/api/decks' ? [] : null));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('pre-pitch setup on the Free plan', () => {
  it('runs 4-minute sessions and shows how many free sessions are left', async () => {
    billingState.current = { freeSessions: { used: 1, limit: 2 }, packs: [], credits: null };
    renderSetup();
    expect(await screen.findByText('1 of 2 sessions left')).toBeTruthy();
    const duration = screen.getByLabelText('Session duration') as HTMLSelectElement;
    await waitFor(() => expect(duration.value).toBe('4'));
    const options = Array.from(duration.options).map((option) => option.textContent);
    expect(options).toEqual(['4 min', '10 min · Founder', '20 min · Founder', '30 min · Pro', '40 min · Pro']);
  });

  it('offers the plans instead of the room once both free sessions are used', async () => {
    billingState.current = { freeSessions: { used: 2, limit: 2 }, packs: [], credits: null };
    renderSetup();
    expect(await screen.findByText(/You've used your 2 free sessions/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Choose a plan' }).getAttribute('href')).toBe('/pricing');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Enter Live Room/ }));
    });
    await waitFor(() => expect(showUpgradeMock).toHaveBeenCalledWith('sessions', { used: 2, limit: 2 }));
    expect(screen.queryByText('live room')).toBeNull();
  });

  it('shows no free count to a paid founder', async () => {
    billingState.current = { freeSessions: null, packs: [], credits: null };
    renderSetup();
    await waitFor(() => expect(authFetchMock).toHaveBeenCalled());
    expect(screen.queryByText(/free sessions/)).toBeNull();
    expect(screen.queryByText(/sessions left/)).toBeNull();
  });
});

describe('pre-pitch setup with pay-as-you-go minutes', () => {
  it('lets a Free founder pay with credits, limits lengths to the balance and tells the room', async () => {
    billingState.current = { freeSessions: { used: 1, limit: 2 }, packs: [], credits: creditInfo(25) };
    renderSetup();
    const choice = await screen.findByRole('radiogroup', { name: 'Pay for this session with' });
    const free = screen.getByRole('radio', { name: /Free session/ });
    expect(free.getAttribute('aria-checked')).toBe('true');
    expect(choice.textContent).toContain('25 minutes left');

    fireEvent.click(screen.getByRole('radio', { name: /Use credits/ }));
    const duration = screen.getByLabelText('Session duration') as HTMLSelectElement;
    await waitFor(() => expect(duration.value).toBe('10'));
    expect(Array.from(duration.options).map((option) => option.value)).toEqual(['5', '10', '20', '25']);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Enter Live Room/ }));
    });
    const config = await screen.findByTestId('room-config', {}, { timeout: 3000 });
    const pitchConfig = JSON.parse(config.textContent || 'null');
    expect(pitchConfig.payWith).toBe('credits');
    expect(pitchConfig.duration).toBe(10);
  });

  it('uses credits by default once both free sessions are used', async () => {
    billingState.current = { freeSessions: { used: 2, limit: 2 }, packs: [], credits: creditInfo(60) };
    renderSetup();
    const credits = await screen.findByRole('radio', { name: /Use credits/ });
    await waitFor(() => expect(credits.getAttribute('aria-checked')).toBe('true'));
    expect((screen.getByRole('radio', { name: /Free session/ }) as HTMLButtonElement).disabled).toBe(true);
    const duration = screen.getByLabelText('Session duration') as HTMLSelectElement;
    expect(Array.from(duration.options).map((option) => option.value)).toEqual(['5', '10', '20', '30', '40']);
  });

  it('keeps the plain Free banner when there are too few minutes to pay with', async () => {
    billingState.current = { freeSessions: { used: 2, limit: 2 }, packs: [{ minutes: 30, amount: 5, currency: 'USD', purchasable: true }], credits: creditInfo(3) };
    renderSetup();
    expect(await screen.findByText(/Subscribe, get a 1-week pass, or buy minutes, to keep practising/)).toBeTruthy();
    expect(screen.queryByRole('radiogroup', { name: 'Pay for this session with' })).toBeNull();
  });

  it('never offers credits to a founder on a plan', async () => {
    billingState.current = { freeSessions: null, packs: [], credits: creditInfo(60) };
    renderSetup();
    await waitFor(() => expect(authFetchMock).toHaveBeenCalled());
    expect(screen.queryByRole('radiogroup', { name: 'Pay for this session with' })).toBeNull();
  });
});