import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Award, Clock, Download, Flame, Mail, RotateCcw, Save, ShieldCheck, Sliders, User } from 'lucide-react';
import { useLearner } from '../context/LearnerContext';
import { splitList } from '../context/workspaceSelectors';
import { Avatar, MilestoneList } from '../components/layout/WorkspaceDetails';
import { Badge, Button, Eyebrow, GlassCard, ProgressRing } from '../components/ui';
import { fadeUp, staggerContainer } from '../utils/motion';

const inputClass = 'block w-full rounded-lg border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-white/[0.03] px-3 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-amber-500';
const tabs = [
  { id: 'general', label: 'Identity', icon: User },
  { id: 'preferences', label: 'Cadence', icon: Sliders },
  { id: 'achievements', label: 'Milestones', icon: Award },
  { id: 'account', label: 'Data', icon: ShieldCheck },
];

function Field({ label, name, type = 'text', value = '', required, min, max, step, maxLength, readOnly }) {
  return (
    <label className="block space-y-1.5 text-xs font-medium text-stone-600 dark:text-stone-400">
      <span>{label}</span>
      {type === 'textarea'
        ? <textarea name={name} rows="3" defaultValue={value} maxLength={maxLength} className={inputClass} />
        : <input name={name} type={type} defaultValue={value} required={required} min={min} max={max} maxLength={maxLength}
            step={step} readOnly={readOnly} className={inputClass} />}
    </label>
  );
}

