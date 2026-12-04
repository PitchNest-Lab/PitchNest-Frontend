import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import PostPitchReport from '../../pages/PostPitchReport';
import { hasUnsafeAssessmentMarkupSink, scanAssessmentReportSources } from '../security/assessmentRenderGuard';

const { authFetchMock } = vi.hoisted(() => ({ authFetchMock: vi.fn() }));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ authFetch: authFetchMock, user: { plan: 'free', isTrial: false } }),
}));
vi.mock('../../components/ui/UpgradeModal', () => ({
  useUpgrade: () => ({ showUpgrade: vi.fn() }),
}));
vi.mock('../../components/ChartFrame', () => ({
  ChartFrame: ({ children }: { children: React.ReactNode }) => <div data-testid="chart-frame">{children}</div>,
}));
vi.mock('recharts', () => ({
  PolarAngleAxis: () => null,
  PolarGrid: () => null,
  Radar: () => null,
  RadarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function v1Session(overrides: Record<string, unknown> = {}) {
  return {
    id: 'synthetic-session-1',
    business_name: 'Northstar Demo',
    created_at: '2026-12-03T12:00:00.000Z',
    mode: 'panel',
    assessment_version: null,
    evaluation_report: {},
    ...overrides,
  };
}

function renderRoute(options: { state?: Record<string, unknown>; search?: string } = {}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/report', search: options.search ?? '?session=synthetic-session-1', state: options.state }]}>
      <PostPitchReport />
    </MemoryRouter>,
  );
}

function renderReport(evaluationReport: Record<string, unknown>) {
  authFetchMock.mockResolvedValueOnce(jsonResponse(v1Session({ evaluation_report: evaluationReport })));
  return renderRoute({ state: { session: { id: 'forged-id', business_name: 'Untrusted navigation state' } } });
}

describe('EV2-28 v1 report characterization', () => {
  it('shows the stored v1 label, summary and simulated-feedback disclaimer', async () => {
    renderReport({
      evaluationStatus: 'complete',
      scores: { delivery: 72, clarity: 68, scalability: 75, readiness: 61 },
      summary: 'The founder explained the customer problem and the prototype.',
      strengths: ['Clear problem statement'],
      risks: ['Pricing evidence is limited'],
      next_steps: ['Interview three potential buyers'],
      sentiments: [{ persona: 'Simulated panelist', quote: 'Tell me more about the buyer.' }],
      transcript: [{ type: 'assistant', text: 'Who is the buyer?' }],
    });

    expect(await screen.findByRole('heading', { name: /Northstar Demo/u })).toBeTruthy();
    expect(await screen.findByText('(v1 scoring)')).toBeTruthy();
    expect(screen.getByText('Simulated practice feedback, not an investment decision.')).toBeTruthy();
    expect(screen.getByText('The founder explained the customer problem and the prototype.')).toBeTruthy();
    expect(screen.getByText('Clear problem statement')).toBeTruthy();
    expect(screen.queryByText(/percentile|investment probability|potential score/iu)).toBeNull();
  });

  it('renders an untrusted summary as text rather than creating markup', async () => {
    const { container } = renderReport({
      evaluationStatus: 'insufficient_data',
      scores: {},
      summary: '<img src=x onerror=alert(1)> <script>not executable</script>',
      strengths: [],
      risks: [],
      next_steps: [],
      sentiments: [],
    });

    expect(await screen.findByText(/<img src=x onerror=alert\(1\)>/u)).toBeTruthy();
    expect(container.querySelector('img, script')).toBeNull();
    expect(await screen.findByText('Insufficient Data')).toBeTruthy();
  });

  it('blocks seeded HTML and Markdown sinks on report surfaces (ST-10)', () => {
    expect(hasUnsafeAssessmentMarkupSink('<div dangerouslySetInnerHTML={{ __html: report.summary }} />')).toBe(true);
    expect(hasUnsafeAssessmentMarkupSink('<ReactMarkdown>{assessment.finding}</ReactMarkdown>')).toBe(true);
    expect(hasUnsafeAssessmentMarkupSink('<p>{assessment.summary}</p>')).toBe(false);
    expect(scanAssessmentReportSources()).toBe(false);
  });

  it('always fetches by the URL session id and ignores navigation-state session content', async () => {
    renderReport({ evaluationStatus: 'complete', scores: {}, summary: 'Loaded from the saved row.', strengths: [], risks: [], sentiments: [] });

    expect(await screen.findByRole('heading', { name: /Northstar Demo/u })).toBeTruthy();
    expect(screen.queryByText('Untrusted navigation state')).toBeNull();
    expect(authFetchMock).toHaveBeenCalledWith('/api/sessions/synthetic-session-1', expect.objectContaining({ cache: 'no-store' }));
  });

  it('shows the v1 comparability banner once v2 is current, and the save-failure state', async () => {
    authFetchMock.mockResolvedValueOnce(jsonResponse(v1Session({ current_assessment_version: 'v2.0' })));
    renderRoute({ state: { session: { persistence_failed: true, business_name: 'Ignored' } } });

    expect(await screen.findByText(/Scored with an earlier version of PitchNest \(v1\)/u)).toBeTruthy();
    expect(screen.getByText(/could not be fully saved/u)).toBeTruthy();
  });

  it('does not call a v1 report "earlier" while v1 is still the current scoring', async () => {
    authFetchMock.mockResolvedValueOnce(jsonResponse(v1Session({ current_assessment_version: 'v1' })));
    renderRoute();

    expect(await screen.findByRole('heading', { name: /Northstar Demo/u })).toBeTruthy();
    expect(screen.queryByText(/earlier version of PitchNest/u)).toBeNull();
  });

  it('shows server-shaped v1 access limits without blurring leaked content', async () => {
    authFetchMock.mockResolvedValueOnce(jsonResponse(v1Session({
      reportAccess: {
        fullAnswerCards: false,
        fullInvestorFeedback: false,
        fullImprovementPlan: false,
        liveResearch: false,
        pdfDownload: false,
        lockedImprovementItems: 1,
        lockedNextSteps: 1,
        roomReadNoteLocked: true,
      },
      evaluation_report: {
        evaluationStatus: 'complete',
        scores: { delivery: 72, clarity: 68, scalability: 75, readiness: 61 },
        summary: 'A saved v1 summary.',
        strengths: ['Clear problem statement'],
        risks: ['Pricing evidence is limited'],
        next_steps: [1, 2, 3, 4].map((n) => ({ title: `V1 step ${n}`, desc: `Action detail ${n}`, priority: 'High Priority' })),
        room_read_note: 'PRIVATE ROOM-READ CONTENT',
        sentiments: [],
      },
    })));
    renderRoute();

    expect(await screen.findByText('V1 step 1')).toBeTruthy();
    expect(screen.getByText('V1 step 3')).toBeTruthy();
    expect(screen.queryByText('V1 step 4')).toBeNull();
    expect(screen.queryByText('PRIVATE ROOM-READ CONTENT')).toBeNull();
    expect(screen.getByText(/Showing the first 3 actions/u)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Explore Pro' })).toBeTruthy();
  });
});

const completeAssessment = (overrides: Record<string, unknown> = {}) => ({
  status: 'complete',
  assessmentVersion: 'v2.0',
  mode: 'panel',
  scores: {
    pitchPerformance: { score: 72, status: 'scored' },
    investmentReadiness: { score: null, status: 'not_scored', sufficiency: 0.2 },
  },
  pitchPerformance: { score: 72, status: 'scored', band: 'Strong', explanation: 'Clear explanations, with room to add buyer evidence.', dimensions: [] },
  investmentReadiness: { score: null, status: 'not_scored', band: null, explanation: '', dimensions: [] },
  verdict: { status: 'ready', panelSummary: 'The panel wants more buyer evidence.', disclaimer: 'Simulated practice feedback, not an investment decision.', investors: [{ investor: 'Marcus', outcome: 'interested', headline: 'Good market framing', reasons: [{ text: 'A clear customer problem.' }], wouldChangeMyMind: ['Show paid pilots.'] }] },
  investorFeedback: [],
  findings: { strengths: ['Clear problem statement'], risks: ['Pricing evidence is limited'], keyFindings: [{ text: 'Add a buyer reference.', evidence: [{ type: 'transcript', seq: 3 }] }] },
  improvementPlan: [{ category: 'business_validation', priority: 1, what: 'Interview three clinic buyers.', why: 'Confirm willingness to pay.', how: 'Run structured buyer interviews.', progressSignal: 'Three interviews completed.', relatedExchangeIds: ['exchange-1'], relatedDims: ['B1'] }],
  coverage: { exchanges: 1, evaluated: 1, notAssessed: 0 },
  numericChecks: { checks: [] },
  retry: { allowed: false, remaining: 3 },
  ...overrides,
});

const evaluatedExchange = {
  id: 'exchange-1', ordinal: 1, kind: 'question', investor: 'Marcus', questionText: 'Who pays for this?',
  answerText: 'Clinics pay 20,000 naira per month.', structuralStatus: 'responded', tipShown: true,
  interruptions: [], flags: {}, result: {
    status: 'evaluated', answerStatus: 'answered', answerPerformance: 72,
    businessEvidence: { state: 'rated', score: 58 },
    details: {
      answerPerformance: { state: 'rated', score: 72, label: 'Strong', dims: ['A1'] },
      businessEvidence: { state: 'rated', score: 58, label: 'Adequate', dims: ['B1'] },
      strengths: ['Named the buyer'], gaps: ['Add evidence from a paying customer.'],
      whyItMatters: 'Investors need to see willingness to pay.', improvementType: 'business',
      missingEvidence: ['A signed pilot agreement.'], followUps: ['How many clinics have paid?'],
      evidence: [{ type: 'transcript', seq: 3 }], checkRefs: ['C1'],
    },
  },
};

function renderV2(assessment: Record<string, unknown>, options: { exchanges?: unknown[]; state?: Record<string, unknown> } = {}) {
  authFetchMock.mockImplementation((url: string) => {
    if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse({
      id: 'synthetic-session-1', business_name: 'Northstar Demo', created_at: '2026-12-03T12:00:00.000Z',
      mode: 'panel', assessment_version: 'v2.0', pitch_config: { businessName: 'Northstar Demo', fundingStage: 'pre_seed', industry: 'healthcare', investorArchetype: 'market_focused', duration: 5, deckName: 'Northstar.pdf' },
    }));
    if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse(assessment));
    if (url.endsWith('/exchanges')) return Promise.resolve(jsonResponse({ exchanges: options.exchanges ?? [] }));
    return Promise.resolve(jsonResponse({}, 404));
  });
  return renderRoute({ state: options.state });
}

async function flushReactPromises() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('EV2-29 V2 report states (IT-11)', () => {
  it('renders stored scores, evidence, priorities, filters, and no readiness score when not scored', async () => {
    renderV2(completeAssessment(), { exchanges: [evaluatedExchange] });

    expect(await screen.findByRole('heading', { name: 'Northstar Demo' })).toBeTruthy();
    expect(screen.getByText('72')).toBeTruthy();
    expect(screen.getByText('Strong')).toBeTruthy();
    expect(screen.getByText('Not enough evidence for a readiness score — here’s what we could assess.')).toBeTruthy();
    expect(screen.getByText('Work on these first')).toBeTruthy();
    expect(screen.getByText('Clinics pay 20,000 naira per month.')).toBeTruthy();
    expect(screen.getAllByText((_content, element) => element?.textContent?.includes('Answer performance: 72/100 · Strong') ?? false).length).toBeGreaterThan(0);
    expect(screen.getAllByText((_content, element) => element?.textContent?.includes('Business evidence: 58/100 · Adequate') ?? false).length).toBeGreaterThan(0);
    expect(screen.getByText('Simulated practice feedback, not an investment decision.')).toBeTruthy();
    expect(screen.queryByText('0/100')).toBeNull();
  });

  it('shows pending progress, polls after three seconds, and keeps the last report available offline', async () => {
    vi.useFakeTimers();
    let assessmentCalls = 0;
    let exchangeCalls = 0;
    authFetchMock.mockImplementation((url: string) => {
      if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse({ id: 'synthetic-session-1', business_name: 'Northstar Demo', mode: 'panel', assessment_version: 'v2.0' }));
      if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse(++assessmentCalls === 1 ? { status: 'pending', retry: { allowed: false } } : completeAssessment()));
      if (url.endsWith('/exchanges')) return ++exchangeCalls === 1 ? Promise.resolve(jsonResponse({ exchanges: [evaluatedExchange] })) : Promise.reject(new Error('offline'));
      return Promise.resolve(jsonResponse({}, 404));
    });
    renderRoute();
    await flushReactPromises();
    expect(screen.getByText('Analysing your session')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    await flushReactPromises();
    expect(screen.getByText('Offline', { exact: true })).toBeTruthy();
    expect(screen.getByText('72')).toBeTruthy();
    expect(assessmentCalls).toBe(2);
  });

  it('marks partial sections and only offers a retry when the server allows it', async () => {
    let assessmentCalls = 0;
    authFetchMock.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse({ id: 'synthetic-session-1', business_name: 'Northstar Demo', mode: 'panel', assessment_version: 'v2.0' }));
      if (url.endsWith('/assessment/retry')) return Promise.resolve(jsonResponse({ status: 'pending' }, 202));
      if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse(++assessmentCalls === 1 ? { status: 'partial', retry: { allowed: true, remaining: 2 }, scores: null } : { status: 'pending', retry: { allowed: false }, scores: null }));
      if (url.endsWith('/exchanges')) return Promise.resolve(jsonResponse({ exchanges: [] }));
      return Promise.resolve(jsonResponse({}, options?.method === 'POST' ? 202 : 404));
    });
    renderRoute();
    expect(await screen.findByText(/Part of the assessment didn't finish/u)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry assessment' }));
    expect(await screen.findByText('Analysing your session')).toBeTruthy();
    expect(authFetchMock).toHaveBeenCalledWith('/api/sessions/synthetic-session-1/assessment/retry', expect.objectContaining({ method: 'POST' }));
  });

  it('shows failed without a zero score and offers retry only within the server cap', async () => {
    renderV2({ status: 'failed', scores: null, retry: { allowed: true, remaining: 1 }, statusReason: 'attempts_exhausted' });
    expect(await screen.findByText("We couldn't finish the analysis")).toBeTruthy();
    expect(screen.getByText("Your session and transcript are saved. No score is shown for an assessment that didn't finish.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry assessment' })).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('shows the insufficient-evidence practice-again action', async () => {
    renderV2({ status: 'insufficient_evidence', scores: null, retry: { allowed: false, remaining: 3 } });
    expect(await screen.findByText('Not enough of the pitch was captured to assess')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pitch again' })).toBeTruthy();
    expect(screen.queryByText('0/100')).toBeNull();
  });

  it('shows the long-running copy after three minutes', async () => {
    vi.useFakeTimers();
    authFetchMock.mockImplementation((url: string) => {
      if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse({ id: 'synthetic-session-1', business_name: 'Northstar Demo', mode: 'panel', assessment_version: 'v2.0' }));
      if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse({ status: 'processing', retry: { allowed: false } }));
      if (url.endsWith('/exchanges')) return Promise.resolve(jsonResponse({ exchanges: [] }));
      return Promise.resolve(jsonResponse({}, 404));
    });
    renderRoute();
    await flushReactPromises();
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(screen.getByText(/Taking longer than usual/u)).toBeTruthy();
  });

  it('uses server access metadata to hide gated V2 narratives and show upgrade prompts', async () => {
    const gatedAssessment = completeAssessment({
      access: {
        fullAnswerCards: false,
        fullInvestorFeedback: false,
        fullImprovementPlan: false,
        liveResearch: false,
        pdfDownload: false,
        lockedImprovementItems: 1,
      },
      verdict: {
        status: 'ready',
        panelSummary: 'PRIVATE PANEL SUMMARY',
        disclaimer: 'Simulated practice feedback, not an investment decision.',
        investors: [{
          investor: 'Marcus',
          outcome: 'interested',
          headline: 'Outcome headline is visible',
          reasons: [{ text: 'PRIVATE INVESTOR REASON' }],
          wouldChangeMyMind: ['PRIVATE CHANGE CONDITION'],
        }],
      },
      investorFeedback: [{ investor: 'Marcus', whyItMatters: 'PRIVATE SUPPLEMENTAL FEEDBACK' }],
      improvementPlan: [
        { category: 'business_validation', priority: 1, what: 'Visible action one.' },
        { category: 'business_validation', priority: 2, what: 'Visible action two.' },
        { category: 'business_validation', priority: 3, what: 'Visible action three.' },
        { category: 'business_validation', priority: 4, what: 'PRIVATE FOURTH ACTION' },
      ],
    });
    const lockedExchange = {
      ...evaluatedExchange,
      id: 'locked-answer',
      questionText: 'Who pays for this?',
      answerText: 'PRIVATE ANSWER TEXT',
      contentLocked: true,
      result: {
        ...evaluatedExchange.result,
        details: {
          ...evaluatedExchange.result.details,
          strengths: ['PRIVATE ANSWER DETAIL'],
          strongerAnswer: 'PRIVATE SUGGESTED WORDING',
        },
      },
    };

    renderV2(gatedAssessment, { exchanges: [lockedExchange] });
    expect(await screen.findByText('Outcome headline is visible')).toBeTruthy();
    expect(screen.getAllByText('Visible action three.').length).toBeGreaterThan(0);
    expect(screen.queryByText('PRIVATE FOURTH ACTION')).toBeNull();
    expect(screen.queryByText('PRIVATE PANEL SUMMARY')).toBeNull();
    expect(screen.queryByText('PRIVATE INVESTOR REASON')).toBeNull();
    expect(screen.queryByText('PRIVATE CHANGE CONDITION')).toBeNull();
    expect(screen.queryByText('PRIVATE SUPPLEMENTAL FEEDBACK')).toBeNull();

    const question = screen.getByText('Who pays for this?');
    fireEvent.click(question.closest('summary') as HTMLElement);
    expect(await screen.findByText('Detailed answer feedback is locked')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Explore plans' }).length).toBeGreaterThan(0);
    expect(screen.queryByText('PRIVATE ANSWER TEXT')).toBeNull();
    expect(screen.queryByText('PRIVATE ANSWER DETAIL')).toBeNull();
    expect(screen.queryByText('PRIVATE SUGGESTED WORDING')).toBeNull();
  });
});

