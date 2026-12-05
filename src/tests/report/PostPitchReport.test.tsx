import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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

// ── Evaluation V2 report (Phase 3 redesign) ────────────────────────────────
// Every fixture below is synthetic test data.

const FULL_ACCESS = { fullAnswerCards: true, fullInvestorFeedback: true, fullImprovementPlan: true, liveResearch: false, pdfDownload: true, lockedImprovementItems: 0 };
const FREE_ACCESS = { fullAnswerCards: false, fullInvestorFeedback: false, fullImprovementPlan: false, liveResearch: false, pdfDownload: false, lockedImprovementItems: 0 };
const INTERNAL_LABELS = /\b[B-G]\. (Assessment|Key findings|Questions|Investor|Improvement|Practice|Coaching|Riley|Presentation)|answer units?/u;

const completeAssessment = (overrides: Record<string, unknown> = {}) => ({
  status: 'complete',
  statusReason: null,
  assessmentVersion: 'v2.0',
  mode: 'panel',
  scores: {
    pitchPerformance: { score: 72, status: 'scored' },
    investmentReadiness: { score: 58, status: 'scored', sufficiency: 0.7 },
  },
  pitchPerformance: { score: 72, status: 'scored', band: 'Strong', explanation: 'Strongest: Clarity & structure. Most room to improve: Consistency.', dimensions: [
    { id: 'A1', state: 'rated', level: 4, modifier: 0, value: 77, label: 'Strong', rationale: 'Easy to follow.', evidence: [] },
    { id: 'A5', state: 'not_assessed', rationale: 'No validated evidence supports a dimension rating.', evidence: [] },
  ] },
  investmentReadiness: { score: 58, status: 'scored', band: 'Adequate', explanation: 'Strongest: Problem & customer. Most room to improve: Validation & traction.', dimensions: [
    { id: 'B1', state: 'rated', tier: 'core', level: 3, modifier: 0, value: 62, label: 'Adequate', rationale: 'Problem came from customer conversations.', evidence: [] },
    { id: 'B11', state: 'not_applicable', tier: 'supporting', rationale: 'No validated evidence supports a dimension rating.', evidence: [] },
  ] },
  verdict: {
    version: 1,
    status: 'ready',
    panelSummary: 'Panel views differ: 1 of 2 are interested; 1 of 2 want more evidence.',
    disclaimer: 'Simulated investors. This is practice feedback, not an investment decision or commitment.',
    investors: [
      { investor: 'Marcus', outcome: 'interested', headline: 'Good market framing', reasons: [{ text: 'A clear customer problem.' }], wouldChangeMyMind: ['Show paid pilots.'] },
      { investor: 'Sarah', outcome: 'more_evidence', headline: 'Pricing needs proof', reasons: [{ text: 'Pricing is untested.' }], wouldChangeMyMind: ['A committed price.'] },
    ],
  },
  investorFeedback: [{ investor: 'Marcus', exchangeId: 'exchange-1', strengths: ['Named the buyer'], gaps: ['Add evidence from a paying customer.'] }],
  findings: {
    overallAssessment: 'A clear explanation of the clinic problem; buyer evidence is the main gap.',
    strengths: ['Clear problem statement', 'Named the buyer early'],
    risks: ['Pricing evidence is limited'],
    keyFindings: [{ text: 'Add a buyer reference.', evidence: [{ type: 'transcript', seq: 3 }] }],
  },
  improvementPlan: [
    { category: 'business_validation', priority: 1, what: 'Interview three clinic buyers.', why: 'Confirm willingness to pay.', how: 'Run structured buyer interviews.', progressSignal: 'Three interviews completed.', relatedExchangeIds: ['exchange-1'], relatedDims: ['B1'] },
    { category: 'communication', priority: 2, what: 'Lead with the outcome.', why: 'It frames the pitch.', how: 'Rewrite your first sentence.', relatedExchangeIds: ['exchange-2'], relatedDims: ['A1'] },
  ],
  coverage: { exchanges: 3, assessable: 3, evaluated: 3, failed: 0, pending: 0, notAssessed: 0, deck: { status: 'no_deck' } },
  numericChecks: { checks: [] },
  deliveryMetrics: { wordsPerMinute: 138, medianAnswerWords: 41, founderWords: 512, hintsShown: 1 },
  access: FULL_ACCESS,
  retry: { allowed: false, remaining: 3 },
  ...overrides,
});

const evaluatedResult = (score: number, extra: Record<string, unknown> = {}) => ({
  status: 'evaluated', answerStatus: 'answered', answerPerformance: score,
  businessEvidence: { state: 'rated', score: 58 },
  details: {
    answerPerformance: { state: 'rated', score, label: 'Strong', dims: ['A2'] },
    businessEvidence: { state: 'rated', score: 58, label: 'Adequate', dims: ['B5'] },
    strengths: ['Named the buyer'], gaps: ['Add evidence from a paying customer.'],
    whyItMatters: 'Investors need to see willingness to pay.', improvementType: 'business',
    strongerAnswer: 'Clinics pay [price] per month; [number] have agreed to a paid pilot.',
    missingEvidence: ['A signed pilot agreement.'], followUps: ['How many clinics have paid?'],
    evidence: [{ type: 'transcript', seq: 3, quote: 'Clinics pay 20,000 naira per month' }], checkRefs: [],
    ...extra,
  },
});

