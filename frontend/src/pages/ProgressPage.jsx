import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, Award, Clock, Flame, Gauge, Layers, Plus } from 'lucide-react';
import { useLearner } from '../context/LearnerContext';
import { minutesLabel } from '../context/workspaceSelectors';
import { Badge, Button, Eyebrow, EmptyState, GlassCard, SectionHeader, StatCell } from '../components/ui';
import { EventList, MilestoneList } from '../components/layout/WorkspaceDetails';
import { fadeUp, staggerContainer } from '../utils/motion';

export function ProgressPage() {
  const { skills, milestones, path, recentEvents, stats, logStudySession } = useLearner();
  const [minutes, setMinutes] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const duration = Number(minutes);
  const validDuration = Number.isInteger(duration) && duration >= 1 && duration <= 720;
  const statsItems = [
    { label: 'Study streak', value: stats.streak, sub: 'days', icon: Flame },
    { label: 'Total study time', value: minutesLabel(stats.minutesStudied), icon: Clock },
    { label: 'This week', value: minutesLabel(stats.weeklyMinutes), icon: Clock },
    { label: 'Path coverage', value: `${path.overallProgress}%`, icon: Gauge },
  ];

  async function handleSubmit(event) {
    event.preventDefault();
    if (!validDuration || saving) return;
    setSaving(true);
    setError('');
    setStatus('');
    try {
      await logStudySession(duration);
      setMinutes('');
      setStatus(`Logged ${minutesLabel(duration)} of study time.`);
    } catch (failure) {
      setError(`Couldn’t log this session. ${failure.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div variants={staggerContainer()} initial="hidden" animate="show" className="space-y-6 pb-12">
      <motion.header variants={fadeUp}>
        <Eyebrow icon={Activity}>Learning progress</Eyebrow>
        <h1 className="font-display text-3xl sm:text-4xl font-bold mt-2">Your growth, measured.</h1>
        <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">Track study sessions, completed phases, and the skills you’ve covered.</p>
      </motion.header>

      <motion.div variants={fadeUp}>
        <GlassCard hoverEffect={false} className="grid grid-cols-2 md:grid-cols-4 gap-5">
          {statsItems.map((item) => <StatCell key={item.label} {...item} />)}
        </GlassCard>
      </motion.div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] items-start">
        <div className="space-y-6">
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false} className="space-y-4">
              <SectionHeader icon={Layers} eyebrow="Learning record" title="Skills covered" />
              {skills.length ? (
                <ul className="divide-y divide-stone-200 dark:divide-white/10">
                  {skills.map((skill) => (
                    <li key={skill.id} className="py-3 flex flex-wrap justify-between gap-2">
                      <span className="text-sm font-medium">{skill.name}</span>
                      <span className="flex flex-wrap gap-2">
                        {skill.selfReported && <Badge size="sm" variant="amber">Self-reported</Badge>}
                        {skill.completed && <Badge size="sm" variant="emerald">Topic completed</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState icon={Layers} title="No skill coverage recorded" description="Add skills in your profile or complete a topic." />}
            </GlassCard>
          </motion.div>
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false} className="space-y-4">
              <SectionHeader icon={Award} eyebrow="Milestones" title={`${milestones.length} of ${path.phases.length} phases complete`} />
              <MilestoneList milestones={milestones} />
            </GlassCard>
          </motion.div>
        </div>
        <div className="space-y-6">
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false}>
              <SectionHeader icon={Clock} eyebrow="Study time" title="Log a study session" />
              <form onSubmit={handleSubmit} className="mt-4 flex gap-3 flex-wrap items-end">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  Minutes studied
                  <input type="number" min="1" max="720" step="1" required value={minutes} onChange={(event) => setMinutes(event.target.value)}
                    className="w-32 rounded-lg border border-stone-200 dark:border-white/10 bg-stone-50 dark:bg-white/[0.03] px-3 py-2 text-sm" />
                </label>
                <Button type="submit" icon={Plus} isLoading={saving} disabled={!validDuration}>Log session</Button>
              </form>
              {minutes && !validDuration && <p className="text-xs mt-2 text-stone-500 dark:text-stone-400">Enter a whole number from 1 to 720.</p>}
              {status && <p role="status" className="text-sm mt-3 text-emerald-700 dark:text-emerald-400">{status}</p>}
              {error && <p role="alert" className="text-sm mt-3 text-rose-600 dark:text-rose-400">{error}</p>}
            </GlassCard>
          </motion.div>
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false} className="space-y-4">
              <SectionHeader icon={Activity} eyebrow="History" title="Activity log" />
              <EventList events={recentEvents} />
            </GlassCard>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
