import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight, Check, ChevronDown, Clock, FileText, History, Keyboard, Lightbulb, Lock,
  Mic, Target, Users, User, GraduationCap, ClipboardList, UserPlus, BarChart3, ShieldCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { SmoothScroll } from '../components/landing/SmoothScroll';
import { SectionReveal } from '../components/landing/SectionReveal';
import { AnswerReviewPreview, ConversationPreview, HeroRehearsalPreview, ReadinessPreview } from '../components/landing/Previews';
import { ArcField } from '../components/brand/Arcs';
import { SiteFooter, SiteHeader } from '../components/marketing/SiteChrome';
import { getPlans } from '../lib/plans';
import { usePublicPrice } from '../hooks/usePublicPrice';
import { getAuthToken } from '../lib/authStorage';
import { getScrollOffset } from '../lib/scroll';

const EASE = [0.22, 1, 0.36, 1] as const;

/** Questions founders meet in real rooms (illustrative, not quotes). */
const PRESSURE_QUESTIONS = [
  'What does it cost you to win one customer?',
  'Why hasn’t anyone built this already?',
  'What happens to the business if you don’t raise this round?',
];

const STEPS = [
  { title: 'Set the room', body: 'Choose Panel, Coach or Solo, pick the investors you expect and attach your deck if you have one.' },
  { title: 'Pitch out loud', body: 'Speak naturally. The investors listen, interrupt with follow-ups and test what you claim.' },
  { title: 'Review and go again', body: 'Get your feedback in minutes, fix the weak answers and re-pitch. The panel remembers your last attempt.' },
];

const ROOM_FEATURES = [
  { icon: FileText, title: 'Questions from your own deck', body: 'Attach your slides and the panel asks about what is on them.' },
  { icon: History, title: 'Remembers your last attempt', body: 'Re-pitch and the panel checks whether your fixes landed.' },
  { icon: Lightbulb, title: 'Optional coaching tips', body: 'See what each question is probing. Tips never change your score.' },
  { icon: Keyboard, title: 'Speak or type', body: 'Answer out loud, or type when you can’t talk.' },
];

const MODES = [
  { icon: Users, name: 'VC Panel', tag: 'Three investors at once', body: 'Marcus, Sarah and Chen question you from different angles and follow up on each other, like a real partner meeting.' },
  { icon: Target, name: 'Practice Coach', tag: 'One-to-one', body: 'Riley, your coach, works through your pitch with you and tells you what to tighten between questions.' },
  { icon: User, name: 'Solo Practice', tag: 'Just you', body: 'Deliver your pitch end to end with no interruptions, then get feedback on how it came across.' },
];

const PERSONAS = [
  'Seed VC', 'Angel Group', 'Growth Fund', 'Private Equity', 'Corporate VC',
  'Family Office', 'ESG & Impact Investor', 'Top Accelerator Partner (simulated)', 'TV Deal Panel (simulated)', 'Demo Presentation',
];

const ORG_FEATURES = [
  { icon: UserPlus, title: 'Invite your founders', body: 'Bring a cohort in by email and manage seats in one place.' },
  { icon: BarChart3, title: 'See practice and progress', body: 'Follow participation and the scores founders choose to share with your program.' },
  { icon: ClipboardList, title: 'Program forms and reports', body: 'Collect what your program needs and review each founder in detail.' },
  { icon: ShieldCheck, title: 'Privacy built in', body: 'Answers, transcripts and decks stay private to the founder unless they choose otherwise.' },
];

const FAQS = [
  { q: 'What is PitchNest?', a: 'A place to practise your investor pitch with AI investors, get feedback, and pitch again.' },
  { q: 'How does the panel help?', a: 'It asks follow-up questions based on your pitch and scores your answers, so you know what to improve.' },
  { q: 'Can I upload my pitch deck?', a: 'Yes. The panel uses your slides to shape its questions.' },
  { q: 'What do I get after a session?', a: 'An on-screen report with your scores, strengths, risks and every question asked. Paid plans include a downloadable action plan.' },
  { q: 'Is there a free plan?', a: 'Yes. Try the panel twice, for up to 4 minutes per session, with the full on-screen report. After that, subscribe, or pay for a single week when you have a pitch coming up.' },
  { q: 'Are my practice sessions private?', a: 'Decks, recordings, transcripts and reports stay private unless you choose to share a report.' },
];