const presentationExchange = {
  id: 'exchange-0', ordinal: 0, kind: 'presentation_segment', investor: null, questionText: null,
  answerText: 'We help small clinics stop losing patients to missed appointments.', structuralStatus: 'responded', tipShown: null,
  interruptions: [], flags: {}, result: evaluatedResult(66),
};
const evaluatedExchange = {
  id: 'exchange-1', ordinal: 1, kind: 'question', investor: 'Marcus', questionText: 'Who pays for this?',
  answerText: 'Clinics pay 20,000 naira per month.', structuralStatus: 'responded', tipShown: true,
  interruptions: [], flags: {}, result: evaluatedResult(72),
};
const secondExchange = {
  id: 'exchange-2', ordinal: 2, kind: 'question', investor: 'Sarah', questionText: 'How did you set the price?',
  answerText: 'We compared it with what clinics lose per missed visit.', structuralStatus: 'responded', tipShown: false,
  interruptions: [], flags: {}, result: evaluatedResult(61, { strengths: ['Linked price to value'], strongerAnswer: null }),
};

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function SetupProbe() {
  const location = useLocation();
  return <output data-testid="setup-state">{JSON.stringify(location.state)}</output>;
}

function v2Session(overrides: Record<string, unknown> = {}) {
  return {
    id: 'synthetic-session-1', business_name: 'Northstar Demo', created_at: '2026-12-03T12:00:00.000Z',
    mode: 'panel', assessment_version: 'v2.0', evaluation_report: { assessmentVersion: 'v2.0', duration: 312 },
    pitch_config: { businessName: 'Northstar Demo', fundingStage: 'Pre-Seed', industry: 'Healthtech', investorArchetype: 'Seed Stage - Venture Capital', duration: 5 },
    ...overrides,
  };
}

