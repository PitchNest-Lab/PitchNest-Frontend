import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { FirstTimeTour } from '../components/FirstTimeTour';
import {
  Users, Target, User, Upload, FileText, Camera, Mic, CheckCircle2,
  Clock, Loader2, Monitor, X, Lock, ArrowRight, RotateCcw,
  Building2, MessageSquareQuote, ShieldCheck
} from 'lucide-react';
import { InvestorAvatar } from '../components/brand/Investor';
import { listBusinesses, type Business } from '../api/businesses';
import { trackEvent } from '../lib/analytics';
import {
  createPracticeDraft,
  getPracticeDraft,
  PRACTICE_QUESTION_MAX,
} from '../api/practice';
import * as Switch from '@radix-ui/react-switch';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { cn } from '../lib/utils';
import { FREE_SESSION_MINUTES, planDurations } from '../lib/entitlements';
import { minutesLabel } from '../lib/billing';
import { useAuth } from '../contexts/AuthContext';
import { useBilling } from '../contexts/BillingContext';
import { useUpgrade } from '../components/ui/UpgradeModal';
import { Skeleton } from '../components/Skeleton';
import { useScreenCapture } from '../hooks/useScreenCapture';
import { fetchFounderPrograms, type FounderProgram } from '../api/founderPrograms';

/**
 * Paid session lengths, in minutes: Founder gets the first two, Pro all four.
 * Free sessions are 4 minutes. Mirrors backend/src/services/entitlementService.ts
 * — the server clamps regardless, so these lists are presentation only.
 */
const DURATION_OPTIONS = [10, 20, 30, 40] as const;
/** The shortest paid length; a Free founder is snapped to 4 minutes below. */
const DEFAULT_DURATION = 10;

/**
 * Sessions paid with credits (1 credit = 1 minute): any whole number of
 * minutes from 5 to 40, checked again by the server. Setup offers the
 * lengths the balance covers, plus "all of it" when that falls between them,
 * so a small balance is never stranded.
 */
const CREDIT_MIN_MINUTES = 5;
const CREDIT_MAX_MINUTES = 40;
const CREDIT_PRESETS = [5, 10, 20, 30, 40];

function creditDurations(balance: number): number[] {
  const usable = Math.min(balance, CREDIT_MAX_MINUTES);
  const presets = CREDIT_PRESETS.filter((minutes) => minutes <= usable);
  return usable >= CREDIT_MIN_MINUTES && !presets.includes(usable) ? [...presets, usable] : presets;
}

const INDUSTRY_OPTIONS = [
  'SaaS & Enterprise',
  'Fintech',
  'Healthtech',
  'Consumer Social & Media',
  'E-commerce & Retail',
  'Artificial Intelligence & ML',
  'CleanTech & Sustainability',
  'Biotech & Life Sciences',
  'DeepTech & Aerospace',
  'EdTech',
  'Crypto & Web3',
  'Hardware / IoT',
  'Logistics & PropTech',
];

const STAGE_OPTIONS = ['Idea / Bootstrap', 'Pre-Seed', 'Seed', 'Series A+'];

/** Keeps a prefilled free-text value (e.g. from a business profile) selectable. */
function withCurrent(options: string[], current: string | undefined): string[] {
  return current && !options.includes(current) ? [current, ...options] : options;
}

/** The setup form's fields, prefilled from a business the founder belongs to. */
function businessSetupValues(business: Pick<Business, 'name' | 'tagline' | 'description' | 'industry' | 'stage'>) {
  const concept = [business.tagline, business.description].map((part) => part?.trim()).filter(Boolean).join('. ');
  return {
    businessName: business.name,
    description: concept,
    industry: business.industry?.trim() || '',
    fundingStage: business.stage?.trim() || '',
  };
}

const setupSchema = z.object({
  mode: z.enum(['panel', 'coach', 'solo']),
  businessName: z.string().min(2, 'Required'),
  description: z.string().min(10, 'Min 10 chars'),
  industry: z.string().min(1, 'Required'),
  investorArchetype: z.string().min(1, 'Required'),
  fundingStage: z.string().min(1, 'Required'),
  aggressiveness: z.number().min(0).max(100),
  riskAppetite: z.number().min(0).max(100),
  tipsEnabled: z.boolean(),
  cameraEnabled: z.boolean(),
  micEnabled: z.boolean(),
  screenShareEnabled: z.boolean(),
  duration: z.number().min(2).max(60),
});

type SetupFormValues = z.infer<typeof setupSchema>;

/** The ten simulated investor personas (values are what the server expects). */
const PERSONA_OPTIONS = [
  { value: 'Seed Stage - Venture Capital', label: 'Seed VC' },
  { value: 'Angel Investor Group', label: 'Angel Group' },
  { value: 'Growth Stage - Venture Capital', label: 'Growth Fund' },
  { value: 'Shark Tank Judge', label: 'TV Deal Panel (simulated)' },
  { value: 'Private Equity', label: 'Private Equity' },
  { value: 'Strategic Corporate VC', label: 'Corporate VC' },
  { value: 'Family Office', label: 'Family Office' },
  { value: 'Y Combinator Partner', label: 'Top Accelerator Partner (simulated)' },
  { value: 'ESG & Impact Investor', label: 'ESG & Impact Investor' },
  { value: 'Demo Presentation', label: 'Demo Presentation' },
];

type ModeOption = { id: SetupFormValues['mode']; name: string; body: string; people: string[]; icon: typeof Users };

const MODES: ModeOption[] = [
  { id: 'panel', name: 'VC Panel', body: 'Three investors question you and follow up on each other.', people: ['Marcus', 'Sarah', 'Chen'], icon: Users },
  { id: 'coach', name: 'Practice Coach', body: 'Riley works through your pitch with you, question by question.', people: ['Riley'], icon: Target },
  { id: 'solo', name: 'Solo Practice', body: 'Deliver your pitch end to end with no interruptions.', people: [], icon: User },
];