export default function LandingPage() {
  const location = useLocation();
  const [signedIn, setSignedIn] = useState(false);
  const publicPrice = usePublicPrice();
  const plans = useMemo(() => getPlans(publicPrice), [publicPrice]);

  useEffect(() => { setSignedIn(Boolean(getAuthToken())); }, []);

  // Pre-warm the backend so sign-in and sign-up don't hit a cold start.
  useEffect(() => { fetch('/api/health').catch(() => {}); }, []);

  // Links like "/#pricing" from other pages land here: scroll to the section.
  useEffect(() => {
    if (!location.hash) return;
    const target = document.querySelector(location.hash);
    if (!target) return;
    const timer = window.setTimeout(() => {
      if (window.__lenis) window.__lenis.scrollTo(target as HTMLElement, { offset: getScrollOffset(), immediate: true });
      else window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - getScrollOffset() });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

  const startHref = signedIn ? '/setup' : '/signup';

  return (
    <SmoothScroll>
      <div className="min-h-screen overflow-x-clip bg-bg-main font-sans text-ink-900 dark:bg-ink-950 dark:text-ink-100">
        <SiteHeader onLanding />

        <main>
          {/* ── Hero ── */}
          <section className="relative overflow-hidden">
            <div aria-hidden="true" className="gradient-mesh pointer-events-none absolute inset-0" />
            <div className="relative mx-auto grid max-w-6xl items-center gap-16 px-4 pb-24 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:pb-32 lg:pt-20">
              <motion.div
                initial="hidden"
                animate="show"
                variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}
              >
                <motion.p variants={fadeUp} className="eyebrow">
                  <span className="h-1.5 w-1.5 rounded-full bg-spot-400" aria-hidden="true" /> AI investor rehearsal
                </motion.p>
                <motion.h1
                  variants={fadeUp}
                  className="mt-5 text-balance font-display text-[2.6rem] font-semibold leading-[1.02] tracking-[-0.035em] text-ink-950 dark:text-ink-50 sm:text-6xl lg:text-[4.25rem]"
                >
                  The investor rehearsal room for <span className="relative whitespace-nowrap">founders<HeroUnderline /></span>.
                </motion.h1>
                <motion.p variants={fadeUp} className="mt-6 font-display text-xl font-medium tracking-[-0.01em] text-ink-800 dark:text-ink-200 sm:text-2xl">
                  Practice, get AI feedback, be investor ready.
                </motion.p>
                <motion.p variants={fadeUp} className="mt-3 max-w-xl text-base leading-relaxed text-ink-600 dark:text-ink-400 sm:text-lg">
                  Rehearse your pitch, face challenging investor questions and receive actionable feedback before your next big opportunity.
                </motion.p>
                <motion.div variants={fadeUp} className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Link to={startHref} className="btn-primary px-6 py-3 text-base">
                    Start practicing <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                  <a href="#how-it-works" className="btn-secondary px-6 py-3 text-base">See how it works</a>
                </motion.div>
                <motion.ul variants={fadeUp} className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600 dark:text-ink-400">
                  {['2 free sessions', 'No card needed', 'Private by default'].map((item) => (
                    <li key={item} className="flex items-center gap-1.5">
                      <Check size={15} className="text-brand-600 dark:text-brand-400" aria-hidden="true" /> {item}
                    </li>
                  ))}
                </motion.ul>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, delay: 0.15, ease: EASE }}
                className="mx-auto w-full max-w-xl lg:max-w-none"
              >
                <HeroRehearsalPreview />
              </motion.div>
            </div>
          </section>

          {/* ── The problem ── */}
          <section className="border-y border-ink-200/70 bg-white dark:border-ink-800 dark:bg-ink-900/40" aria-labelledby="problem-title">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-28">
              <SectionReveal>
                <p className="eyebrow">The problem</p>
                <h2 id="problem-title" className="section-heading mt-4 max-w-lg text-balance">
                  Your next investor meeting should not be your first real test.
                </h2>
              </SectionReveal>
              <SectionReveal delay={0.08}>
                <p className="text-lg leading-relaxed text-ink-700 dark:text-ink-300">
                  Many founders understand their businesses but struggle to communicate their value, respond to challenging
                  questions and defend their assumptions under pressure.
                </p>
                <ul className="mt-8 divide-y divide-ink-200/80 border-y border-ink-200/80 dark:divide-ink-800 dark:border-ink-800">
                  {PRESSURE_QUESTIONS.map((q) => (
                    <li key={q} className="flex items-center gap-4 py-4">
                      <ArcGlyph />
                      <span className="font-display text-lg font-medium text-ink-900 dark:text-ink-100">{q}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-ink-500 dark:text-ink-400">Questions like these are where pitches are won or lost.</p>
              </SectionReveal>
            </div>
          </section>

          {/* ── How it works ── */}
          <section id="how-it-works" className="scroll-mt-16" aria-labelledby="how-title">
            <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
              <SectionReveal className="max-w-2xl">
                <p className="eyebrow">How it works</p>
                <h2 id="how-title" className="section-heading mt-4">Three steps from uncertain to ready.</h2>
              </SectionReveal>
              {/* The connecting line sits outside the list: an <ol> may only
                  contain <li> elements (screen readers count the items). */}
              <div className="relative mt-14">
                <div aria-hidden="true" className="absolute left-0 right-0 top-5 hidden h-px bg-ink-200 dark:bg-ink-800 md:block" />
                <ol role="list" className="grid gap-10 md:grid-cols-3 md:gap-8">
                  {STEPS.map((step, i) => (
                    <li key={step.title} className="relative">
                      <SectionReveal delay={i * 0.08}>
                        <span className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full border border-ink-200 bg-bg-main font-display text-base font-semibold text-ink-950 dark:border-ink-700 dark:bg-ink-950 dark:text-ink-50">
                          {i + 1}
                        </span>
                        <h3 className="mt-5 text-xl font-semibold text-ink-950 dark:text-ink-50">{step.title}</h3>
                        <p className="mt-2 max-w-sm leading-relaxed text-ink-600 dark:text-ink-400">{step.body}</p>
                      </SectionReveal>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </section>

          {/* ── Practice before it matters (the room) ── */}
          <section id="product" className="stage scroll-mt-16" aria-labelledby="room-title">
            <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-28">
              <SectionReveal>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-spot-300">Practice before it matters</p>
                <h2 id="room-title" className="mt-4 text-balance font-display text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.03em] text-white sm:text-4xl lg:text-[2.75rem]">
                  Realistic investor conversations, in a room where mistakes are free.
                </h2>
                <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-300">
                  Practise answering difficult questions, explaining your business and communicating with confidence, out loud,
                  in real time.
                </p>
                <ul className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2">
                  {ROOM_FEATURES.map((f) => (
                    <li key={f.title} className="flex gap-3">
                      <f.icon size={18} className="mt-0.5 shrink-0 text-spot-300" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-white">{f.title}</p>
                        <p className="mt-1 text-sm leading-relaxed text-ink-400">{f.body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
                <Link to={startHref} className="btn-accent mt-10 px-6 py-3 text-base">
                  <Mic size={18} aria-hidden="true" /> Start practicing
                </Link>
              </SectionReveal>
              <SectionReveal delay={0.1}>
                <ConversationPreview />
              </SectionReveal>
            </div>
          </section>

          {/* ── Prepare for different investors ── */}
          <section aria-labelledby="investors-title">
            <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
              <SectionReveal className="max-w-2xl">
                <p className="eyebrow">Prepare for different investors</p>
                <h2 id="investors-title" className="section-heading mt-4">Rehearse for the room you’re actually walking into.</h2>
                <p className="section-subheading mt-4">
                  An angel, a growth fund and an accelerator partner listen for different things. Choose how you practise and who
                  you face.
                </p>
              </SectionReveal>

              <div className="mt-14 grid border-y border-ink-200/80 dark:border-ink-800 md:grid-cols-3 md:divide-x md:divide-ink-200/80 md:dark:divide-ink-800">
                {MODES.map((mode, i) => (
                  <SectionReveal key={mode.name} delay={i * 0.06} className={cn('py-8 md:px-8', i === 0 && 'md:pl-0', i === 2 && 'md:pr-0', i > 0 && 'border-t border-ink-200/80 dark:border-ink-800 md:border-t-0')}>
                    <mode.icon size={22} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    <h3 className="mt-4 text-xl font-semibold text-ink-950 dark:text-ink-50">{mode.name}</h3>
                    <p className="mt-1 text-sm font-medium text-spot-700 dark:text-spot-300">{mode.tag}</p>
                    <p className="mt-3 leading-relaxed text-ink-600 dark:text-ink-400">{mode.body}</p>
                  </SectionReveal>
                ))}
              </div>

              <SectionReveal className="mt-12">
                <h3 className="font-sans text-sm font-semibold text-ink-900 dark:text-ink-100">Ten investor personas, on every plan</h3>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {PERSONAS.map((p) => (
                    <li key={p} className="rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-sm text-ink-700 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-300">{p}</li>
                  ))}
                </ul>
                <p className="mt-4 max-w-2xl text-xs leading-relaxed text-ink-500 dark:text-ink-400">
                  Personas are simulated practice styles. They are not affiliated with or endorsed by any investor, fund,
                  accelerator, program or show.
                </p>
              </SectionReveal>
            </div>
          </section>

          {/* ── Strengthen your pitch ── */}
          <section className="border-y border-ink-200/70 bg-white dark:border-ink-800 dark:bg-ink-900/40" aria-labelledby="strengthen-title">
            <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-28">
              <SectionReveal className="order-2 lg:order-1">
                <AnswerReviewPreview />
              </SectionReveal>
              <SectionReveal delay={0.08} className="order-1 lg:order-2">
                <p className="eyebrow">Strengthen your pitch</p>
                <h2 id="strengthen-title" className="section-heading mt-4">See exactly where an answer fell short, and how to fix it.</h2>
                <p className="section-subheading mt-4">
                  Go through every question you were asked. For each answer, see what landed, what was missing, and a stronger way
                  to say it, built from what you actually said.
                </p>
                <ul className="mt-8 space-y-3 text-ink-700 dark:text-ink-300">
                  {['Question-by-question review', 'A ranked list of what to work on next', 'Re-pitch and measure the change'].map((item) => (
                    <li key={item} className="flex items-center gap-3"><Check size={17} className="shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />{item}</li>
                  ))}
                </ul>
              </SectionReveal>
            </div>
          </section>

          {/* ── Understand your investor readiness ── */}
          <section aria-labelledby="readiness-title">
            <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
              <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-16">
                <SectionReveal>
                  <p className="eyebrow">Understand your investor readiness</p>
                  <h2 id="readiness-title" className="section-heading mt-4">Two honest reads: how you pitched, and how ready the business looks.</h2>
                  <dl className="mt-8 space-y-6">
                    <div>
                      <dt className="font-semibold text-ink-950 dark:text-ink-50">Pitch Performance</dt>
                      <dd className="mt-1 leading-relaxed text-ink-600 dark:text-ink-400">How clearly you communicated, presented and responded during the session.</dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-ink-950 dark:text-ink-50">Investment Readiness</dt>
                      <dd className="mt-1 leading-relaxed text-ink-600 dark:text-ink-400">What the session reveals about the strength and preparedness of the business, from an investor’s point of view.</dd>
                    </div>
                  </dl>
                  <p className="mt-8 border-l-2 border-spot-400 pl-4 text-sm leading-relaxed text-ink-600 dark:text-ink-400">
                    Both are AI-assisted practice assessments to help you prepare. Neither is an investment decision or a
                    guarantee of funding.
                  </p>
                </SectionReveal>
                <SectionReveal delay={0.08}>
                  <ReadinessPreview />
                </SectionReveal>
              </div>
            </div>
          </section>

          {/* ── For organizations ── */}
          <section id="organizations" className="scroll-mt-16 border-y border-ink-200/70 bg-ink-50 dark:border-ink-800 dark:bg-ink-900/60" aria-labelledby="org-title">
            <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:py-28">
              <SectionReveal>
                <p className="eyebrow"><GraduationCap size={14} aria-hidden="true" /> Built for founder development</p>
                <h2 id="org-title" className="section-heading mt-4">For accelerators, incubators and entrepreneurship programs.</h2>
                <p className="section-subheading mt-4">
                  Give every founder in your cohort a private place to rehearse, and see how their preparation is going before
                  demo day.
                </p>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <a href="mailto:pitchnestapp@gmail.com?subject=PitchNest%20for%20our%20program" className="btn-primary">Talk to us about your program</a>
                  <Link to="/organization-login" className="btn-secondary">Organization sign in</Link>
                </div>
              </SectionReveal>
              <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
                {ORG_FEATURES.map((f, i) => (
                  <SectionReveal key={f.title} delay={i * 0.05}>
                    <f.icon size={20} className="text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    <h3 className="mt-3 text-lg font-semibold text-ink-950 dark:text-ink-50">{f.title}</h3>
                    <p className="mt-1.5 leading-relaxed text-ink-600 dark:text-ink-400">{f.body}</p>
                  </SectionReveal>
                ))}
              </div>
            </div>
          </section>

          {/* ── Pricing (summary; the full comparison lives on /pricing) ── */}
          <section id="pricing" className="scroll-mt-16" aria-labelledby="pricing-title">
            <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
              <SectionReveal className="mx-auto max-w-2xl text-center">
                <p className="eyebrow justify-center">Pricing</p>
                <h2 id="pricing-title" className="section-heading mt-4">Start free. Upgrade when you’re raising.</h2>
                <p className="section-subheading mx-auto mt-4">
                  Two free sessions with the full on-screen report, or pay for a single week before a big pitch.
                </p>
              </SectionReveal>

              <div className="mt-12 grid items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {plans.map((plan, i) => (
                  <SectionReveal key={plan.name} delay={i * 0.05} className="h-full">
                    <div
                      className={cn(
                        'flex h-full flex-col rounded-2xl border p-6',
                        plan.featured
                          ? 'stage border-ink-900 shadow-xl'
                          : 'border-ink-200/80 bg-white dark:border-ink-800 dark:bg-ink-900',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn('font-semibold', plan.featured ? 'text-white' : 'text-ink-950 dark:text-ink-50')}>{plan.name}</p>
                        {plan.featured && <span className="rounded-full bg-spot-400 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-950">Popular</span>}
                      </div>
                      <p className={cn('tabular mt-3 font-display text-3xl font-semibold tracking-tight', plan.featured ? 'text-white' : 'text-ink-950 dark:text-ink-50')}>
                        {plan.price || (plan.id === 'enterprise' ? 'Custom' : '—')}
                        {plan.price && plan.priceApprox && (
                          <span className={cn('ml-1.5 font-sans text-sm font-medium', plan.featured ? 'text-ink-400' : 'text-ink-500 dark:text-ink-400')}>{plan.priceApprox}</span>
                        )}
                      </p>
                      {plan.weekPrice && <p className={cn('mt-1 text-sm font-medium', plan.featured ? 'text-spot-200' : 'text-ink-700 dark:text-ink-300')}>{plan.weekPrice}</p>}
                      <p className={cn('mt-2 text-sm', plan.featured ? 'text-ink-300' : 'text-ink-600 dark:text-ink-400')}>{plan.tagline}</p>
                      <ul className={cn('mt-6 space-y-2.5 text-sm', plan.featured ? 'text-ink-200' : 'text-ink-700 dark:text-ink-300')}>
                        {plan.features.slice(0, 4).map((line) => (
                          <li key={line} className="flex items-start gap-2">
                            <Check size={16} className={cn('mt-0.5 shrink-0', plan.featured ? 'text-spot-300' : 'text-brand-600 dark:text-brand-400')} aria-hidden="true" />
                            {line}
                          </li>
                        ))}
                      </ul>
                      {/* Announced, not included yet (lib/plans): a clock, not a tick. */}
                      {plan.comingSoon && plan.comingSoon.length > 0 && (
                        <div className={cn('mt-4 border-t border-dashed pt-4', plan.featured ? 'border-white/15' : 'border-ink-200 dark:border-ink-700')}>
                          <ul className={cn('space-y-2 text-sm', plan.featured ? 'text-ink-300' : 'text-ink-600 dark:text-ink-400')}>
                            {plan.comingSoon.map((line) => (
                              <li key={line} className="flex items-start gap-2">
                                <Clock size={15} className="mt-0.5 shrink-0 opacity-70" aria-hidden="true" />
                                <span>{line} <span className="whitespace-nowrap text-xs opacity-80">(coming soon)</span></span>
                              </li>
                            ))}
                          </ul>
                          {plan.note && (
                            <p className={cn('mt-2.5 text-[11px] leading-relaxed', plan.featured ? 'text-ink-400' : 'text-ink-500 dark:text-ink-400')}>
                              <span className="font-semibold">{plan.note.label}:</span> {plan.note.text}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="mt-auto pt-7">
                        {!plan.available ? (
                          <span className="block w-full cursor-default rounded-xl border border-ink-200 py-2.5 text-center text-sm font-semibold text-ink-500 dark:text-ink-400 dark:border-ink-700">
                            {plan.cta.label}
                          </span>
                        ) : (
                          <Link to={plan.cta.href} className={cn('w-full', plan.featured ? 'btn-accent' : 'btn-secondary')}>
                            {plan.cta.label}
                          </Link>
                        )}
                      </div>
                    </div>
                  </SectionReveal>
                ))}
              </div>

              <div className="mt-8 text-center">
                <Link to="/pricing" className="btn-ghost">Compare plans in full <ArrowRight size={16} aria-hidden="true" /></Link>
              </div>
            </div>
          </section>

          {/* ── FAQ ── */}
          <section id="faq" className="scroll-mt-16 border-t border-ink-200/70 dark:border-ink-800" aria-labelledby="faq-title">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-12 lg:py-28">
              <div className="lg:col-span-4">
                <p className="eyebrow">FAQ</p>
                <h2 id="faq-title" className="section-heading mt-4">Questions, answered.</h2>
                <p className="mt-4 leading-relaxed text-ink-600 dark:text-ink-400">
                  Can’t find what you need? <Link to="/support" className="font-semibold text-brand-700 underline-offset-4 hover:underline dark:text-brand-300">Contact support</Link>.
                </p>
              </div>
              <div className="divide-y divide-ink-200/80 border-y border-ink-200/80 dark:divide-ink-800 dark:border-ink-800 lg:col-span-8">
                {FAQS.map((faq) => <FAQItem key={faq.q} question={faq.q} answer={faq.a} />)}
              </div>
            </div>
          </section>

          {/* ── Final call to action ── */}
          <section className="stage relative overflow-hidden" aria-labelledby="cta-title">
            <ArcField rings={8} tone="light" className="absolute -bottom-2 left-1/2 w-[900px] max-w-none -translate-x-1/2 opacity-30" />
            <div className="relative mx-auto max-w-3xl px-4 py-24 text-center sm:px-6 lg:py-32">
              <h2 id="cta-title" className="text-balance font-display text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
                Your next opportunity deserves your best pitch.
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-ink-300">
                Face the panel until the hard questions feel easy. Two free sessions to start, no card needed.
              </p>
              <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Link to={startHref} className="btn-accent px-7 py-3.5 text-base">
                  Start practicing <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <span className="flex items-center gap-1.5 text-sm text-ink-400"><Lock size={14} aria-hidden="true" /> Private by default</span>
              </div>
            </div>
          </section>
        </main>

        <SiteFooter />
      </div>
    </SmoothScroll>
  );
}

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } },
};

/** A hand-drawn-feeling arc under the key word, in the spotlight colour. */
function HeroUnderline() {
  return (
    <svg aria-hidden="true" viewBox="0 0 300 24" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-[0.32em] w-full overflow-visible">
      <path d="M4 18 C 80 4, 220 4, 296 16" fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-spot-400 animate-arc-draw" style={{ ['--arc-length' as string]: 320 }} />
    </svg>
  );
}

/** Small three-arc mark used as a list bullet. */
function ArcGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 14" className="h-3.5 w-6 shrink-0" fill="none">
      <path d="M2 13a10 10 0 0 1 20 0" className="stroke-ink-300 dark:stroke-ink-600" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M6 13a6 6 0 0 1 12 0" className="stroke-ink-400 dark:stroke-ink-500" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10 13a2 2 0 0 1 4 0" className="stroke-spot-500" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function FAQItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  const id = `faq-${question.replace(/[^a-z]/gi, '').slice(0, 24)}`;
  return (
    <div>
      <h3 className="font-sans">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={id}
          className="flex w-full items-center justify-between gap-4 py-5 text-left text-base font-semibold text-ink-950 dark:text-ink-50"
        >
          {question}
          <ChevronDown size={18} className={cn('shrink-0 text-ink-500 dark:text-ink-400 transition-transform duration-200', open && 'rotate-180')} aria-hidden="true" />
        </button>
      </h3>
      <div id={id} hidden={!open} className="pb-5 pr-8 leading-relaxed text-ink-600 dark:text-ink-400">{answer}</div>
    </div>
  );
}