export function ProfilePage() {
  const { profile, goal, milestones, stats, roadmapProgressPercentage, updateProfile, authenticatedApi } = useLearner();
  const [activeTab, setActiveTab] = useState('general');
  const [operation, setOperation] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const preferences = profile?.learningPreferences;
  const target = goal?.targetRole || profile?.targetRole;

  async function saveProfile(event) {
    event.preventDefault();
    if (operation) return;
    const data = new FormData(event.currentTarget);
    const value = (key) => String(data.get(key) ?? '').trim();
    const general = activeTab === 'general';
    const patch = general ? {
      name: value('name'),
      currentRole: value('currentRole'),
      educationLevel: value('educationLevel'),
      experienceLevel: value('experienceLevel'),
      avatar: value('avatar'),
      bio: value('bio'),
      knownSkills: splitList(value('knownSkills')),
      interests: splitList(value('interests')),
    } : {
      learningPreferences: {
        weeklyHours: Number(value('weeklyHours')),
        pace: value('pace'),
        format: splitList(value('format')),
      },
    };
    setError('');
    setStatus('');
    if (general && !patch.name) {
      setError('Enter your name before saving.');
      return;
    }
    setOperation('save');
    try {
      await updateProfile(patch);
      setStatus(general ? 'Profile saved.' : 'Learning preferences saved.');
    } catch (failure) {
      setError(`Couldn’t save your changes. ${failure.message}`);
    } finally {
      setOperation('');
    }
  }

  async function exportHistory() {
    if (operation) return;
    setOperation('export');
    setError('');
    setStatus('');
    try {
      const history = await authenticatedApi('/history');
      const url = URL.createObjectURL(new Blob([JSON.stringify(history, null, 2)], { type: 'application/json' }));
      const download = document.createElement('a');
      download.href = url;
      download.download = 'hades-learning-history.json';
      document.body.append(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('History export is ready.');
    } catch (failure) {
      setError(`Couldn’t export history. ${failure.message}`);
    } finally {
      setOperation('');
    }
  }

  function selectTab(tab) {
    setActiveTab(tab);
    setError('');
    setStatus('');
  }

  return (
    <motion.div variants={staggerContainer()} initial="hidden" animate="show" className="max-w-5xl mx-auto space-y-6 pb-12">
      <motion.header variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-white/10 bg-white/90 dark:bg-[#121214]/80">
        <div className="absolute inset-0 bg-grid pointer-events-none" />
        <div className="absolute inset-y-0 left-0 w-1 bg-amber-500" />
        <div className="relative p-6 sm:p-8 flex flex-wrap items-start gap-5">
          <Avatar profile={profile} className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl border border-stone-200 dark:border-white/10" />
          <div className="flex-1 min-w-40">
            <Eyebrow>Learner profile</Eyebrow>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl sm:text-3xl font-bold">{profile?.name || 'Your profile'}</h1>
              <Badge variant="amber" size="sm"><Flame className="w-3 h-3" /> {stats.streak}-day streak</Badge>
            </div>
            {(profile?.currentRole || target) && <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-stone-600 dark:text-stone-400">
              {profile?.currentRole && <span>{profile.currentRole}</span>}
              {profile?.currentRole && target && <ArrowRight className="w-4 h-4 text-amber-500" />}
              {target && <span className="font-semibold">{target}</span>}
            </p>}
            {profile?.bio && <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">{profile.bio}</p>}
            <div className="mt-4 pt-4 border-t border-stone-200 dark:border-white/10 flex gap-4 flex-wrap text-xs text-stone-500 dark:text-stone-400">
              {profile?.email && <span className="inline-flex gap-1.5"><Mail className="w-3.5 h-3.5" /> {profile.email}</span>}
              {preferences?.weeklyHours != null && <span className="inline-flex gap-1.5"><Clock className="w-3.5 h-3.5" /> {preferences.weeklyHours} hrs/week</span>}
            </div>
          </div>
          <ProgressRing value={roadmapProgressPercentage} size={72} className="hidden sm:inline-flex">
            <span className="font-display font-semibold" title="Roadmap coverage">{roadmapProgressPercentage}%</span>
          </ProgressRing>
        </div>
      </motion.header>

      <motion.nav variants={fadeUp} aria-label="Profile sections" className="flex gap-1 border-b border-stone-200 dark:border-white/10 overflow-x-auto">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-pressed={activeTab === id} disabled={Boolean(operation)}
            onClick={() => selectTab(id)} className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap ${activeTab === id ? 'border-amber-500' : 'border-transparent text-stone-500 dark:text-stone-400'}`}>
            <Icon className={`w-4 h-4 ${activeTab === id ? 'text-amber-500' : ''}`} /> {label}
          </button>
        ))}
      </motion.nav>

      {(activeTab === 'general' || activeTab === 'preferences') && (
        <motion.form key={activeTab} variants={fadeUp} onSubmit={saveProfile}>
          <GlassCard hoverEffect={false} className="p-6 sm:p-8 space-y-5">
            {activeTab === 'general' ? (
              <>
                <Eyebrow icon={User}>Identity and background</Eyebrow>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Full name" name="name" value={profile?.name} maxLength={120} required />
                  <Field label="Account email" name="email" type="email" value={profile?.email} readOnly />
                  <Field label="Current role" name="currentRole" value={profile?.currentRole} maxLength={120} />
                  <Field label="Education level" name="educationLevel" value={profile?.educationLevel} maxLength={120} />
                  <Field label="Experience level" name="experienceLevel" value={profile?.experienceLevel} maxLength={120} />
                  <Field label="Avatar image URL (HTTPS)" name="avatar" type="url" value={profile?.avatar} maxLength={1000} />
                  <Field label="Known skills (comma-separated)" name="knownSkills" value={profile?.knownSkills?.join(', ')} />
                  <Field label="Interests (comma-separated)" name="interests" value={profile?.interests?.join(', ')} />
                </div>
                <Field label="Short bio" name="bio" type="textarea" value={profile?.bio} maxLength={500} />
                <Link to="/onboarding" className="inline-flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400 hover:underline">
                  Change your target role or goal <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            ) : (
              <>
                <Eyebrow icon={Sliders}>Learning preferences</Eyebrow>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Weekly study hours" name="weeklyHours" type="number" min="1" max="80" step="1" value={preferences?.weeklyHours} required />
                  <label className="block space-y-1.5 text-xs font-medium text-stone-600 dark:text-stone-400">
                    <span>Learning pace</span>
                    <select name="pace" className={inputClass} defaultValue={preferences?.pace ?? ''} required>
                      <option value="" disabled>Choose a pace</option>
                      {[...new Set(['Steady', 'Accelerated', 'Deep-Dive Specialist', preferences?.pace].filter(Boolean))].map((pace) => (
                        <option key={pace} value={pace}>{pace}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <Field label="Learning formats (comma-separated)" name="format" value={preferences?.format?.join(', ')} />
              </>
            )}
            <div className="pt-4 border-t border-stone-200 dark:border-white/10 flex justify-end">
              <Button type="submit" icon={Save} isLoading={operation === 'save'}>Save changes</Button>
            </div>
          </GlassCard>
        </motion.form>
      )}

      {activeTab === 'achievements' && (
        <motion.div variants={fadeUp}>
          <GlassCard hoverEffect={false} className="p-6 sm:p-8 space-y-4">
            <Eyebrow icon={Award}>Completed phases</Eyebrow>
            <MilestoneList milestones={milestones} />
          </GlassCard>
        </motion.div>
      )}

      {activeTab === 'account' && (
        <motion.div variants={fadeUp}>
          <GlassCard hoverEffect={false} className="p-6 sm:p-8 space-y-4">
            <Eyebrow icon={ShieldCheck}>Account data</Eyebrow>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 dark:border-white/10 p-4">
              <div>
                <h2 className="text-sm font-semibold">Export learning history</h2>
                <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">Download the history stored in your workspace as JSON.</p>
              </div>
              <Button type="button" variant="secondary" icon={Download} isLoading={operation === 'export'} onClick={exportHistory}>Export JSON</Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 dark:border-white/10 p-4">
              <div>
                <h2 className="text-sm font-semibold">Re-run the goal wizard</h2>
                <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">Review your current goal and preferences before rebuilding your roadmap.</p>
              </div>
              <Link to="/onboarding" className="inline-flex items-center gap-2 rounded-lg border border-stone-200 dark:border-white/10 px-4 py-2 text-sm font-semibold hover:bg-stone-100 dark:hover:bg-white/10">
                <RotateCcw className="w-4 h-4" /> Launch wizard
              </Link>
            </div>
          </GlassCard>
        </motion.div>
      )}
      {status && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{status}</p>}
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
    </motion.div>
  );
}