function renderV2(assessment: Record<string, unknown>, options: { exchanges?: unknown[]; search?: string; session?: Record<string, unknown>; retry?: () => Response } = {}) {
  authFetchMock.mockImplementation((url: string) => {
    if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse(v2Session(options.session)));
    if (url.endsWith('/assessment/retry')) return Promise.resolve(options.retry ? options.retry() : jsonResponse({ status: 'pending' }, 202));
    if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse(assessment));
    if (url.endsWith('/exchanges')) return Promise.resolve(jsonResponse({ exchanges: options.exchanges ?? [] }));
    return Promise.resolve(jsonResponse({}, 404));
  });
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/report', search: options.search ?? '?session=synthetic-session-1' }]}>
      <Routes>
        <Route path="/report" element={<><PostPitchReport /><LocationProbe /></>} />
        <Route path="/setup" element={<SetupProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

const currentUrl = () => screen.getByTestId('location').textContent ?? '';
const tab = (name: string) => screen.getByRole('tab', { name });

async function flushReactPromises() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('EV2 report overview (approved composition)', () => {
  it('shows two scored cards, one overall assessment, two takeaways and the review action', async () => {
    renderV2(completeAssessment(), { exchanges: [presentationExchange, evaluatedExchange, secondExchange] });

    expect(await screen.findByText('Complete')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Northstar Demo' })).toBeTruthy();
    expect(screen.getByText('Session report')).toBeTruthy();
    const pp = screen.getByRole('heading', { name: 'Pitch Performance' }).closest('section') as HTMLElement;
    const ir = screen.getByRole('heading', { name: 'Investment Readiness' }).closest('section') as HTMLElement;
    expect(within(pp).getByText('72')).toBeTruthy();
    expect(within(pp).getByText('Strongest: Clarity & structure. Most room to improve: Consistency.')).toBeTruthy();
    expect(within(ir).getByText('58')).toBeTruthy();
    expect(within(ir).getByText(/not a prediction of funding/u)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Overall assessment' })).toBeTruthy();
    expect(screen.getByText('A clear explanation of the clinic problem; buyer evidence is the main gap.')).toBeTruthy();
    const outcome = screen.getByRole('list', { name: 'Simulated outcome by investor' });
    expect(within(outcome).getByText('Interested')).toBeTruthy();
    expect(within(outcome).getByText('More evidence needed')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'What went well' })).toBeTruthy();
    expect(screen.getByText('Clear problem statement')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Priority improvement' })).toBeTruthy();
    expect(screen.getByText('Interview three clinic buyers.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Review your answers/u })).toBeTruthy();

    const tabs = within(screen.getByRole('tablist', { name: 'Report sections' })).getAllByRole('tab');
    expect(tabs.map((element) => element.textContent)).toEqual(['Overview', 'Q&A Review', 'Investors', 'Action Plan']);
    expect(tab('Overview').getAttribute('aria-selected')).toBe('true');
    // Detail stays in its own tabs: no answer text or investor cards on the overview.
    expect(screen.queryByText('Clinics pay 20,000 naira per month.')).toBeNull();
    expect(screen.queryByText('What would change their view')).toBeNull();
    expect(document.body.textContent).not.toMatch(INTERNAL_LABELS);
    expect(screen.queryByText(/0\/100/u)).toBeNull();
  });

  it('opens both breakdowns together, with rubric names and delivery figures that are not scored', async () => {
    renderV2(completeAssessment(), { exchanges: [evaluatedExchange] });
    fireEvent.click(await screen.findAllByRole('button', { name: 'View breakdown' }).then((buttons) => buttons[0]));
    expect(screen.getAllByRole('button', { name: 'Hide breakdown' })).toHaveLength(2);
    expect(screen.getByText('Clarity & structure')).toBeTruthy();
    expect(screen.getByText('Problem & customer')).toBeTruthy();
    expect(screen.getByText('Core at your stage')).toBeTruthy();
    expect(screen.getByText('Not covered in this session (not counted against you)')).toBeTruthy();
    expect(screen.getByText('Industry risk & regulation')).toBeTruthy();
    expect(screen.getByText('138 words per minute')).toBeTruthy();
    expect(screen.getByText(/not part of the score/u)).toBeTruthy();
  });

  it('shows an older summary repeated in both cards once, in Overall assessment', async () => {
    const same = 'One summary written into both cards by an older assessment.';
    renderV2(completeAssessment({
      pitchPerformance: { score: 72, status: 'scored', band: 'Strong', explanation: same, dimensions: [] },
      investmentReadiness: { score: 58, status: 'scored', band: 'Adequate', explanation: same, dimensions: [] },
      findings: { strengths: ['Clear problem statement'], risks: [], keyFindings: [] },
    }), { exchanges: [evaluatedExchange] });

    expect(await screen.findAllByText(same)).toHaveLength(1);
    const overall = screen.getByRole('heading', { name: 'Overall assessment' }).closest('section') as HTMLElement;
    expect(within(overall).getByText(same)).toBeTruthy();
    expect(screen.getByText(/answered the panel’s questions/u)).toBeTruthy();
  });

  it('shows a meaningful unscored state, never a zero or an empty bar', async () => {
    renderV2(completeAssessment({
      scores: { pitchPerformance: { score: 72, status: 'scored' }, investmentReadiness: { score: null, status: 'not_scored', sufficiency: 0.2 } },
      investmentReadiness: { score: null, status: 'not_scored', band: null, explanation: '', dimensions: [] },
    }), { exchanges: [evaluatedExchange] });

    const ir = (await screen.findByRole('heading', { name: 'Investment Readiness' })).closest('section') as HTMLElement;
    expect(within(ir).getByText('Not scored')).toBeTruthy();
    expect(within(ir).getByText('Not enough business evidence for a readiness score at your stage.')).toBeTruthy();
    expect(within(ir).queryByText('0')).toBeNull();
    expect(ir.querySelector('[style*="width"]')).toBeNull();
  });
});

describe('EV2 report tabs (keyboard, URL, no refetch)', () => {
  it('moves between tabs with arrow keys, Home and End, keeps the tab in the URL and never refetches', async () => {
    renderV2(completeAssessment(), { exchanges: [presentationExchange, evaluatedExchange, secondExchange] });
    await screen.findByRole('tablist', { name: 'Report sections' });
    expect(authFetchMock).toHaveBeenCalledTimes(3);

    tab('Overview').focus();
    fireEvent.keyDown(tab('Overview'), { key: 'ArrowRight' });
    expect(tab('Q&A Review').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab('Q&A Review'));
    expect(currentUrl()).toContain('tab=qa');
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe('report-tab-qa');

    fireEvent.keyDown(tab('Q&A Review'), { key: 'End' });
    expect(tab('Action Plan').getAttribute('aria-selected')).toBe('true');
    expect(currentUrl()).toContain('tab=plan');
    fireEvent.keyDown(tab('Action Plan'), { key: 'ArrowRight' });
    expect(tab('Overview').getAttribute('aria-selected')).toBe('true');
    expect(currentUrl()).not.toContain('tab=');
    fireEvent.keyDown(tab('Overview'), { key: 'ArrowLeft' });
    expect(tab('Action Plan').getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tab('Action Plan'), { key: 'Home' });
    expect(tab('Overview').getAttribute('aria-selected')).toBe('true');
    expect(tab('Overview').tabIndex).toBe(0);
    expect(tab('Investors').tabIndex).toBe(-1);

    fireEvent.click(screen.getByRole('button', { name: /Review your answers/u }));
    expect(tab('Q&A Review').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(tab('Investors'));
    expect(screen.getByRole('heading', { name: 'Simulated panel outcome' })).toBeTruthy();
    await flushReactPromises();
    expect(authFetchMock).toHaveBeenCalledTimes(3);
  });

  it('opens the tab and the answer named in a deep link', async () => {
    renderV2(completeAssessment(), { exchanges: [presentationExchange, evaluatedExchange, secondExchange], search: '?session=synthetic-session-1&tab=qa&q=exchange-2' });

    expect(await screen.findByRole('heading', { level: 3, name: 'How did you set the price?' })).toBeTruthy();
    expect(tab('Q&A Review').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: /Sarah.*How did you set the price/u }).getAttribute('aria-current')).toBe('true');
  });

  it('opens the Investors tab from a deep link with the canonical outcomes and one disclaimer', async () => {
    renderV2(completeAssessment(), { exchanges: [evaluatedExchange], search: '?session=synthetic-session-1&tab=investors' });

    expect(await screen.findByRole('heading', { name: 'Simulated panel outcome' })).toBeTruthy();
    expect(screen.getByText('Panel views differ: 1 of 2 are interested; 1 of 2 want more evidence.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Marcus' })).toBeTruthy();
    expect(screen.getByText('Show paid pilots.')).toBeTruthy();
    expect(screen.getByText('Named the buyer')).toBeTruthy();
    expect(screen.getAllByText(/Simulated investors\. This is practice feedback/u)).toHaveLength(1);
    expect(screen.queryByText(/· Simulated/u)).toBeNull();
  });

  it('links an action to the answer it came from', async () => {
    renderV2(completeAssessment(), { exchanges: [evaluatedExchange, secondExchange], search: '?session=synthetic-session-1&tab=plan' });

    fireEvent.click(await screen.findByRole('button', { name: /Marcus’s question/u }));
    expect(tab('Q&A Review').getAttribute('aria-selected')).toBe('true');
    expect(currentUrl()).toContain('q=exchange-1');
    expect(screen.getByRole('heading', { level: 3, name: 'Who pays for this?' })).toBeTruthy();
  });
});

describe('EV2 Q&A Review', () => {
  it('titles an opening presentation, never shows a blank heading, "Practice prompt" or "Responded"', async () => {
    renderV2(completeAssessment(), { exchanges: [presentationExchange, evaluatedExchange], search: '?session=synthetic-session-1&tab=qa&q=exchange-0' });

    const heading = await screen.findByRole('heading', { level: 3, name: 'How you introduced the business' });
    const article = heading.closest('article') as HTMLElement;
    expect(within(article).getByText('Opening presentation')).toBeTruthy();
    expect(within(article).queryByText(/Question \d+ of/u)).toBeNull();
    expect(screen.getByRole('button', { name: /Opening presentation.*We help small clinics/u })).toBeTruthy();
    expect(screen.getByText('1 question · opening presentation · in session order')).toBeTruthy();
    expect(screen.queryByText('Practice prompt')).toBeNull();
    expect(screen.queryByText(/Responded/u)).toBeNull();
    expect(within(article).getAllByText(/^What you said/u).length).toBeGreaterThan(0);
  });

  it('shows one answer in the approved order: question, two scores, feedback, a visible stronger answer, then collapsed depth', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { container } = renderV2(completeAssessment(), { exchanges: [presentationExchange, evaluatedExchange, secondExchange], search: '?session=synthetic-session-1&tab=qa&q=exchange-1' });

    const heading = await screen.findByRole('heading', { level: 3, name: 'Who pays for this?' });
    const article = heading.closest('article') as HTMLElement;
    expect(within(article).getByText('Marcus · Business model & unit economics')).toBeTruthy();
    expect(within(article).getByText('Question 1 of 2')).toBeTruthy();
    expect(within(article).getByText('Answer Performance')).toBeTruthy();
    expect(within(article).getByText('Business Evidence')).toBeTruthy();
    expect(within(article).getByRole('heading', { name: 'What you did well' })).toBeTruthy();
    expect(within(article).getByRole('heading', { name: 'What needs improvement' })).toBeTruthy();
    expect(within(article).getByRole('heading', { name: 'A stronger way to answer' })).toBeTruthy();
    expect(Array.from(container.querySelectorAll('mark')).map((mark) => mark.textContent)).toEqual(['[price]', '[number]']);
    expect(within(article).getByText('Practice hint shown')).toBeTruthy();

    // The visual order the owner specified.
    const text = article.textContent ?? '';
    const order = ['Who pays for this?', 'Answer Performance', 'What you did well', 'A stronger way to answer', 'Your original answer', 'Why Marcus cares', 'Evidence and calculations', 'What to prepare next', 'Next'];
    const positions = order.map((part) => text.indexOf(part));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);

    // Depth is collapsed by default; the original answer is verbatim inside it.
    const sections = Array.from(article.querySelectorAll('details'));
    expect(sections.length).toBe(4);
    expect(sections.every((section) => !section.open)).toBe(true);
    const original = within(article).getAllByText(/^Your original answer/u)[0].closest('details') as HTMLDetailsElement;
    expect(within(original).getByText('Clinics pay 20,000 naira per month.')).toBeTruthy();
    expect(within(article).queryByText(/Judged on/u)).toBeNull();

    // Copy copies the real suggested wording.
    fireEvent.click(within(article).getByRole('button', { name: 'Copy' }));
    await flushReactPromises();
    expect(writeText).toHaveBeenCalledWith('Clinics pay [price] per month; [number] have agreed to a paid pilot.');

    // Next / Previous move between answers without fetching anything.
    const callsBefore = authFetchMock.mock.calls.length;
    fireEvent.click(within(article).getByRole('button', { name: /Next/u }));
    expect(await screen.findByRole('heading', { level: 3, name: 'How did you set the price?' })).toBeTruthy();
    expect(currentUrl()).toContain('q=exchange-2');
    expect(screen.getByText('Question 2 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Previous/u }));
    expect(await screen.findByRole('heading', { level: 3, name: 'Who pays for this?' })).toBeTruthy();
    await flushReactPromises();
    expect(authFetchMock.mock.calls.length).toBe(callsBefore);
  });

  it('says the answers could not be loaded (not "none captured") when the request fails', async () => {
    authFetchMock.mockImplementation((url: string) => {
      if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse(v2Session()));
      if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse(completeAssessment()));
      if (url.endsWith('/exchanges')) return Promise.reject(new Error('offline'));
      return Promise.resolve(jsonResponse({}, 404));
    });
    render(<MemoryRouter initialEntries={['/report?session=synthetic-session-1&tab=qa']}><PostPitchReport /></MemoryRouter>);

    expect(await screen.findByText('Your answers couldn’t be loaded. Check your connection and try again.')).toBeTruthy();
    expect(screen.queryByText('No answers were captured in this session.')).toBeNull();
    expect(screen.getByText('Offline', { exact: true })).toBeTruthy();
  });

  it('sorts weakest first by stored score and filters by investor', async () => {
    renderV2(completeAssessment(), { exchanges: [presentationExchange, evaluatedExchange, secondExchange], search: '?session=synthetic-session-1&tab=qa' });
    const list = await screen.findByRole('list', { name: 'Questions and answers' });

    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'weakest' } });
    expect(within(list).getAllByRole('button').map((row) => row.textContent?.match(/(\d+)\/100/u)?.[1])).toEqual(['61', '66', '72']);
    expect(screen.getByText(/weakest first/u)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Investor'), { target: { value: 'Sarah' } });
    expect(within(screen.getByRole('list', { name: 'Questions and answers' })).getAllByRole('button')).toHaveLength(1);
  });
});