const ModeCard = ({ mode, active, onClick }: { mode: ModeOption; active: boolean; onClick: () => void; key?: React.Key }) => (
  <button
    type="button"
    role="radio"
    aria-checked={active}
    onClick={onClick}
    className={cn(
      'relative flex h-full flex-col rounded-xl border p-4 text-left transition-[border-color,box-shadow,background-color] duration-200',
      active
        ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500 dark:bg-brand-500/10'
        : 'border-ink-200 bg-white hover:border-ink-300 dark:border-ink-800 dark:bg-ink-900 dark:hover:border-ink-700',
    )}
  >
    <span className="flex h-8 items-center">
      {mode.people.length > 0 ? (
        <span className="flex -space-x-2">
          {mode.people.map((person) => <InvestorAvatar key={person} name={person} size="sm" className="ring-2 ring-white dark:ring-ink-900" />)}
        </span>
      ) : (
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-100 text-ink-700 dark:bg-ink-800 dark:text-ink-300"><Mic size={15} aria-hidden="true" /></span>
      )}
    </span>
    <span className="mt-3 text-sm font-semibold text-ink-950 dark:text-ink-50">{mode.name}</span>
    <span className="mt-1 text-[13px] leading-relaxed text-ink-600 dark:text-ink-400">{mode.body}</span>
    {active && <CheckCircle2 size={17} className="absolute right-3 top-3 text-brand-600 dark:text-brand-400" aria-hidden="true" />}
  </button>
);