describe('EV2-31 Coach and Solo report views (IT-11 / IT-14)', () => {
  it('groups Coach retries under the first attempt and shows the separate comparison chip', async () => {
    const retry = {
      ...evaluatedExchange,
      id: 'exchange-2',
      ordinal: 2,
      kind: 'retry',
      retryOf: 'exchange-1',
      investor: 'Riley',
      answerText: 'Small clinics lose revenue when patients miss visits, so our reminders bring those patients back.',
      result: {
        ...evaluatedExchange.result,
        answerPerformance: 79,
        businessEvidence: { state: 'rated', score: 70 },
        details: {
          ...evaluatedExchange.result.details,
          answerPerformance: { state: 'rated', score: 79, label: 'Strong', dims: ['A1'] },
          businessEvidence: { state: 'rated', score: 70, label: 'Strong', dims: ['B1'] },
        },
      },
    };
    renderV2(completeAssessment({ mode: 'coach', verdict: null, practiceReadiness: { label: 'Ready to practise' } }), {
      exchanges: [{ ...evaluatedExchange, kind: 'coach_prompt', investor: 'Riley' }, retry],
    });

    expect(await screen.findByRole('heading', { name: 'D. Coaching moments' })).toBeTruthy();
    expect(screen.getByText('Your first attempt · score basis')).toBeTruthy();
    expect(screen.getByText('Clinics pay 20,000 naira per month.')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Your retry' })).toBeTruthy();
    expect(screen.getByText(retry.answerText)).toBeTruthy();
    expect(screen.getByText('More specific')).toBeTruthy();
    expect(screen.queryByText('Panel verdict of record')).toBeNull();
  });

  it('shows only captured presentation segments in Solo, without investor Q&A', async () => {
    const segment = { ...evaluatedExchange, kind: 'presentation_segment', investor: null, questionText: null };
    renderV2(completeAssessment({ mode: 'solo', verdict: null, practiceReadiness: { label: 'Ready to practise' } }), { exchanges: [segment] });

    expect(await screen.findByRole('heading', { name: 'D. Presentation sections' })).toBeTruthy();
    expect(screen.getByText(/Solo reports do not invent investor questions/u)).toBeTruthy();
    expect(screen.getAllByText('Presentation section').length).toBeGreaterThan(0);
    expect(screen.queryByText('Questions and answers')).toBeNull();
    expect(screen.queryByText('Who pays for this?')).toBeNull();
    expect(screen.getByText('Not applicable')).toBeTruthy();
  });

  it('renders the canonical verdict outcome chips', async () => {
    const outcomes = [
      ['interested', 'Interested'],
      ['follow_up', 'Further discussion'],
      ['more_evidence', 'More evidence needed'],
      ['not_aligned', 'Not aligned'],
      ['not_ready', 'Not ready yet'],
      ['insufficient_information', 'Not enough to assess'],
    ];
    const verdict = {
      status: 'ready',
      investors: outcomes.map(([outcome], index) => ({ investor: `Simulated investor ${index + 1}`, outcome, headline: 'A validated headline.' })),
      disclaimer: 'Simulated practice feedback, not an investment decision.',
    };
    renderV2(completeAssessment({ verdict }));

    for (const [, label] of outcomes) expect(await screen.findByText(label)).toBeTruthy();
  });
});