describe('EV2 PDF downloads', () => {
  it('offers the report PDF and the Q&A PDF, each from its own server route', async () => {
    renderV2(completeAssessment(), { exchanges: [evaluatedExchange] });
    const reportButton = await screen.findByRole('button', { name: 'Download Report PDF' });
    const qaButton = screen.getByRole('button', { name: 'Download Q&A PDF' });
    const pdfResponse = () => Promise.resolve(new Response(new Blob(['%PDF-1.3']), { status: 200, headers: { 'Content-Type': 'application/pdf' } }));
    const urls: string[] = [];
    const previous = authFetchMock.getMockImplementation();
    authFetchMock.mockImplementation((url: string, init?: unknown) => {
      if (url.includes('/pdf')) { urls.push(url); return pdfResponse(); }
      return previous!(url, init);
    });
    const createObjectURL = vi.fn(() => 'blob:report');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    fireEvent.click(reportButton);
    await flushReactPromises();
    fireEvent.click(qaButton);
    await flushReactPromises();
    expect(urls).toEqual(['/api/sessions/synthetic-session-1/pdf', '/api/sessions/synthetic-session-1/pdf?type=qa']);
  });
});

describe('EV2 stronger answer states (coaching correction)', () => {
  const withSuggestion = (details: Record<string, unknown>) => ({
    ...evaluatedExchange,
    result: evaluatedResult(47, { nextActions: ['Define one authorised order end to end.'], ...details }),
  });
  const openAnswer = async (exchange: unknown, assessment = completeAssessment()) => {
    renderV2(assessment, { exchanges: [exchange], search: '?session=synthetic-session-1&tab=qa&q=exchange-1' });
    const heading = await screen.findByRole('heading', { level: 3, name: 'Who pays for this?' });
    return heading.closest('article') as HTMLElement;
  };

  it('no safe wording: shows an answer structure built from the validated feedback, never a blank section or Copy', async () => {
    const article = await openAnswer(withSuggestion({ strongerAnswer: null, suggestion: { status: 'structure', reasons: ['tense_upgrade'], derived: [] } }));
    const section = within(article).getByRole('heading', { name: 'A stronger way to answer' }).closest('section') as HTMLElement;
    expect(within(section).getByText(/couldn’t write wording that stays within what you actually said/u)).toBeTruthy();
    expect(within(section).getByText('Answer “Who pays for this?” in your first sentence.')).toBeTruthy();
    expect(within(section).getByText('“Clinics pay 20,000 naira per month”')).toBeTruthy();
    expect(within(section).getByText('Add evidence from a paying customer.')).toBeTruthy();
    expect(within(section).getByText('Define one authorised order end to end.')).toBeTruthy();
    expect(within(article).queryByRole('button', { name: 'Copy' })).toBeNull();
    expect(within(article).queryByText(/tense_upgrade/u)).toBeNull();
  });

  it('an older extractive fallback (the founder’s own words) is never presented as a stronger answer', async () => {
    const article = await openAnswer(withSuggestion({ strongerAnswer: 'Clinics pay 20,000 naira per month.', guardFlags: ['guard_dropped_answer', 'extractive_fallback'] }));
    expect(within(article).queryByRole('button', { name: 'Copy' })).toBeNull();
    expect(within(article).getByText(/here is how to build it yourself/u)).toBeTruthy();
  });

  it('while the analysis runs, a suggestion still being written says so', async () => {
    renderV2({ status: 'processing', retry: { allowed: false } }, { exchanges: [withSuggestion({ strongerAnswer: null, suggestion: { status: 'missing', reasons: ['missing'], derived: [] } })] });
    fireEvent.click(await screen.findByRole('button', { name: /Marcus.*Who pays for this/u }));
    expect(screen.getByText('Writing a stronger version of this answer…')).toBeTruthy();
  });

  it('an answer that was already strong is told so; a calculation from the founder’s own figures is shown', async () => {
    const strong = await openAnswer(withSuggestion({ strongerAnswer: null, suggestion: { status: 'not_needed', reasons: [], derived: [] } }));
    expect(within(strong).getByText(/Your answer already does this well/u)).toBeTruthy();
    cleanup();
    const derived = await openAnswer(withSuggestion({
      strongerAnswer: 'If our ten interested distributors each paid twenty thousand naira, that would be 200,000 naira a month, which we still need to confirm.',
      suggestion: { status: 'repaired', reasons: ['missing'], derived: [{ value: 200000, expression: '20,000 × 10 = 200,000' }] },
    }));
    expect(within(derived).getAllByText(/Calculated from your figures: 20,000 × 10 = 200,000/u).length).toBeGreaterThan(0);
    expect(within(derived).getByRole('button', { name: 'Copy' })).toBeTruthy();
  });

  it('Free plan: a locked answer shows its scores and one upgrade notice, and no suggested wording', async () => {
    const locked = { ...evaluatedExchange, answerText: null, contentLocked: true, result: { ...evaluatedExchange.result, details: null } };
    const article = await openAnswer(locked, completeAssessment({ access: FREE_ACCESS }));
    expect(within(article).getByText('Detailed feedback for this answer is locked')).toBeTruthy();
    expect(within(article).queryByRole('heading', { name: 'A stronger way to answer' })).toBeNull();
    expect(within(article).getByText('72')).toBeTruthy();
  });
});