/** A numbered setup step: one card, a title and an optional line under it. */
function SetupSection({ step, icon: Icon, title, description, children }: {
  step?: number;
  icon?: typeof Users;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-ink-200 text-xs font-semibold text-ink-700 dark:border-ink-700 dark:text-ink-300" aria-hidden="true">
          {Icon ? <Icon size={14} /> : step}
        </span>
        <div>
          <h2 className="text-base font-semibold text-ink-950 dark:text-ink-50">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-ink-600 dark:text-ink-400">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export default function PrePitchSetup() {
  const location = useLocation();
  const navigate = useNavigate();
  const { authFetch, user } = useAuth();
  const { showUpgrade } = useUpgrade();
  const { info: billing, loaded: billingLoaded } = useBilling();
  // Missing means no trial: an unknown state never offers Pro lengths.
  const isTrial = (user as any)?.isTrial ?? false;
  const planAllowed: number[] = planDurations(user?.plan, isTrial);
  // The Free plan's 2 sessions in total; the server reports the count only for Free.
  const freeSessions = billingLoaded ? billing.freeSessions : null;
  const freeLeft = freeSessions ? Math.max(0, freeSessions.limit - freeSessions.used) : null;
  // Pay as you go: a Free founder with at least 5 minutes may pay with credits
  // (Pro Founder features for that session). Founders on a plan use the plan.
  const creditBalance = billingLoaded ? billing.credits?.balance ?? 0 : 0;
  const canUseCredits = Boolean(freeSessions) && creditBalance >= CREDIT_MIN_MINUTES;
  const [payWith, setPayWith] = useState<'free' | 'credits'>('free');
  const usingCredits = canUseCredits && payWith === 'credits';
  const allowedDurations: number[] = usingCredits ? creditDurations(creditBalance) : planAllowed;
  const isFreeLength = !usingCredits && planAllowed.length === 1 && planAllowed[0] === FREE_SESSION_MINUTES;
  const durationOptions: number[] = usingCredits
    ? allowedDurations
    : isFreeLength ? [FREE_SESSION_MINUTES, ...DURATION_OPTIONS] : [...DURATION_OPTIONS];
  // With both free sessions used, minutes are the way to pitch.
  useEffect(() => {
    if (canUseCredits && freeLeft === 0) setPayWith('credits');
  }, [canUseCredits, freeLeft]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [availableDecks, setAvailableDecks] = useState<any[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<any>(null);
  const deckFileInputRef = useRef<HTMLInputElement>(null);
  /** Server-authoritative attempt state for a re-pitch (req 17). null while
   *  loading or when this is a first pitch, where the gate does not apply. */
  const [attemptState, setAttemptState] = useState<{
    canStartNewAttempt: boolean;
    attemptsUsed: number;
    maxAttempts: number;
  } | null>(null);

  // Business practice bridge. Optional: AI-first founders can practise
  // without ever creating a business. When one is chosen, submit mints a
  // short-lived practice draft so the server can verify membership and link
  // the private session to the business.
  const [searchParams] = useSearchParams();
  const requestedProgramId = searchParams.get('program') || '';
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [selectedBusinessId, setSelectedBusinessId] = useState('');
  const [programs, setPrograms] = useState<FounderProgram[]>([]);
  const [programsLoaded, setProgramsLoaded] = useState(false);
  const [programsAvailable, setProgramsAvailable] = useState(false);
  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [shareProgramReplay, setShareProgramReplay] = useState(false);
  const [practiceQuestion, setPracticeQuestion] = useState('');
  const [bridgeError, setBridgeError] = useState('');
  const businessPrefillApplied = useRef(false);

  useEffect(() => {
    let cancelled = false;
    fetchFounderPrograms(authFetch)
      .then((result) => {
        if (cancelled) return;
        setPrograms(result);
        setProgramsAvailable(true);
        setSelectedProgramId((current) => current && result.some((item) => String(item.organizationId) === current)
          ? current
          : requestedProgramId && result.some((item) => String(item.organizationId) === requestedProgramId)
            ? requestedProgramId
            : '');
      })
      .catch(() => {
        if (!cancelled) {
          setPrograms([]);
          setProgramsAvailable(false);
        }
      })
      .finally(() => { if (!cancelled) setProgramsLoaded(true); });
    return () => { cancelled = true; };
  }, [authFetch, requestedProgramId]);

  const handleUploadDeck = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const tempId = 'temp-' + Date.now();
    const tempDeck = {
      id: tempId,
      name: file.name.replace(/\.[^/.]+$/, ""),
      size: parseFloat((file.size / (1024 * 1024)).toFixed(2)),
      status: "DRAFT"
    };

    setAvailableDecks(prev => [tempDeck, ...prev]);
    setSelectedDeck(tempDeck);

    const formData = new FormData();
    formData.append('deck', file);

    try {
      const res = await authFetch('/api/upload-deck', {
        method: 'POST',
        body: formData
      });

      if (!res.ok) {
        // The server explains exactly what it rejected (file type, size);
        // surfacing that beats a generic "Upload failed".
        const reason = await res.json().catch(() => null);
        throw new Error(reason?.error || "Upload failed");
      }
      const savedDeck = await res.json();

      setAvailableDecks(prev => 
        prev.map(d => d.id === tempId ? {
          ...savedDeck,
          image: "/deck-placeholder.svg"
        } : d)
      );
      setSelectedDeck(savedDeck);
    } catch (err) {
      console.error("Failed to upload deck:", err);
      alert(err instanceof Error && err.message !== "Upload failed"
        ? err.message
        : "Failed to upload pitch deck. Please try again.");
      setAvailableDecks(prev => prev.filter(d => d.id !== tempId));
      setSelectedDeck(null);
    }
  };

  const { isCapturing, startCapture, stopCapture } = useScreenCapture((frame, index) => {});

  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm<SetupFormValues>({
    resolver: zodResolver(setupSchema),
    defaultValues: {
      mode: 'panel',
      businessName: 'My Startup',
      description: 'We are building the next generation of AI tools for enterprise.', 
      industry: 'SaaS & Enterprise',
      investorArchetype: 'Seed Stage - Venture Capital', 
      fundingStage: localStorage.getItem('pitchnest_funding_stage') || 'Pre-Seed',
      aggressiveness: 60, 
      riskAppetite: 75,
      tipsEnabled: localStorage.getItem('pn_coaching_tips') !== 'off',
      cameraEnabled: false, // Camera is disabled for now (avoiding heavy video storage)
      micEnabled: true,
      screenShareEnabled: false,
      // The shortest paid length. A Free founder is snapped to 4 minutes by
      // the plan check below; a paid founder picks longer explicitly.
      duration: DEFAULT_DURATION,
    }
  });

  const currentMode = watch('mode');
  const cameraEnabled = watch('cameraEnabled');
  const micEnabled = watch('micEnabled');
  const screenShareEnabled = watch('screenShareEnabled');
  const canScreenShare = typeof navigator?.mediaDevices?.getDisplayMedia === 'function';
  const aggressiveness = watch('aggressiveness');
  const riskAppetite = watch('riskAppetite');
  const tipsEnabled = watch('tipsEnabled');
  const duration = watch('duration') || DEFAULT_DURATION;
  const industryValue = watch('industry');
  const fundingStageValue = watch('fundingStage');
  const selectedBusiness = businesses.find((business) => business.id === selectedBusinessId) || null;

  const applyBusinessValues = (values: ReturnType<typeof businessSetupValues>) => {
    if (values.businessName) setValue('businessName', values.businessName, { shouldValidate: true });
    if (values.description) setValue('description', values.description, { shouldValidate: true });
    if (values.industry) setValue('industry', values.industry, { shouldValidate: true });
    if (values.fundingStage) setValue('fundingStage', values.fundingStage, { shouldValidate: true });
    // A business's free-text industry/stage may not be a stock option yet; the
    // matching <option> only exists after the re-render, so set the selects
    // again once it does, keeping the DOM and the form value in step.
    window.setTimeout(() => {
      if (values.industry) setValue('industry', values.industry);
      if (values.fundingStage) setValue('fundingStage', values.fundingStage);
    }, 0);
  };

  const chooseBusiness = (businessId: string) => {
    setSelectedBusinessId(businessId);
    setBridgeError('');
    const business = businesses.find((item) => item.id === businessId);
    if (business) applyBusinessValues(businessSetupValues(business));
  };

  const preSelectedDeckName = location.state?.preSelectedDeck;
  // "Pitch Again": previous session's config + compact previous-attempt context
  // (built by buildRepitchState). When present, it wins over profile prefill.
  const repitch = location.state?.repitch;

  useEffect(() => {
    if (!programsLoaded || !repitch?.config?.programOrganizationId) return;
    const preferred = String(repitch.config.programOrganizationId);
    setSelectedProgramId(programs.some((program) => String(program.organizationId) === preferred) ? preferred : '');
  }, [programsLoaded, programs, repitch?.config?.programOrganizationId]);

  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const res = await authFetch('/api/decks');
        if (res.ok) {
          const data = await res.json();
          setAvailableDecks(data);
          if (repitch?.config?.deckId || repitch?.config?.deckName) {
            // Re-select the same deck as the previous attempt if it still exists.
            setSelectedDeck(
              data.find((d: any) => d.id === repitch.config.deckId) ||
              data.find((d: any) => d.name === repitch.config.deckName) ||
              data[0] || null,
            );
          }
          else if (preSelectedDeckName) setSelectedDeck(data.find((d: any) => d.name === preSelectedDeckName) || data[0]);
          else if (data.length > 0) setSelectedDeck(data[0]);
        }
      } catch (err) {
        console.error("Failed to fetch decks:", err);
      }

      try {
        // Skip profile prefill when re-pitching — it would overwrite the
        // previous session's values applied below.
        const profileRes = repitch ? null : await authFetch('/api/profile');
        if (profileRes?.ok) {
          const profile = await profileRes.json();
          if (profile) {
            if (profile.startup_name) {
              setValue('businessName', profile.startup_name);
              localStorage.setItem('pitchnest_startup_name', profile.startup_name);
            }
            if (profile.industry) {
              setValue('industry', profile.industry);
            }
            if (profile.funding_stage) {
              setValue('fundingStage', profile.funding_stage);
              localStorage.setItem('pitchnest_funding_stage', profile.funding_stage);
            }
          }
        }
      } catch (err) {
        console.error("Failed to fetch profile in PrePitchSetup:", err);
      } finally {
        // Re-pitch prefill — applied last so nothing overwrites it. Old rows
        // without a pitch_config snapshot prefill only name + mode.
        const c = repitch?.config;
        if (c) {
          if (c.mode === 'panel' || c.mode === 'coach' || c.mode === 'solo') setValue('mode', c.mode);
          if (c.businessName) setValue('businessName', c.businessName);
          if (c.description) setValue('description', c.description);
          if (c.industry) setValue('industry', c.industry);
          if (c.investorArchetype) setValue('investorArchetype', c.investorArchetype);
          if (c.fundingStage) setValue('fundingStage', c.fundingStage);
          if (typeof c.aggressiveness === 'number') setValue('aggressiveness', c.aggressiveness);
          if (typeof c.riskAppetite === 'number') setValue('riskAppetite', c.riskAppetite);
          // Only restore a duration this user may actually run. A saved config
          // from a Pro session (or from before the tiers existed) would
          // otherwise prefill a locked value and get silently clamped anyway.
          if (typeof c.duration === 'number' && allowedDurations.includes(c.duration)) {
            setValue('duration', c.duration);
          }
        }
        setIsLoading(false);
      }
    };
    fetchInitialData();
  }, [preSelectedDeckName]);

  // The live room loads on demand (App.tsx). Fetch its code while the founder
  // fills in this form, so "Enter Live Room" opens instantly. Same module as
  // the route's import, so the browser downloads it once.
  useEffect(() => {
    void import('./LivePitchRoom').catch(() => {
      // Non-fatal: the route will load it (and retry) when opened.
    });
    trackEvent({
      name: 'practice_setup_opened',
      properties: { fromBusiness: Boolean(searchParams.get('business') || searchParams.get('draft')) },
    });
  }, []);

  // The plan arrives asynchronously (/me resolves on mount and on window
  // focus), and a downgrade can land while this form is open. If the selected
  // duration is no longer permitted, snap it back so the user is never shown a
  // length the server will silently clamp.
  useEffect(() => {
    if (!allowedDurations.includes(duration)) {
      // A credit session starts at 10 minutes when the balance covers it.
      const next = usingCredits
        ? allowedDurations.includes(DEFAULT_DURATION) ? DEFAULT_DURATION : allowedDurations[allowedDurations.length - 1]
        : allowedDurations[0];
      if (next !== undefined) setValue('duration', next);
    }
  }, [duration, user?.plan, usingCredits, creditBalance, setValue]);

  // Load the founder's businesses, then apply any business handoff once the
  // profile / re-pitch prefill above has run: a business wins over the legacy
  // onboarding profile, but never over an explicit "Pitch Again".
  useEffect(() => {
    if (isLoading || businessPrefillApplied.current) return;
    businessPrefillApplied.current = true;
    let cancelled = false;
    (async () => {
      let list: Business[] = [];
      try {
        list = await listBusinesses(authFetch);
        if (!cancelled) setBusinesses(list);
      } catch {
        // Workspace unavailable (for example before migration 0019): the
        // founder can still practise without a business.
      }
      if (cancelled) return;

      const draftId = searchParams.get('draft');
      if (draftId) {
        try {
          const draft = await getPracticeDraft(authFetch, draftId);
          if (cancelled) return;
          setSelectedBusinessId(draft.businessId);
          if (draft.question) setPracticeQuestion(draft.question);
          setValue('mode', draft.mode);
          if (!repitch) applyBusinessValues(draft.context);
        } catch (error) {
          if (!cancelled) {
            setBridgeError(error instanceof Error ? error.message : 'This practice link has expired.');
          }
        }
        return;
      }

      const requestedBusinessId =
        searchParams.get('business') || location.state?.businessId || repitch?.config?.businessId || '';
      const business = list.find((item) => item.id === requestedBusinessId);
      if (business) {
        setSelectedBusinessId(business.id);
        if (!repitch) applyBusinessValues(businessSetupValues(business));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isLoading]);

  const toggleScreenShare = async (checked: boolean) => {
    if (checked) {
      const stream = await startCapture();
      setValue('screenShareEnabled', !!stream);
    } else {
      stopCapture();
      setValue('screenShareEnabled', false);
    }
  };

  // Re-pitch attempt gate (reqs 13/14/17). Ask the server whether another live
  // session may start for this pitch. This is a convenience for the UI only —
  // the authoritative gate runs at session start in restSocket, so refreshing,
  // a second tab, re-login or edited client state can never buy a 6th attempt.
  useEffect(() => {
    const parentId = repitch?.parentSessionId;
    if (!parentId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch(`/api/sessions/${parentId}/attempts`);
        if (res.ok && !cancelled) {
          const data = await res.json();
          setAttemptState({
            canStartNewAttempt: !!data.canStartNewAttempt,
            attemptsUsed: Number(data.attemptsUsed) || 0,
            maxAttempts: Number(data.maxAttempts) || 5,
          });
        }
      } catch (err) {
        console.error("Failed to load attempt state:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repitch?.parentSessionId]);

  const onSubmit = async (data: SetupFormValues) => {
    // Client gate mirrors the server's; if the server still refuses (a race
    // with another tab), the socket close code 4006 explains itself in-room.
    if (attemptState && !attemptState.canStartNewAttempt) {
      alert(
        `This pitch has used all ${attemptState.maxAttempts} attempts. Its report, transcript and audio replay stay available — start a new pitch to keep practising.`,
      );
      return;
    }
    if (usingCredits) {
      // Not enough minutes for this length: the room would refuse it.
      // The server holds the minutes itself (CREDITS_INSUFFICIENT otherwise).
      if (data.duration > creditBalance) {
        showUpgrade('credits', { needed: data.duration, balance: creditBalance });
        return;
      }
    } else if (freeSessions && freeLeft === 0) {
      // Both free sessions used: the room would refuse it, so offer the plans here.
      // The server's own check (PLAN_QUOTA_EXCEEDED) still applies in the room.
      showUpgrade('sessions', { used: freeSessions.used, limit: freeSessions.limit });
      return;
    }
    setIsSubmitting(true);
    setBridgeError('');
    try {
      localStorage.setItem('pn_coaching_tips', data.tipsEnabled ? 'on' : 'off');
    } catch {}

    // Link the private session to a business through a fresh, single-use
    // draft. The server re-checks membership when the session starts.
    let practiceDraftId: string | undefined;
    if (selectedBusinessId) {
      try {
        const draft = await createPracticeDraft(authFetch, {
          businessId: selectedBusinessId,
          mode: data.mode,
          question: practiceQuestion.trim() || undefined,
        });
        practiceDraftId = draft.id;
      } catch (error) {
        setBridgeError(
          error instanceof Error
            ? `${error.message} You can also practise without linking a business.`
            : 'We could not link this business. You can practise without linking it.',
        );
        setIsSubmitting(false);
        return;
      }
    } else {
      await new Promise(resolve => setTimeout(resolve, 800));
    }

    navigate('/room', {
      state: {
        pitchConfig: {
          ...data,
          selectedDeck,
          // This client always states its sharing choice. If program lookup is
          // unavailable or the founder has not selected one, keep the session
          // private instead of falling back to a legacy primary organization.
          programOrganizationId: programsAvailable && selectedProgramId ? Number(selectedProgramId) : null,
          shareProgramReplay: Boolean(programsAvailable && selectedProgramId && shareProgramReplay),
          // Re-pitch context: lets the server verify the parent session and
          // give the panel memory of the previous attempt.
          parentSessionId: repitch?.parentSessionId,
          previousSession: repitch?.previousSession,
          // Pay with credits. Kept with the room's config, so a refresh resumes
          // the same paid session (the server keeps its hold either way).
          ...(usingCredits ? { payWith: 'credits' as const } : {}),
          // Business bridge. Only meaningful with a draft: the server ignores
          // the question unless a valid draft links this session to a business.
          ...(practiceDraftId
            ? { practiceDraftId, practiceQuestion: practiceQuestion.trim() }
            : {}),
        },
      },
    });
  };

  const personaLabel = PERSONA_OPTIONS.find((p) => p.value === watch('investorArchetype'))?.label ?? 'Investor panel';
  const attemptsBlocked = attemptState !== null && !attemptState.canStartNewAttempt;
  const fieldLabel = 'mb-1.5 flex items-center justify-between gap-2 text-sm font-medium text-ink-800 dark:text-ink-200';
  const fieldError = 'text-xs font-medium text-clay-600 dark:text-clay-400';

  return (
    <div className="mx-auto max-w-6xl pb-16">
      <FirstTimeTour
        tourKey="setup"
        steps={[
          { title: "Pick your mode", body: "Panel, Coach or Solo. Then set your business details and how tough the investors should be.", target: '[data-tour="setup-mode"]' },
          { title: "Attach a deck (optional)", body: "Select a pitch deck so the panel can reference your slides and ask sharper, more specific questions.", target: '[data-tour="setup-deck"]' },
          { title: "Start when you're ready", body: "Enter the room to begin. You can change any of these settings before every session.", target: '[data-tour="setup-start"]' },
        ]}
      />

      <header className="mb-8 max-w-2xl">
        <p className="eyebrow">New rehearsal</p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.03em] text-ink-950 dark:text-ink-50 sm:text-4xl">Set up your room</h1>
        <p className="mt-2 leading-relaxed text-ink-600 dark:text-ink-400">Choose how you want to practise and tell the investors what you’re building. Everything else is optional.</p>
      </header>

      <div className="mb-6 space-y-3 empty:hidden">
        {repitch && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-ink-700 dark:border-brand-900/50 dark:bg-brand-950/30 dark:text-ink-300">
            <RotateCcw size={15} className="shrink-0 text-brand-700 dark:text-brand-300" aria-hidden="true" />
            <span className="font-semibold text-brand-800 dark:text-brand-200">Re-pitching {repitch.config?.businessName || 'your startup'}</span>
            <span className="text-ink-400" aria-hidden="true">·</span>
            {typeof repitch.previousSession?.overallScore === 'number'
              ? <span>previous score {repitch.previousSession.overallScore}/100 (v1). The panel will remember your last attempt.</span>
              : <span>same setup as your last attempt.</span>}
          </div>
        )}

        {/* Free founders with minutes choose how to pay for this session. */}
        {freeSessions && freeLeft !== null && canUseCredits && (
          <div role="radiogroup" aria-label="Pay for this session with" className="grid gap-3 sm:grid-cols-2">
            {([
              {
                value: 'credits' as const,
                title: 'Use credits',
                detail: `${minutesLabel(creditBalance)} left · Pro Founder features, up to ${Math.min(CREDIT_MAX_MINUTES, creditBalance)} minutes`,
                disabled: false,
              },
              {
                value: 'free' as const,
                title: 'Free session',
                detail: freeLeft > 0
                  ? `${freeLeft} of ${freeSessions.limit} left · ${FREE_SESSION_MINUTES} minutes`
                  : `You've used your ${freeSessions.limit} free sessions`,
                disabled: freeLeft === 0,
              },
            ]).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={payWith === option.value}
                disabled={option.disabled}
                onClick={() => setPayWith(option.value)}
                className={cn(
                  "rounded-xl border px-4 py-3 text-left text-sm transition-colors",
                  payWith === option.value
                    ? "border-brand-500 bg-brand-50/60 text-ink-900 ring-1 ring-brand-500 dark:bg-brand-500/10 dark:text-ink-100"
                    : "border-ink-200 bg-white text-ink-700 hover:border-ink-300 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300",
                  option.disabled && "cursor-not-allowed opacity-60",
                )}
              >
                <span className="flex items-center gap-2 font-semibold">
                  {option.value === 'credits' ? <Clock size={15} className="text-brand-600 dark:text-brand-400" aria-hidden="true" /> : <CheckCircle2 size={15} className="text-ink-400" aria-hidden="true" />}
                  {option.title}
                </span>
                <span className="mt-0.5 block text-xs text-ink-600 dark:text-ink-400">{option.detail}</span>
              </button>
            ))}
          </div>
        )}

        {/* Free plan: 2 sessions in total, 4 minutes each (server count). */}
        {freeSessions && freeLeft !== null && !canUseCredits && (
          <div className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-4 py-3 text-sm",
            freeLeft > 0
              ? "border-ink-200 bg-white text-ink-700 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300"
              : "border-spot-200 bg-spot-50 text-spot-900 dark:border-spot-400/25 dark:bg-spot-400/10 dark:text-spot-200",
          )}>
            <Clock size={15} className="shrink-0" aria-hidden="true" />
            <span className="min-w-48 flex-1">
              {freeLeft > 0
                ? <>Free plan: <strong className="font-semibold">{freeLeft} of {freeSessions.limit} sessions left</strong> · {FREE_SESSION_MINUTES} minutes each</>
                : <>You've used your {freeSessions.limit} free sessions. Subscribe, get a 1-week pass{billing.packs.length > 0 ? ', or buy minutes,' : ','} to keep practising.</>}
            </span>
            <Link to="/pricing" className="font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300">
              {freeLeft > 0 ? 'See plans' : 'Choose a plan'}
            </Link>
          </div>
        )}

        {/* Req 14: a pitch that has used all its attempts is read/replay/report-only.
            The server decides (canStartNewAttempt); this banner is its message. */}
        {attemptsBlocked && (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-clay-200 bg-clay-50 px-4 py-3 text-sm text-clay-800 dark:border-clay-900/50 dark:bg-clay-950/30 dark:text-clay-300">
            <Lock size={15} className="shrink-0" aria-hidden="true" />
            <span>
              This pitch has used all {attemptState!.maxAttempts} attempts. Its
              report, transcript and audio replay stay available. Start a new
              pitch to keep practising.
            </span>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {/* 1 · Mode */}
          <SetupSection step={1} title="How do you want to practise?">
            <div data-tour="setup-mode" role="radiogroup" aria-label="Practice mode" className="grid gap-3 sm:grid-cols-3">
              {MODES.map((mode) => (
                <ModeCard key={mode.id} mode={mode} active={currentMode === mode.id} onClick={() => setValue('mode', mode.id)} />
              ))}
            </div>

            {currentMode !== 'solo' && (
              <div className="mt-5 flex items-center justify-between gap-4 border-t border-ink-100 pt-5 dark:border-ink-800">
                <div>
                  <p id="practice-hints-label" className="text-sm font-semibold text-ink-900 dark:text-ink-100">Practice hints</p>
                  <p className="mt-0.5 max-w-xl text-sm leading-relaxed text-ink-600 dark:text-ink-400">Optional guidance between questions. Hints are recorded when shown and never change your score or provide a model answer.</p>
                </div>
                <Switch.Root
                  checked={tipsEnabled}
                  onCheckedChange={(checked) => setValue('tipsEnabled', checked, { shouldDirty: true })}
                  aria-labelledby="practice-hints-label"
                  className="h-6 w-11 shrink-0 cursor-pointer rounded-full bg-ink-300 transition-colors data-[state=checked]:bg-brand-600 dark:bg-ink-700 dark:data-[state=checked]:bg-brand-500"
                >
                  <Switch.Thumb className="block h-5 w-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-5" />
                </Switch.Root>
              </div>
            )}
          </SetupSection>

          {/* 2 · Business */}
          <SetupSection step={2} title="What are you pitching?" description="The investors use this to shape their questions.">
            <div className="grid gap-4 sm:grid-cols-2">
              {(businesses.length > 0 || selectedBusinessId) && (
                <div className="sm:col-span-2">
                  <label htmlFor="practice-business" className={fieldLabel}>Practise for a business</label>
                  <select
                    id="practice-business"
                    value={selectedBusinessId}
                    onChange={(event) => chooseBusiness(event.target.value)}
                    className="input-field"
                  >
                    <option value="">No business (quick practice)</option>
                    {businesses.map((business) => (
                      <option key={business.id} value={business.id}>{business.name}</option>
                    ))}
                    {selectedBusinessId && !selectedBusiness && (
                      <option value={selectedBusinessId}>Linked business</option>
                    )}
                  </select>
                </div>
              )}

              <div className="sm:col-span-2">
                <label htmlFor="setup-business-name" className={fieldLabel}>
                  Startup name
                  {errors.businessName && <span className={fieldError}>{errors.businessName.message}</span>}
                </label>
                <input id="setup-business-name" {...register('businessName')} type="text" placeholder="e.g. Callbook" aria-invalid={Boolean(errors.businessName)} className="input-field" />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="setup-description" className={fieldLabel}>
                  Elevator pitch
                  {errors.description && <span className={fieldError}>{errors.description.message}</span>}
                </label>
                <textarea id="setup-description" {...register('description')} placeholder="What do you do, for whom, and why now? (at least 10 characters)" rows={3} aria-invalid={Boolean(errors.description)} className="input-field resize-none leading-relaxed" />
              </div>

              <div>
                <label htmlFor="setup-industry" className={fieldLabel}>Industry</label>
                <select id="setup-industry" {...register('industry')} className="input-field">
                  {withCurrent(INDUSTRY_OPTIONS, industryValue).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="setup-stage" className={fieldLabel}>Funding stage</label>
                <select id="setup-stage" {...register('fundingStage')} className="input-field">
                  {withCurrent(STAGE_OPTIONS, fundingStageValue).map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>

              {selectedBusinessId && (
                <div className="sm:col-span-2">
                  <label htmlFor="practice-question" className={fieldLabel}>
                    <span className="flex items-center gap-1.5"><MessageSquareQuote size={15} className="text-ink-500 dark:text-ink-400" aria-hidden="true" /> Question to practise (optional)</span>
                  </label>
                  <textarea
                    id="practice-question"
                    value={practiceQuestion}
                    onChange={(event) => setPracticeQuestion(event.target.value)}
                    maxLength={PRACTICE_QUESTION_MAX}
                    rows={2}
                    placeholder="e.g. How will you reach your next 100 customers?"
                    className="input-field resize-none"
                  />
                  {currentMode === 'solo' && practiceQuestion.trim() && (
                    <p className="mt-1.5 text-xs text-spot-700 dark:text-spot-300">
                      Solo sessions have no live AI, so this question is only asked in Coach or Panel mode.
                    </p>
                  )}
                  <p className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-ink-600 dark:text-ink-400">
                    <ShieldCheck size={14} className="mt-0.5 shrink-0 text-positive-600" aria-hidden="true" />
                    Private personal session. Your report, transcript and recording stay private and never appear on your public profile.
                  </p>
                </div>
              )}

              {bridgeError && (
                <p role="alert" className="text-sm font-medium text-clay-700 dark:text-clay-400 sm:col-span-2">{bridgeError}</p>
              )}
            </div>
          </SetupSection>

          {/* 3 · Investors */}
          <SetupSection step={3} title="Who’s in the room?" description="Different investors listen for different things.">
            <div>
              <label htmlFor="setup-persona" className={fieldLabel}>Investor persona</label>
              <select id="setup-persona" {...register('investorArchetype')} className="input-field">
                {PERSONA_OPTIONS.map((persona) => (
                  <option key={persona.value} value={persona.value}>{persona.label}</option>
                ))}
              </select>
              <p className="mt-2 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
                All panel personas are simulated practice styles and are not affiliated with or endorsed by any investor, fund, accelerator, program or show.
              </p>
            </div>

            <div className="mt-6 grid gap-6 border-t border-ink-100 pt-6 dark:border-ink-800 sm:grid-cols-2 sm:gap-8">
              <div>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <label htmlFor="setup-aggressiveness" className="font-medium text-ink-800 dark:text-ink-200">How hard they push</label>
                  <span className="tabular font-semibold text-ink-950 dark:text-ink-50">{aggressiveness}%</span>
                </div>
                <input id="setup-aggressiveness" type="range" {...register('aggressiveness', { valueAsNumber: true })} className="w-full cursor-pointer accent-brand-600" />
                <div className="mt-1 flex justify-between text-[11px] text-ink-500 dark:text-ink-400"><span>Supportive</span><span>Tough</span></div>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <label htmlFor="setup-risk" className="font-medium text-ink-800 dark:text-ink-200">Risk appetite</label>
                  <span className="tabular font-semibold text-ink-950 dark:text-ink-50">{riskAppetite}%</span>
                </div>
                <input id="setup-risk" type="range" {...register('riskAppetite', { valueAsNumber: true })} className="w-full cursor-pointer accent-brand-600" />
                <div className="mt-1 flex justify-between text-[11px] text-ink-500 dark:text-ink-400"><span>Cautious</span><span>Bold</span></div>
              </div>
            </div>
          </SetupSection>

          {/* Program sharing: only for founders in a program. */}
          {programsLoaded && programs.length > 0 && (
            <SetupSection icon={Building2} title="Share with a program?" description="Optional. Personal practice stays private.">
              <label htmlFor="pitch-program" className="sr-only">Assign this pitch session to a program</label>
              <select id="pitch-program" value={selectedProgramId} onChange={(event) => { setSelectedProgramId(event.target.value); setShareProgramReplay(false); }} className="input-field">
                <option value="">Personal practice (private)</option>
                {programs.map((program) => <option key={program.membershipId} value={program.organizationId}>{program.organizationName}{program.cohort ? ` · ${program.cohort}` : ''}</option>)}
              </select>
              <p className="mt-2 text-xs leading-relaxed text-ink-600 dark:text-ink-400">Choosing an organization shares this session’s scores, title, date, mode, industry and funding stage with its dashboard while you are a member. Your answers, the written AI feedback, transcripts and saved decks stay private. The recording is shared only if you also tick the box below. You can stop sharing later from the session’s report.</p>
              <label className={cn('mt-3 flex items-start gap-2.5 text-sm leading-relaxed text-ink-700 dark:text-ink-300', selectedProgramId ? 'cursor-pointer' : 'opacity-60')}>
                <input type="checkbox" checked={shareProgramReplay} disabled={!selectedProgramId} onChange={(event) => setShareProgramReplay(event.target.checked)} className="mt-1 h-4 w-4 accent-brand-600" />
                <span>Share this recording with {programs.find((program) => String(program.organizationId) === selectedProgramId)?.organizationName || "the selected organization"}. This is optional and applies only to this session.</span>
              </label>
            </SetupSection>
          )}

          {/* Devices */}
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              // Camera is intentionally disabled for now — we're avoiding heavy
              // video storage. Only Microphone and Screen are functional.
              { icon: Camera, label: 'Camera', state: false, disabled: true, set: (_c: boolean) => {} },
              { icon: Mic, label: 'Microphone', state: micEnabled, disabled: false, set: (c: boolean) => setValue('micEnabled', c) },
              ...(canScreenShare ? [{ icon: Monitor, label: 'Share screen', state: screenShareEnabled, disabled: false, set: toggleScreenShare }] : [])
            ].map((hw) => (
              <div key={hw.label} className={cn('flex items-center justify-between gap-3 rounded-xl border border-ink-200 bg-white px-4 py-3 dark:border-ink-800 dark:bg-ink-900', hw.disabled && 'opacity-70')}>
                <span className="flex items-center gap-2.5 text-sm font-medium text-ink-800 dark:text-ink-200">
                  <hw.icon size={17} className={hw.state ? 'text-positive-600 dark:text-positive-400' : 'text-ink-400'} aria-hidden="true" />
                  {hw.label}
                </span>
                {hw.disabled ? (
                  <span className="text-[11px] font-medium text-ink-500 dark:text-ink-400">Coming soon</span>
                ) : (
                  <Switch.Root
                    checked={hw.state}
                    onCheckedChange={(checked) => hw.set(checked)}
                    aria-label={hw.label}
                    className="h-5 w-9 shrink-0 cursor-pointer rounded-full bg-ink-300 transition-colors data-[state=checked]:bg-brand-600 dark:bg-ink-700 dark:data-[state=checked]:bg-brand-500"
                  >
                    <Switch.Thumb className="block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-4.5" />
                  </Switch.Root>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Summary, deck and start: sticky beside the form on wide screens. */}
        <aside className="space-y-4 lg:sticky lg:top-20">
          <div data-tour="setup-deck" className="card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink-950 dark:text-ink-50">Pitch deck</h2>
              <span className="text-xs text-ink-500 dark:text-ink-400">Optional</span>
            </div>
            <p className="mt-1 text-sm text-ink-600 dark:text-ink-400">The panel asks about what’s on your slides.</p>

            <div className="custom-scrollbar mt-4 max-h-56 space-y-2 overflow-y-auto">
              {isLoading ? (
                <><Skeleton className="h-14" /><Skeleton className="h-14" /></>
              ) : availableDecks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-ink-300 px-4 py-5 text-center text-sm text-ink-500 dark:text-ink-400 dark:border-ink-700">No decks yet. Upload a PDF to use it here.</p>
              ) : (
                availableDecks.map((deck) => {
                  const selected = selectedDeck?.id === deck.id;
                  const uploading = deck.status === 'DRAFT';
                  return (
                    <button
                      key={deck.id}
                      type="button"
                      onClick={() => !uploading && setSelectedDeck(deck)}
                      disabled={uploading}
                      aria-pressed={selected}
                      className={cn(
                        'flex w-full min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition-colors',
                        selected
                          ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-500/10'
                          : 'border-ink-200 hover:border-ink-300 hover:bg-ink-50 dark:border-ink-800 dark:hover:bg-ink-800/50',
                        uploading && 'cursor-wait opacity-70',
                      )}
                    >
                      <FileText size={17} className={selected ? 'shrink-0 text-brand-600 dark:text-brand-400' : 'shrink-0 text-ink-400'} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink-900 dark:text-ink-100">{deck.name}</span>
                        <span className="block text-xs text-ink-500 dark:text-ink-400">{uploading ? 'Uploading…' : `${deck.size || 0} MB`}</span>
                      </span>
                      {uploading ? (
                        <Loader2 size={15} className="shrink-0 animate-spin text-brand-600 dark:text-brand-400" aria-hidden="true" />
                      ) : selected ? (
                        <CheckCircle2 size={16} className="shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => deckFileInputRef.current?.click()} className="btn-secondary flex-1 py-2">
                <Upload size={15} aria-hidden="true" /> Upload PDF
              </button>
              {selectedDeck && (
                <button type="button" onClick={() => setSelectedDeck(null)} className="btn-ghost px-3 py-2" aria-label="Clear selected deck">
                  <X size={15} aria-hidden="true" /> Clear
                </button>
              )}
            </div>
            <input
              type="file"
              ref={deckFileInputRef}
              onChange={handleUploadDeck}
              // Only what the backend actually accepts — the deck pipeline
              // (slide-per-page viewer, PDF text extraction, page counts) is
              // built on PDF and plain text. PowerPoint needs conversion
              // first; letting it be picked just ends in a 415.
              accept=".pdf,.txt,.md"
              className="hidden"
            />
          </div>

          <div className="stage overflow-hidden rounded-2xl p-5">
            <h2 className="text-sm font-semibold text-white">Your session</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-400">Mode</dt>
                <dd className="font-medium text-white">{MODES.find((m) => m.id === currentMode)?.name}</dd>
              </div>
              {currentMode !== 'solo' && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-400">Investors</dt>
                  <dd className="truncate text-right font-medium text-white">{personaLabel}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-400">Deck</dt>
                <dd className="truncate text-right font-medium text-white">{selectedDeck?.name || 'None'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt><label htmlFor="setup-duration" className="text-ink-400">Length</label></dt>
                <dd>
                  {/*
                    The paywall still holds: onChange intercepts a locked
                    duration, reverts to the highest the plan allows, and raises
                    the upgrade prompt. Locked options stay VISIBLE (labelled
                    "· Founder" or "· Pro") to advertise them.
                  */}
                  <select
                    id="setup-duration"
                    aria-label="Session duration"
                    value={duration}
                    onChange={(e) => {
                      const mins = Number(e.target.value);
                      if (!allowedDurations.includes(mins)) {
                        showUpgrade('duration');
                        // Revert to the best length this plan can actually run.
                        setValue('duration', allowedDurations[allowedDurations.length - 1], { shouldValidate: true });
                        return;
                      }
                      setValue('duration', mins, { shouldValidate: true });
                    }}
                    className="cursor-pointer rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-sm font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-spot-400 [&>option]:text-ink-900"
                  >
                    {durationOptions.map((mins) => {
                      const locked = !allowedDurations.includes(mins);
                      return (
                        <option key={mins} value={mins}>
                          {mins} min{locked ? (mins <= 20 ? ' · Founder' : ' · Pro') : ''}
                        </option>
                      );
                    })}
                  </select>
                </dd>
              </div>
            </dl>

            <button
              type="submit"
              data-tour="setup-start"
              disabled={isSubmitting || attemptsBlocked}
              className="btn-accent mt-6 w-full py-3.5 text-base"
            >
              {isSubmitting ? (
                <><Loader2 className="animate-spin" size={18} aria-hidden="true" /> Opening the room…</>
              ) : attemptsBlocked ? (
                <>No attempts left</>
              ) : (
                <>Enter the room <ArrowRight size={18} aria-hidden="true" /></>
              )}
            </button>
          </div>
        </aside>
      </form>
    </div>
  );
}
