import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useLearner } from '../context/LearnerContext';
import { Button } from '../components/ui';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import {
  ArrowRight,
  ArrowLeft,
  Target,
  CheckCircle2,
  Radar,
  Sparkles,
  Check,
  Plus,
} from 'lucide-react';
import { isActiveJob, splitList } from '../context/workspaceSelectors';
import { IMAGERY } from '../utils/media';

export function OnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const {
    profile, goal, identity, path, job, jobStarting, jobPollError,
    retryJobStatus, startOnboarding, signOut, authenticatedApi,
  } = useLearner();
  const [currentStep, setCurrentStep] = useState(1);
  const [watchedJob, setWatchedJob] = useState(isActiveJob(job) ? job.id : null);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const isGenerating = jobStarting || isActiveJob(job);
  const requestedRole = searchParams.get('role')?.trim();

  const [formData, setFormData] = useState(() => ({
    name: profile?.name ?? identity?.name ?? '',
    email: profile?.email ?? identity?.email ?? '',
    currentRole: profile?.currentRole ?? '',
    targetRole: requestedRole || goal?.targetRole || profile?.targetRole || '',
    customGoal: requestedRole ? '' : goal?.title ?? '',
    timeframeWeeks: goal?.timeframeWeeks ?? 12,
    educationLevel: profile?.educationLevel ?? '',
    experienceLevel: profile?.experienceLevel ?? '',
    knownSkills: profile?.knownSkills?.join(', ') ?? '',
    interests: profile?.interests ?? [],
    customInterests: '',
    learningFormats: profile?.learningPreferences?.format ?? [],
    pace: profile?.learningPreferences?.pace || 'Steady',
    weeklyHours: profile?.learningPreferences?.weeklyHours ?? 14,
  }));

  useEffect(() => {
    if (watchedJob !== null && job?.id === watchedJob && job.status === 'succeeded' && path) {
      navigate('/dashboard/learning-path', { replace: true });
    }
  }, [watchedJob, job, path, navigate]);

  const change = (key, value) => setFormData((previous) => ({ ...previous, [key]: value }));
  const role = formData.targetRole.trim();
  const [availability, setAvailability] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!role) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { available, maxWeeks } = await authenticatedApi('/planning-availability?role=' + encodeURIComponent(role), { signal: controller.signal });
        if (!controller.signal.aborted) setAvailability({ role, available, maxWeeks });
      } catch {
        if (!controller.signal.aborted) setAvailability({ role, error: true });
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [role, authenticatedApi, attempt]);
  const checked = availability?.role === role ? availability : null;
  const goalTitle = formData.customGoal.trim() || (role ? 'Learn the skills for ' + role : '');
  const interests = splitList([...formData.interests, formData.customInterests].join(', '));
  const knownSkills = splitList(formData.knownSkills);
  const validGoal = checked?.available && Boolean(role) && role.length <= 120 && Number.isInteger(formData.timeframeWeeks)
    && formData.timeframeWeeks >= 1 && formData.timeframeWeeks <= (checked?.maxWeeks || 104);
  const validBackground = Boolean(formData.name.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())
    && formData.experienceLevel);
  const canContinue = currentStep === 1 ? validGoal : currentStep === 3 ? validBackground : true;

  const totalSteps = 5;

  const stepMeta = [
    { n: 1, label: 'Goal', hint: 'What you want' },
    { n: 2, label: 'Interests', hint: 'What excites you' },
    { n: 3, label: 'Background', hint: 'Where you start' },
    { n: 4, label: 'Cadence', hint: 'How you learn' },
    { n: 5, label: 'Review', hint: 'Confirm & build' },
  ];

  const handleInterestToggle = (interest) => {
    setFormData((prev) => {
      const exists = prev.interests.includes(interest);
      return {
        ...prev,
        interests: exists ? prev.interests.filter((i) => i !== interest) : [...prev.interests, interest],
      };
    });
  };

  const handleFormatToggle = (format) => {
    setFormData((prev) => {
      const exists = prev.learningFormats.includes(format);
      return {
        ...prev,
        learningFormats: exists ? prev.learningFormats.filter((f) => f !== format) : [...prev.learningFormats, format],
      };
    });
  };

  const handleFinishOnboarding = async () => {
    if (!validGoal || !validBackground || isGenerating) return;
    setError('');
    try {
      const next = await startOnboarding({
        name: formData.name.trim(),
        email: formData.email.trim(),
        currentRole: formData.currentRole.trim(),
        targetRole: role,
        educationLevel: formData.educationLevel.trim(),
        experienceLevel: formData.experienceLevel,
        knownSkills,
        interests,
        ...(profile?.avatar ? { avatar: profile.avatar } : {}),
        ...(profile?.bio ? { bio: profile.bio } : {}),
        learningPreferences: {
          format: formData.learningFormats,
          pace: formData.pace,
          weeklyHours: formData.weeklyHours,
        },
      }, { title: goalTitle, targetRole: role, timeframeWeeks: formData.timeframeWeeks });
      if (next) setWatchedJob(next.id);
    } catch (failure) {
      setError(failure.message);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setError('');
    try {
      await signOut();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSigningOut(false);
    }
  };

  const jobError = watchedJob && job?.id === watchedJob && job.status === 'failed'
    ? job.error || 'Roadmap generation failed.'
    : job?.status === 'succeeded' && !path ? 'The job finished without a roadmap.' : '';

  const inputCls =
    'w-full bg-stone-50 dark:bg-white/[0.03] border border-stone-200 dark:border-white/10 rounded-lg px-4 py-2.5 text-sm text-stone-900 dark:text-white placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/40 transition';

  return (
    <div className="min-h-screen grid lg:grid-cols-[380px_1fr] text-stone-900 dark:text-stone-100">
      {/* ---------------------------------------------------- Left identity rail */}
      <aside className="relative hidden lg:flex flex-col justify-between p-10 border-r border-stone-200 dark:border-white/[0.08] overflow-hidden">
        <div className="absolute inset-0 bg-grid opacity-60 dark:opacity-100 pointer-events-none [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-stone-900 dark:bg-white flex items-center justify-center">
              <Radar className="w-[18px] h-[18px] text-amber-400 dark:text-amber-500" strokeWidth={2.25} />
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-[15px] font-bold tracking-tight">HADES</span>
              <span className="mono-label text-[9px] text-stone-400 dark:text-stone-500 mt-0.5">Mission Control</span>
            </span>
          </Link>

          <h2 className="font-display text-2xl font-bold tracking-tight mt-10 leading-snug">
            Let&apos;s chart your path.
          </h2>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-2 leading-relaxed max-w-xs">
            Five quick steps. Then the engine builds a prerequisite graph tuned to exactly where you are.
          </p>

          {/* Vertical stepper */}
          <ol className="mt-10 space-y-1">
            {stepMeta.map((s) => {
              const done = s.n < currentStep;
              const active = s.n === currentStep;
              return (
                <li
                  key={s.n}
                  className={`flex items-center gap-3.5 rounded-lg px-3 py-2.5 transition-colors ${
                    active ? 'bg-amber-500/[0.08] border border-amber-500/25' : 'border border-transparent'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center mono-label text-[11px] shrink-0 border ${
                      done
                        ? 'bg-amber-500 border-amber-500 text-stone-950'
                        : active
                        ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                        : 'border-stone-200 dark:border-white/10 text-stone-400 dark:text-stone-500'
                    }`}
                  >
                    {done ? <CheckCircle2 className="w-4 h-4" /> : `0${s.n}`}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold ${active ? 'text-stone-900 dark:text-white' : 'text-stone-500 dark:text-stone-400'}`}>
                      {s.label}
                    </div>
                    <div className="mono-label text-[9px] text-stone-400 dark:text-stone-500 mt-0.5">{s.hint}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="relative rounded-xl overflow-hidden border border-stone-200 dark:border-white/[0.08] h-32">
          <img src={IMAGERY.onboarding} alt="Two students pairing on a project" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 to-transparent" />
          <p className="absolute bottom-3 left-3 right-3 text-[11px] text-white/90 leading-snug">
            &ldquo;Your goal becomes a project. The project reveals the path.&rdquo;
          </p>
        </div>
      </aside>

      {/* ---------------------------------------------------- Right content */}
      <div className="relative flex flex-col min-h-screen">
        {/* Mobile header */}
        <header className="flex items-center justify-between p-5 border-b border-stone-200 dark:border-white/[0.08] lg:justify-end">
          <Link to="/" className="lg:hidden inline-flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-stone-900 dark:bg-white flex items-center justify-center">
              <Radar className="w-4 h-4 text-amber-400 dark:text-amber-500" strokeWidth={2.25} />
            </span>
            <span className="font-display text-sm font-bold tracking-tight">HADES</span>
          </Link>
          <div className="flex items-center gap-4">
            {!isGenerating && (
              <span className="mono-label text-stone-400 dark:text-stone-500 lg:hidden">Step {currentStep}/{totalSteps}</span>
            )}
            {path && <Link to="/dashboard/learning-path" className="text-sm hover:underline">Back to path</Link>}
            <Button type="button" size="sm" variant="ghost" isLoading={signingOut} onClick={handleSignOut}>Sign out</Button>
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-5 sm:p-10">
          <div className="w-full max-w-2xl">
            {isGenerating ? (
              /* ---------------------------------------- Generation state */
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white/90 dark:bg-[#101013]/80 backdrop-blur-md p-8 sm:p-10 text-center"
              >
                <div className="w-14 h-14 rounded-2xl bg-amber-500 flex items-center justify-center mx-auto mb-6">
                  <Radar className="w-7 h-7 text-stone-950 animate-spin" style={{ animationDuration: '4s' }} />
                </div>
                <span className="mono-label text-amber-600 dark:text-amber-400">Synthesizing</span>
                <h2 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-white mt-2">
                  Building your adaptive roadmap
                </h2>
                <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto mt-2">
                  Generating the prerequisite graph for{' '}
                  <strong className="text-stone-900 dark:text-white font-semibold">{formData.targetRole}</strong>.
                </p>

                <p role="status" className="mt-6 text-sm text-amber-700 dark:text-amber-300">
                  {jobStarting ? 'Submitting your goal…' : job.status === 'queued' ? 'Waiting for a worker…' : 'Roadmap generation is running.'}
                </p>
                {jobPollError && (
                  <div className="mt-4 space-y-3">
                    <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{jobPollError}</p>
                    <Button variant="secondary" onClick={retryJobStatus}>Check job status again</Button>
                  </div>
                )}
                {error && <p role="alert" className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
              </motion.div>
            ) : (
              /* ---------------------------------------- Wizard card */
              <div className="rounded-2xl border border-stone-200 dark:border-white/[0.08] bg-white/90 dark:bg-[#101013]/80 backdrop-blur-md p-6 sm:p-9">
                {/* Mobile progress bar */}
                <div className="lg:hidden mb-6 h-1 rounded-full bg-stone-200 dark:bg-white/[0.08] overflow-hidden">
                  <div className="h-full bg-amber-500 transition-all duration-300" style={{ width: `${(currentStep / totalSteps) * 100}%` }} />
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentStep}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                  >
                    {/* STEP 1: Goal */}
                    {currentStep === 1 && (
                      <div className="space-y-6">
                        <div>
                          <span className="mono-label text-amber-600 dark:text-amber-400">Step 1 · The goal</span>
                          <h2 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-white mt-2">
                            What role are you targeting?
                          </h2>
                          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1.5">
                            Pick a high-demand track or write your own.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {[
                            'Full Stack Developer',
                            'Frontend Developer',
                          ].map((role) => {
                            const selected = formData.targetRole === role;
                            return (
                              <button
                                key={role}
                                type="button"
                                onClick={() => change('targetRole', role)}
                                className={`p-4 rounded-xl text-left border transition-all ${
                                  selected
                                    ? 'bg-amber-500/[0.06] border-amber-500/50 ring-1 ring-amber-500/30'
                                    : 'bg-stone-50 dark:bg-white/[0.02] border-stone-200 dark:border-white/[0.08] hover:border-amber-500/30'
                                }`}
                              >
                                <Target className={`w-5 h-5 mb-2 ${selected ? 'text-amber-500' : 'text-stone-400 dark:text-stone-500'}`} />
                                <div className="text-sm font-semibold text-stone-900 dark:text-white">{role}</div>
                              </button>
                            );
                          })}
                        </div>

                        {role && !checked?.available && <div role="status" className="text-sm text-amber-700 dark:text-amber-300">
                          {checked?.error ? <>Couldn’t check roadmap availability. <button type="button" className="underline" onClick={() => { setAvailability(null); setAttempt(n => n + 1); }}>Try again</button></>
                            : checked ? 'Custom planning is disabled on this server. Select a built-in track above to continue.'
                            : 'Checking roadmap availability…'}
                        </div>}
                        <div className="grid gap-4 sm:grid-cols-2">
                          <label className="block text-xs font-medium space-y-1.5">
                            <span>Target role</span>
                            <input value={formData.targetRole} maxLength={120} onChange={(e) => change('targetRole', e.target.value)} className={inputCls} />
                          </label>
                          <label className="block text-xs font-medium space-y-1.5">
                            <span>Timeframe in weeks</span>
                            <input type="number" min="1" max={checked?.maxWeeks || 104} value={formData.timeframeWeeks || ''} onChange={(e) => change('timeframeWeeks', Number(e.target.value))} className={inputCls} />
                            <p className="text-xs text-stone-500 mt-1">Supported schedule: 1–{checked?.maxWeeks || 104} weeks.</p>
                          </label>
                          <label className="block text-xs font-medium space-y-1.5 sm:col-span-2">
                            <span>Goal title (optional)</span>
                            <input value={formData.customGoal} maxLength={150} onChange={(e) => change('customGoal', e.target.value)} className={inputCls} placeholder={goalTitle} />
                          </label>
                        </div>
                      </div>
                    )}

                    {/* STEP 2: Interests */}
                    {currentStep === 2 && (
                      <div className="space-y-6">
                        <div>
                          <span className="mono-label text-amber-600 dark:text-amber-400">Step 2 · Interests</span>
                          <h2 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-white mt-2">
                            Which technologies excite you?
                          </h2>
                          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1.5">
                            We&apos;ll prioritize these in your recommendations.
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2.5">
                          {[
                            'Generative AI',
                            'Agentic Workflows',
                            'Vector Databases',
                            'pgvector',
                            'FastAPI',
                            'Deep Learning',
                            'PyTorch',
                            'LLMOps & Guardrails',
                            'Distributed Systems',
                            'Graph Neural Networks',
                          ].map((interest) => {
                            const selected = formData.interests.includes(interest);
                            return (
                              <button
                                key={interest}
                                type="button"
                                onClick={() => handleInterestToggle(interest)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition ${
                                  selected
                                    ? 'bg-amber-500 text-stone-950 border-amber-500'
                                    : 'bg-stone-50 dark:bg-white/[0.02] border-stone-200 dark:border-white/10 text-stone-600 dark:text-stone-300 hover:border-amber-500/40'
                                }`}
                              >
                                {selected ? (
                                  <Check className="w-3.5 h-3.5" strokeWidth={3} />
                                ) : (
                                  <Plus className="w-3.5 h-3.5 text-stone-400" />
                                )}
                                {interest}
                              </button>
                            );
                          })}
                        </div>
                        <label className="block text-xs font-medium space-y-1.5">
                          <span>Other interests (comma-separated)</span>
                          <input value={formData.customInterests} onChange={(e) => change('customInterests', e.target.value)} className={inputCls} />
                        </label>
                      </div>
                    )}

                    {/* STEP 3: Background */}
                    {currentStep === 3 && (
                      <div className="space-y-6">
                        <div>
                          <span className="mono-label text-amber-600 dark:text-amber-400">Step 3 · Background</span>
                          <h2 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-white mt-2">
                            Your current experience
                          </h2>
                          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1.5">
                            This sets where your prerequisite graph begins.
                          </p>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          {[
                            ['name', 'Name'], ['email', 'Email'], ['currentRole', 'Current role (optional)'],
                            ['educationLevel', 'Education level (optional)'],
                          ].map(([key, label]) => (
                            <label key={key} className="block text-xs font-medium space-y-1.5">
                              <span>{label}</span>
                              <input type={key === 'email' ? 'email' : 'text'} maxLength={key === 'email' ? 255 : 120}
                                readOnly={key === 'email' && Boolean(profile?.email || identity?.email)}
                                value={formData[key]} onChange={(e) => change(key, e.target.value)} className={inputCls} />
                            </label>
                          ))}
                        </div>
                        <label className="block text-xs font-medium space-y-1.5">
                          <span>Skills you already know (comma-separated)</span>
                          <textarea rows="2" value={formData.knownSkills} onChange={(e) => change('knownSkills', e.target.value)} className={inputCls} placeholder="HTML, JavaScript, SQL" />
                        </label>
                        <div className="space-y-3">
                          {[
                            { id: 'Beginner', title: 'Beginner', desc: 'Learning the fundamentals of this field.' },
                            { id: 'Intermediate', title: 'Intermediate', desc: 'Comfortable with the basics and have finished a few projects.' },
                            { id: 'Advanced', title: 'Advanced', desc: 'Have practical experience and want to deepen specific skills.' },
                          ].map((lvl) => {
                            const selected = formData.experienceLevel === lvl.id;
                            return (
                              <button
                                key={lvl.id}
                                type="button"
                                onClick={() => setFormData({ ...formData, experienceLevel: lvl.id })}
                                className={`w-full p-4 rounded-xl text-left border flex items-start gap-3 transition-all ${
                                  selected
                                    ? 'bg-amber-500/[0.06] border-amber-500/50 ring-1 ring-amber-500/30'
                                    : 'bg-stone-50 dark:bg-white/[0.02] border-stone-200 dark:border-white/[0.08] hover:border-amber-500/30'
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded-full border-2 mt-0.5 shrink-0 ${
                                    selected ? 'border-amber-500 bg-amber-500' : 'border-stone-300 dark:border-white/20'
                                  }`}
                                />
                                <div>
                                  <div className="text-sm font-semibold text-stone-900 dark:text-white">{lvl.title}</div>
                                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{lvl.desc}</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* STEP 4: Cadence */}
                    {currentStep === 4 && (
                      <div className="space-y-6">
                        <div>
                          <span className="mono-label text-amber-600 dark:text-amber-400">Step 4 · Cadence</span>
                          <h2 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-white mt-2">
                            How do you prefer to learn?
                          </h2>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {['Hands-on Projects', 'Interactive Labs', 'Curated Videos', 'Technical Articles & Whitepapers'].map((fmt) => {
                            const selected = formData.learningFormats.includes(fmt);
                            return (
                              <button
                                key={fmt}
                                type="button"
                                onClick={() => handleFormatToggle(fmt)}
                                className={`p-4 rounded-xl text-left border transition-all ${
                                  selected
                                    ? 'bg-amber-500/[0.06] border-amber-500/50'
                                    : 'bg-stone-50 dark:bg-white/[0.02] border-stone-200 dark:border-white/[0.08] hover:border-amber-500/30'
                                }`}
                              >
                                <div className="text-sm font-semibold text-stone-900 dark:text-white">{fmt}</div>
                                <span className="mono-label text-[9px] text-stone-400 dark:text-stone-500 mt-1 block">
                                  {selected ? 'Included in path' : 'Click to include'}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <label className="block text-xs font-medium space-y-1.5">
                          <span>Learning pace</span>
                          <select value={formData.pace} onChange={(e) => change('pace', e.target.value)} className={inputCls}>
                            {[...new Set(['Steady', 'Accelerated', 'Deep-Dive Specialist', formData.pace])].map((pace) => (
                              <option key={pace} value={pace}>{pace}</option>
                            ))}
                          </select>
                        </label>
                        <div className="p-4 rounded-xl bg-stone-50 dark:bg-white/[0.02] border border-stone-200 dark:border-white/[0.08]">
                          <div className="flex justify-between items-center mb-3">
                            <label className="text-xs font-medium text-stone-600 dark:text-stone-300">Weekly commitment</label>
                            <span className="mono-label text-amber-600 dark:text-amber-400">{formData.weeklyHours} hrs/week</span>
                          </div>
                          <input
                            type="range"
                            aria-label="Weekly commitment"
                            min="1"
                            max="80"
                            step="1"
                            value={formData.weeklyHours}
                            onChange={(e) => setFormData({ ...formData, weeklyHours: Number(e.target.value) })}
                            className="w-full h-1.5 bg-stone-200 dark:bg-white/[0.08] rounded-lg appearance-none cursor-pointer accent-amber-500"
                          />
                          <div className="flex justify-between mono-label text-[9px] text-stone-400 dark:text-stone-500 mt-2">
                            <span>1 hour</span>
                            <span>80 hours</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* STEP 5: Review */}
                    {currentStep === 5 && (
                      <div className="space-y-6">
                        <div>
                          <span className="mono-label text-amber-600 dark:text-amber-400">Step 5 · Review</span>
                          <h2 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-white mt-2">
                            Ready to build your roadmap?
                          </h2>
                          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1.5">
                            Confirm your selections — the engine generates your adaptive graph.
                          </p>
                        </div>

                        <div className="rounded-xl bg-stone-50 dark:bg-white/[0.02] border border-stone-200 dark:border-white/[0.08] divide-y divide-stone-200 dark:divide-white/[0.06]">
                          {[
                            ['Target role', role],
                            ['Goal', goalTitle],
                            ['Timeframe', formData.timeframeWeeks + ' weeks'],
                            ['Known skills', knownSkills.join(', ') || 'None entered'],
                            ['Experience', formData.experienceLevel],
                            ['Study load', `${formData.weeklyHours} hrs/week · ${formData.pace}`],
                          ].map(([k, v]) => (
                            <div key={k} className="flex justify-between items-center gap-4 px-4 py-3">
                              <span className="mono-label text-stone-400 dark:text-stone-500">{k}</span>
                              <strong className="text-sm text-stone-900 dark:text-white text-right">{v}</strong>
                            </div>
                          ))}
                          <div className="px-4 py-3">
                            <span className="mono-label text-stone-400 dark:text-stone-500 block mb-2">Core topics</span>
                            <div className="flex flex-wrap gap-1.5">
                              {interests.length === 0 && <span className="text-xs text-stone-500">None selected</span>}
                              {interests.map((i) => (
                                <span
                                  key={i}
                                  className="mono-label text-[10px] px-2 py-1 rounded border border-amber-500/30 text-amber-700 dark:text-amber-300 bg-amber-500/[0.06]"
                                >
                                  {i}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>

                {(error || jobError) && (
                  <p role="alert" className="mt-5 text-sm text-rose-600 dark:text-rose-400">
                    {error || jobError} {jobError && !error && 'Review your selections and try again.'}
                  </p>
                )}

                {/* Nav footer */}
                <div className="flex items-center justify-between pt-6 border-t border-stone-200 dark:border-white/[0.08] mt-8">
                  {currentStep > 1 ? (
                    <Button type="button" variant="secondary" size="md" icon={ArrowLeft} onClick={() => setCurrentStep((p) => p - 1)}>
                      Back
                    </Button>
                  ) : (
                    <div />
                  )}

                  {currentStep < totalSteps ? (
                    <Button type="button" variant="primary" size="md" icon={ArrowRight} disabled={!canContinue} onClick={() => setCurrentStep((p) => p + 1)}>
                      Continue
                    </Button>
                  ) : (
                    <Button type="button" variant="primary" size="md" icon={Sparkles} disabled={!validGoal || !validBackground} onClick={handleFinishOnboarding}>
                      Generate adaptive path
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </main>

        <footer className="text-center py-5 mono-label text-[10px] text-stone-400 dark:text-stone-500">
          HADES Engine · Deterministic prerequisite graphs &amp; curated resources
        </footer>
      </div>
    </div>
  );
}