describe('EV2 report states (IT-11)', () => {
  it('processing: shows the session, real milestones, the way back via My Pitches, and polls', async () => {
    vi.useFakeTimers();
    let assessmentCalls = 0;
    let exchangeCalls = 0;
    authFetchMock.mockImplementation((url: string) => {
      if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse(v2Session()));
      if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse(++assessmentCalls === 1 ? { status: 'pending', retry: { allowed: false } } : completeAssessment()));
      if (url.endsWith('/exchanges')) return ++exchangeCalls === 1 ? Promise.resolve(jsonResponse({ exchanges: [evaluatedExchange] })) : Promise.reject(new Error('offline'));
      return Promise.resolve(jsonResponse({}, 404));
    });
    render(<MemoryRouter initialEntries={['/report?session=synthetic-session-1']}><PostPitchReport /></MemoryRouter>);
    await flushReactPromises();
    expect(screen.getByText('Analysing your session')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Northstar Demo' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'My Pitches' }).getAttribute('href')).toBe('/archive');
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByText(/\d+ ?%/u)).toBeNull();
    expect(screen.queryByText('Complete')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    await flushReactPromises();
    expect(screen.getByText('Offline', { exact: true })).toBeTruthy();
    expect(screen.getByText('72')).toBeTruthy();
    expect(assessmentCalls).toBe(2);
  });

  it('processing: counts answers already reviewed and lets the founder open them', async () => {
    const pending = { ...secondExchange, result: { status: 'pending', answerStatus: null, answerPerformance: null, businessEvidence: null, details: null } };
    const unratable = { ...secondExchange, id: 'exchange-3', ordinal: 3, structuralStatus: 'no_response', result: { status: 'not_assessed', details: null } };
    renderV2({ status: 'processing', retry: { allowed: false } }, { exchanges: [evaluatedExchange, pending, unratable] });

    expect(await screen.findByText('1 of 2 answers reviewed so far.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Marcus.*Who pays for this/u }));
    expect(screen.getByText('Add evidence from a paying customer.')).toBeTruthy();
  });

  it('shows the long-running copy after three minutes', async () => {
    vi.useFakeTimers();
    authFetchMock.mockImplementation((url: string) => {
      if (url === '/api/sessions/synthetic-session-1') return Promise.resolve(jsonResponse(v2Session()));
      if (url.endsWith('/assessment')) return Promise.resolve(jsonResponse({ status: 'processing', retry: { allowed: false } }));
      if (url.endsWith('/exchanges')) return Promise.resolve(jsonResponse({ exchanges: [] }));
      return Promise.resolve(jsonResponse({}, 404));
    });
    renderRoute();
    await flushReactPromises();
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(screen.getByText(/Taking longer than usual/u)).toBeTruthy();
  });

  it('partial: one notice with accurate counts, the reviewed answers, a server-allowed retry and no verdict', async () => {
    const failed = { ...secondExchange, result: { status: 'failed', answerStatus: null, answerPerformance: null, businessEvidence: null, details: null } };
    renderV2({
      status: 'partial', statusReason: 'answer_evaluation_incomplete', mode: 'panel', scores: null, verdict: {
        version: 1, status: 'insufficient_information', panelSummary: 'There was not enough validated business evidence to record final panel views.',
        investors: [{ investor: 'Marcus', outcome: 'insufficient_information', headline: 'Insufficient information to record this investor’s view.' }],
      },
      pitchPerformance: null, investmentReadiness: null, findings: null, improvementPlan: null,
      coverage: { exchanges: 3, evaluated: 2, failed: 1, failures: { 'exchange-2': 'evidence_refs' } },
      access: FULL_ACCESS, retry: { allowed: true, remaining: 2 },
    }, { exchanges: [presentationExchange, evaluatedExchange, failed] });

    expect(await screen.findByText('Part of the analysis didn’t finish')).toBeTruthy();
    expect(screen.getByText(/We reviewed 1 of 2 questions and your opening presentation\./u)).toBeTruthy();
    expect(screen.getByText('Partly complete')).toBeTruthy();
    expect(within(screen.getByRole('tablist')).getAllByRole('tab').map((element) => element.textContent)).toEqual(['Overview', 'Q&A Review', 'Investors', 'Action Plan']);
    expect(screen.queryByText(/Insufficient information|Not enough to assess|This part didn’t finish|didn't finish\./u)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Pitch Performance' })).toBeNull();
    expect(screen.getByText('From the answers reviewed so far.')).toBeTruthy();

    // Sections that didn't finish stay reachable with one honest state, never placeholder investor cards.
    fireEvent.click(tab('Investors'));
    expect(screen.getByRole('heading', { name: 'The panel’s final views didn’t finish' })).toBeTruthy();
    expect(screen.getByText(/not the panel’s judgement of your business/u)).toBeTruthy();
    expect(screen.queryByText(/Insufficient information|Not enough to assess/u)).toBeNull();
    expect(screen.queryByRole('heading', { level: 3, name: 'Marcus' })).toBeNull();
    expect(screen.getByRole('button', { name: /Retry analysis/u })).toBeTruthy();
    fireEvent.click(tab('Action Plan'));
    expect(screen.getByRole('heading', { name: 'Your action plan didn’t finish' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pitch again with the same setup/u })).toBeTruthy();

    fireEvent.click(tab('Q&A Review'));
    fireEvent.click(screen.getByRole('button', { name: /Sarah.*How did you set the price/u }));
    expect(screen.getByText(/couldn’t be reviewed because of a processing problem/u)).toBeTruthy();
    expect(screen.queryByText(/evidence_refs/u)).toBeNull();

    fireEvent.click(tab('Overview'));
    fireEvent.click(screen.getByRole('button', { name: /Retry analysis/u }));
    expect(await screen.findByText('Analysing your session')).toBeTruthy();
    expect(authFetchMock).toHaveBeenCalledWith('/api/sessions/synthetic-session-1/assessment/retry', expect.objectContaining({ method: 'POST' }));
  });

  it('failed: one calm recovery state with Retry analysis and saved answers, never a verdict, investors or a score', async () => {
    const failedResult = { status: 'failed', answerStatus: null, answerPerformance: null, businessEvidence: null, details: null };
    renderV2({
      status: 'failed', statusReason: 'evaluation_failed', scores: null,
      verdict: { version: 1, status: 'ready', investors: [{ investor: 'Marcus', outcome: 'not_ready', headline: 'STORED VERDICT MUST NOT SHOW' }] },
      coverage: { exchanges: 3, evaluated: 0, failed: 3, failures: { 'exchange-0': 'evidence_refs', 'exchange-1': 'evidence_refs', 'exchange-2': 'evidence_refs' } },
      access: FULL_ACCESS, retry: { allowed: true, remaining: 3 },
    }, { exchanges: [presentationExchange, evaluatedExchange, secondExchange].map((exchange) => ({ ...exchange, result: failedResult })) });

    expect(await screen.findByText('We couldn’t finish analysing this session')).toBeTruthy();
    expect(screen.getByText(/This isn’t a judgement of your pitch/u)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retry analysis/u })).toBeTruthy();
    expect(screen.getByText('View your saved answers (3)')).toBeTruthy();
    expect(screen.getByText('Clinics pay 20,000 naira per month.')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByText('STORED VERDICT MUST NOT SHOW')).toBeNull();
    expect(screen.queryByText(/Not ready yet|Insufficient information|didn’t finish\./u)).toBeNull();
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.queryByRole('button', { name: /PDF/u })).toBeNull();
  });

  it('failed: once the server cap is reached there is no retry button, only support and pitch again', async () => {
    renderV2({ status: 'failed', statusReason: 'evaluation_failed', scores: null, retry: { allowed: false, remaining: 0 } });
    expect(await screen.findByText(/retried the maximum number of times/u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Retry analysis/u })).toBeNull();
    expect(screen.getByRole('link', { name: 'contact support' }).getAttribute('href')).toBe('/support');
    expect(screen.getByRole('button', { name: /Pitch again/u })).toBeTruthy();
  });

  it('failed: a retry refused at the cap is explained and the button is withdrawn', async () => {
    renderV2({ status: 'failed', statusReason: 'evaluation_failed', scores: null, retry: { allowed: true, remaining: 1 } }, {
      retry: () => jsonResponse({ error: 'This assessment has been retried the maximum number of times.', code: 'RETRY_LIMIT' }, 429),
    });
    fireEvent.click(await screen.findByRole('button', { name: /Retry analysis/u }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Retry analysis/u })).toBeNull();
  });

  it('insufficient evidence: explains what could not be assessed and offers Pitch again, without a verdict', async () => {
    renderV2({
      status: 'insufficient_evidence', statusReason: 'too_short', scores: null, retry: { allowed: false, remaining: 3 },
      verdict: { version: 1, status: 'insufficient_information', investors: [{ investor: 'Marcus', outcome: 'insufficient_information', headline: 'Insufficient information to record this investor’s view.' }] },
      deliveryMetrics: { founderWords: 14 },
    }, { exchanges: [{ ...presentationExchange, answerText: 'Hi, so we are building an app for, sorry.', result: { status: 'not_assessed', details: null } }] });

    expect(await screen.findByText('Not enough of the pitch was captured to assess')).toBeTruthy();
    expect(screen.getByText(/too short for a fair assessment/u)).toBeTruthy();
    expect(screen.getByText('About 14 words were captured from you in this session.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pitch again/u })).toBeTruthy();
    expect(screen.queryByText(/Insufficient information to record/u)).toBeNull();
    expect(screen.queryByText(/0\/100/u)).toBeNull();
  });

  it('Pitch again opens setup with the existing re-pitch state', async () => {
    renderV2({ status: 'insufficient_evidence', statusReason: 'too_short', scores: null, retry: { allowed: false } });
    fireEvent.click(await screen.findByRole('button', { name: /Pitch again/u }));
    const state = JSON.parse(screen.getByTestId('setup-state').textContent ?? 'null');
    expect(state.repitch.parentSessionId).toBe('synthetic-session-1');
    expect(state.repitch.config.businessName).toBe('Northstar Demo');
  });
});

