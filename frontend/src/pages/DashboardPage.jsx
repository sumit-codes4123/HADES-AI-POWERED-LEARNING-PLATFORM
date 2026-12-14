import { LearningHelp } from '../components/LearningHelp';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Activity, ArrowRight, Clock, Flame, GitBranch, MessageSquare, Play, Target, X, Zap, Bookmark } from 'lucide-react';
import { useLearner } from '../context/LearnerContext';
import { minutesLabel, NODE_STATUS_LABELS, PLAN_SOURCES } from '../context/workspaceSelectors';
import { Badge, Button, GlassCard, Eyebrow, EmptyState, ProgressBar, ProgressRing } from '../components/ui';
import { EventList } from '../components/layout/WorkspaceDetails';
import { fadeUp, staggerContainer } from '../utils/motion';
import { IMAGERY } from '../utils/media';

const pathUrl = '/dashboard/learning-path';
const actionLink = 'inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold px-4 py-2 text-sm';
const topicUrl = (id) => `${pathUrl}?${new URLSearchParams({ node: id })}`;

export function DashboardPage() {
  const { profile, goal, path, activePhase, nextNode, skills, stats, recentEvents, openAssistant, dismissAdaptationBanner } = useLearner();
  const [dismissing, setDismissing] = useState(false);
  const [error, setError] = useState('');
  const adaptation = path.pathAdaptationBanner;
  const phaseIndex = path.phases.findIndex((phase) => phase.id === activePhase?.id);
  const weeklyHours = profile?.learningPreferences?.weeklyHours;
  const statsItems = [
    { label: 'Roadmap progress', value: `${path.overallProgress}%`, icon: GitBranch },
    { label: 'Estimated time left', value: minutesLabel(path.minutesLeft), icon: Clock },
    { label: 'Study streak', value: `${stats.streak}d`, icon: Flame },
    { label: 'Study time this week', value: minutesLabel(stats.weeklyMinutes), sub: weeklyHours > 0 ? `of ${weeklyHours}h weekly goal` : undefined, icon: Zap },
  ];

  async function dismissBanner() {
    setDismissing(true);
    setError('');
    try {
      await dismissAdaptationBanner();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setDismissing(false);
    }
  }

  return (
    <motion.div initial="hidden" animate="show" variants={staggerContainer()} className="space-y-4 pb-12">
      <motion.section variants={fadeUp} className="relative overflow-hidden rounded-2xl bg-stone-900 text-white">
        <img src={IMAGERY.dashboardBackdrop} alt="" className="absolute inset-0 w-full h-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#20382e] via-[#294335]/85 to-[#324c3b]/50 dark:from-stone-950/95 dark:via-stone-950/70 dark:to-stone-950/25" />
        <div className="relative flex flex-wrap items-center justify-between gap-4 p-5 sm:p-7">
          <div className="min-w-0 flex-[1_1_24rem] [overflow-wrap:anywhere]">
          <Eyebrow className="text-amber-400">{PLAN_SOURCES[path.source] || 'Learning workspace'}</Eyebrow>
          <h1 className="font-display break-words text-3xl sm:text-4xl font-bold mt-2">Welcome back{profile?.name && `, ${profile.name.split(' ')[0]}`}.</h1>
          <p className="mt-2 text-sm sm:text-base text-stone-200">{goal?.title || path.title}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="primary" icon={MessageSquare} onClick={() => openAssistant('What should I focus on next in my roadmap?')}>Ask Coach</Button>
            <Link to={pathUrl} className="inline-flex items-center gap-2 rounded-lg bg-white/10 hover:bg-white/20 text-white px-4 py-2 text-sm font-semibold"><GitBranch className="w-4 h-4" /> View roadmap</Link>
          </div>
        </div>
      </motion.section>

      <motion.dl variants={fadeUp} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statsItems.map(({ label, value, sub, icon: Icon }) => (
          <GlassCard key={label} hoverEffect={false} className="min-w-0 p-3 sm:p-5">
            <dt className="flex items-center gap-2 text-xs font-medium text-stone-600 dark:text-stone-300">
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              {label}
            </dt>
            <dd className="mt-2 font-display text-xl font-semibold tabular-nums sm:text-2xl">{value}</dd>
            {sub && <dd className="mt-1 text-xs text-stone-600 dark:text-stone-400">{sub}</dd>}
          </GlassCard>
        ))}
      </motion.dl>

      {adaptation?.visible && (
        <motion.div variants={fadeUp} className="flex gap-4 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-4">
          <Zap className="text-amber-600 dark:text-amber-400 shrink-0 w-5 h-5" />
          <div className="flex-1">
            <h2 className="font-display font-semibold">{adaptation.title}</h2>
            <p className="text-sm mt-1 text-stone-600 dark:text-stone-400">{adaptation.message}</p>
            {error && <p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error} Try dismissing again.</p>}
          </div>
          <Button type="button" variant="ghost" size="icon" icon={X} isLoading={dismissing} aria-label="Dismiss adaptation" onClick={dismissBanner} />
        </motion.div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-start">
        <div className="space-y-4">
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false} className="border-l-4 border-l-amber-500">
              <Eyebrow icon={Play}>{nextNode ? "Your next topic" : "Your roadmap"}</Eyebrow>
              {nextNode ? (
                <div className="mt-3 grid min-w-0 gap-4">
                  <div className="min-w-0">
                    <h2 className="font-display break-words text-xl font-semibold">{nextNode.title}</h2>
                    <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">{nextNode.summary}</p>
                    {nextNode.minutes > 0 && <Badge className="mt-2" size="sm">{minutesLabel(nextNode.minutes)}</Badge>}
                  </div>
                  <Link to={topicUrl(nextNode.id)} className={actionLink + " w-full sm:w-fit"}>Open topic <ArrowRight className="h-4 w-4" /></Link>
                </div>
              ) : <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">{path.overallProgress === 100 ? 'You’ve covered your roadmap. Revisit any topic to keep practicing.' : 'Open your roadmap to review skipped topics and prerequisites.'}</p>}
            </GlassCard>
          </motion.div>
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false} className="p-0 overflow-hidden">
              {activePhase ? (
                <>
                  <div className="relative min-h-24 flex flex-col justify-end p-5 sm:p-6 bg-stone-900 text-white">
                    <img src={IMAGERY.projectCard} alt="" className="absolute inset-0 w-full h-full object-cover opacity-35" />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 to-transparent" />
                    <div className="relative">
                      <Eyebrow icon={Target} className="text-amber-400">Stage {phaseIndex + 1} of {path.phases.length}</Eyebrow>
                      <h2 className="font-display text-xl font-semibold mt-2">{activePhase.title}</h2>
                    </div>
                  </div>
                  <div className="px-5 py-4"><ProgressBar value={activePhase.progress} showValue /></div>
                </>
              ) : <EmptyState icon={Target} title={path.phases.length ? 'All stages covered' : 'No stages yet'}
                description={path.phases.length ? 'Review the roadmap or set a new learning goal.' : 'Re-weight your roadmap to request an updated plan.'} />}
            </GlassCard>
          </motion.div>
          {activePhase && (
            <motion.div variants={fadeUp}>
              <GlassCard hoverEffect={false}>
                <Eyebrow icon={GitBranch}>Topics in this stage</Eyebrow>
                <ul className="mt-3 divide-y divide-stone-200 dark:divide-white/10">
                  {activePhase.nodes.map((node) => (
                    <li key={node.id}>
                      <Link to={topicUrl(node.id)} className="py-3 flex items-center justify-between gap-3 hover:text-amber-700 dark:hover:text-amber-400">
                        <span className="min-w-0 break-words text-sm font-medium">{node.title}</span>
                        <Badge className="shrink-0" size="sm" variant={node.status === 'done' ? 'emerald' : 'default'}>
                          {node.status !== 'done' && node.covered ? 'Covered' : NODE_STATUS_LABELS[node.status]}
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              </GlassCard>
            </motion.div>
          )}
        </div>

        <div className="space-y-4">
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false}>
              <Eyebrow icon={GitBranch}>Skills in your roadmap</Eyebrow>
              <div className="flex flex-wrap items-center gap-4 mt-4">
                <ProgressRing value={path.overallProgress} size={72}><span className="font-display font-semibold">{path.overallProgress}%</span></ProgressRing>
                <div className="text-sm">
                  <p>{skills.length} {skills.length === 1 ? 'skill' : 'skills'} in your profile and roadmap</p>
                  <Link className="text-amber-700 dark:text-amber-400 hover:underline" to="/dashboard/progress">View progress</Link>
                </div>
              </div>
            </GlassCard>
          </motion.div>
          <motion.div variants={fadeUp}>
            <GlassCard hoverEffect={false}>
              <Eyebrow icon={Activity} className="mb-4">Recent activity</Eyebrow>
              <EventList events={recentEvents.slice(0, 5)} />
            </GlassCard>
          </motion.div>
          <motion.div variants={fadeUp}>
            <Link to={`${pathUrl}?view=resources`} className="flex items-center gap-3 rounded-xl bg-stone-900 text-white px-5 py-4 hover:bg-stone-800">
              <Bookmark className="w-4 h-4 text-amber-400" /> Browse videos, reading and practice <ArrowRight className="ml-auto shrink-0 w-4 h-4" />
            </Link>
          </motion.div>
        </div>
      </div>
      <LearningHelp onCoach={openAssistant} />
    </motion.div>
  );
}