describe('EV2-30 plan access in the redesigned report', () => {
  it('uses server access metadata: locked answers, headline-only investors and the first three actions', async () => {
    const gatedAssessment = completeAssessment({
      access: { fullAnswerCards: false, fullInvestorFeedback: false, fullImprovementPlan: false, liveResearch: false, pdfDownload: false, lockedImprovementItems: 1 },
      verdict: {
        version: 1, status: 'ready', panelSummary: 'PRIVATE PANEL SUMMARY', disclaimer: 'Simulated investors. This is practice feedback, not an investment decision or commitment.',
        investors: [{ investor: 'Marcus', outcome: 'interested', headline: 'Outcome headline is visible', reasons: [{ text: 'PRIVATE INVESTOR REASON' }], wouldChangeMyMind: ['PRIVATE CHANGE CONDITION'] }],
        liveSignals: [{ seq: 1, atSeconds: 30, investor: 'Marcus', state: 'cooling', concern: 'PRIVATE LIVE SIGNAL' }],
      },
      investorFeedback: [{ investor: 'Marcus', exchangeId: 'locked-answer', strengths: ['PRIVATE SUPPLEMENTAL FEEDBACK'] }],
      improvementPlan: [
        { category: 'business_validation', priority: 1, what: 'Visible action one.', relatedExchangeIds: ['locked-answer'] },
        { category: 'business_validation', priority: 2, what: 'Visible action two.' },
        { category: 'business_validation', priority: 3, what: 'Visible action three.' },
        { category: 'business_validation', priority: 3, what: 'PRIVATE FOURTH ACTION' },
      ],
    });
    const lockedExchange = {
      ...evaluatedExchange, id: 'locked-answer', answerText: 'PRIVATE ANSWER TEXT', contentLocked: true,
      result: { ...evaluatedExchange.result, details: { ...evaluatedExchange.result.details, strengths: ['PRIVATE ANSWER DETAIL'], strongerAnswer: 'PRIVATE SUGGESTED WORDING' } },
    };
    const privateText = /PRIVATE (PANEL SUMMARY|INVESTOR REASON|CHANGE CONDITION|LIVE SIGNAL|SUPPLEMENTAL FEEDBACK|FOURTH ACTION|ANSWER TEXT|ANSWER DETAIL|SUGGESTED WORDING)/u;

    renderV2(gatedAssessment, { exchanges: [lockedExchange] });
    expect(await screen.findByRole('button', { name: 'Download Report PDF (paid plans)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download Q&A PDF (paid plans)' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(privateText);

    fireEvent.click(tab('Q&A Review'));
    expect(screen.getByText('Detailed feedback for this answer is locked')).toBeTruthy();
    expect(screen.getAllByText('Who pays for this?').length).toBeGreaterThan(0);
    expect(screen.getAllByText('72').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(privateText);

    fireEvent.click(tab('Investors'));
    expect(screen.getAllByText('Outcome headline is visible').length).toBeGreaterThan(0);
    expect(screen.getByText('Unlock detailed investor feedback')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(privateText);

    fireEvent.click(tab('Action Plan'));
    expect(screen.getByText('Visible action three.')).toBeTruthy();
    expect(screen.getByText('Unlock your full action plan')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Explore plans' }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(privateText);
  });
});

describe('EV2-31 Coach and historical Solo reports', () => {
  it('Coach: a Coach Feedback tab instead of Investors, and retries grouped under the first attempt', async () => {
    const coachPrompt = { ...evaluatedExchange, kind: 'coach_prompt', investor: 'Riley' };
    const retry = {
      ...evaluatedExchange, id: 'exchange-2', ordinal: 2, kind: 'retry', retryOf: 'exchange-1', investor: 'Riley',
      answerText: 'Small clinics lose revenue when patients miss visits, so our reminders bring those patients back.',
      result: { ...evaluatedResult(79), businessEvidence: { state: 'rated', score: 70 }, details: { ...evaluatedResult(79).details, businessEvidence: { state: 'rated', score: 70, label: 'Strong', dims: ['B1'] } } },
    };
    renderV2(completeAssessment({ mode: 'coach', verdict: null, investorFeedback: [{ investor: 'Riley', exchangeId: 'exchange-1', strengths: ['A real customer'], gaps: ['Lead with the problem'], whyItMatters: 'It hooks the listener.' }] }), {
      exchanges: [coachPrompt, retry], session: { mode: 'coach' },
    });

    await screen.findByRole('tablist');
    expect(within(screen.getByRole('tablist')).getAllByRole('tab').map((element) => element.textContent)).toEqual(['Overview', 'Q&A Review', 'Coach Feedback', 'Action Plan']);
    expect(screen.getByRole('button', { name: /Review your coaching moments/u })).toBeTruthy();

    fireEvent.click(tab('Q&A Review'));
    expect(within(screen.getByRole('list', { name: 'Questions and answers' })).getAllByRole('button')).toHaveLength(1);
    expect(screen.getByText('Your first attempt (score basis)')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Your retry' })).toBeTruthy();
    expect(screen.getByText(retry.answerText)).toBeTruthy();
    expect(screen.getByText('More specific')).toBeTruthy();

    fireEvent.click(tab('Coach Feedback'));
    expect(screen.getByRole('heading', { name: 'Riley’s coaching' })).toBeTruthy();
    expect(screen.getByText('It hooks the listener.')).toBeTruthy();
    expect(screen.queryByText('Simulated panel outcome')).toBeNull();
  });

  it('Solo: presentation sections only, no investor tab and readiness not applicable', async () => {
    const segment = { ...presentationExchange, id: 'exchange-0' };
    renderV2(completeAssessment({ mode: 'solo', verdict: null, investorFeedback: [], improvementPlan: [] }), { exchanges: [segment, evaluatedExchange], session: { mode: 'solo' } });

    await screen.findByRole('tablist');
    expect(within(screen.getByRole('tablist')).getAllByRole('tab').map((element) => element.textContent)).toEqual(['Overview', 'Presentation Review', 'Action Plan']);
    expect(screen.getByText('Not applicable')).toBeTruthy();
    fireEvent.click(tab('Presentation Review'));
    expect(screen.getAllByText('Your presentation').length).toBeGreaterThan(0);
    expect(screen.queryByText('Who pays for this?')).toBeNull();
    expect(screen.queryByText('Practice prompt')).toBeNull();
  });

  it('renders every canonical verdict outcome label in the Investors tab', async () => {
    const outcomes = [
      ['interested', 'Interested'],
      ['follow_up', 'Further discussion'],
      ['more_evidence', 'More evidence needed'],
      ['not_aligned', 'Not aligned'],
      ['not_ready', 'Not ready yet'],
      ['insufficient_information', 'Not enough to assess'],
    ];
    const verdict = {
      version: 1,
      status: 'ready',
      investors: outcomes.map(([outcome], index) => ({ investor: `Simulated investor ${index + 1}`, outcome, headline: 'A validated headline.' })),
      disclaimer: 'Simulated investors. This is practice feedback, not an investment decision or commitment.',
    };
    renderV2(completeAssessment({ verdict }), { search: '?session=synthetic-session-1&tab=investors' });

    for (const [, label] of outcomes) expect((await screen.findAllByText(label)).length).toBeGreaterThan(0);
  });
});
