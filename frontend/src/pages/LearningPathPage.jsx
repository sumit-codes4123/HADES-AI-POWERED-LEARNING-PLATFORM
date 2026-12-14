import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronDown, GitBranch, Layers, RefreshCw, ExternalLink } from 'lucide-react';
import { useLearner } from '../context/LearnerContext';
import { isActiveJob, PLAN_SOURCES } from '../context/workspaceSelectors';
import { webUrl } from '../utils/api';
import { Button, GlassCard, Badge, Eyebrow, ProgressRing, ProgressBar } from '../components/ui';
import { RoadmapCanvas } from '../components/roadmap/RoadmapCanvas';
import { ResourceResults, isVideo, useResources } from '../components/roadmap/ResourceList';
import { fadeUp, staggerContainer } from '../utils/motion';

const views = [
  { id: 'roadmap', label: 'Roadmap', icon: GitBranch },
  { id: 'resources', label: 'Resources', icon: Layers },
];

const inputClass = 'rounded-lg border border-stone-300 dark:border-white/10 bg-[#fbf8ef] dark:bg-white/[0.03] text-stone-900 dark:text-stone-100 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-600/40';

export function LearningPathPage() {
  const { path, goal, roadmapProgressPercentage, job, jobStarting, jobPollError, retryJobStatus, recalculate, authenticatedApi, activateGoal } = useLearner();
  const [courses,setCourses]=useState([]);
  const [switching,setSwitching]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    authenticatedApi('/goals',{signal:controller.signal}).then(({goals})=>{if(!controller.signal.aborted)setCourses(goals);}).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});
    return()=>controller.abort();
  },[goal?.id,authenticatedApi]);
  const [params, setParams] = useSearchParams();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [requestedJobId, setRequestedJobId] = useState(null);
  const activeView = params.get('view') === 'resources' ? 'resources' : 'roadmap';
  const isCalculating = jobStarting || isActiveJob(job);
  const reference = webUrl(path.referenceUrl);
  async function switchCourse(id) {
    setSwitching(true);setError('');
    try{await activateGoal(id);setParams({});setFeedbackOpen(false);setRequestedJobId(null);}catch(failure){setError(failure.message);}finally{setSwitching(false);}
  }

  async function handleRecalculate(event) {
    event.preventDefault();
    setError('');
    try {
      const next = await recalculate(feedback.trim());
      if (next) {
        setRequestedJobId(next.id);
        setFeedbackOpen(false);
      }
    } catch (failure) {
      setError(failure.message);
    }
  }

  return (
    <motion.div variants={staggerContainer(0.07)} initial="hidden" animate="show" className="space-y-6 pb-16">
      <motion.div variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-stone-300 dark:border-white/[0.08] bg-[var(--paper)] dark:bg-[#121214]/80 backdrop-blur-md">
        <div className="absolute inset-0 bg-grid opacity-50 dark:opacity-100 pointer-events-none" />
        <div className="absolute inset-y-0 left-0 w-1 bg-amber-500" />
        <div className="relative p-4 sm:p-8">
          <div className="space-y-4 sm:space-y-6">
            <div className="min-w-0">
              <Eyebrow icon={GitBranch} className="mb-3">Your adaptive roadmap</Eyebrow>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight break-words">{path.title}</h1>
              {goal?.targetRole && <p className="mt-2 text-sm text-stone-500 dark:text-stone-400 break-words">Target role · {goal.targetRole}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {PLAN_SOURCES[path.source] && <Badge variant="amber" size="sm">{PLAN_SOURCES[path.source]}</Badge>}
                <Badge size="sm">{goal?.timeframeWeeks ?? path.recommendedWeeks ?? 1}-week schedule</Badge>
                {reference && <a href={reference} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-amber-700 dark:text-amber-400 hover:underline">Roadmap reference <ExternalLink className="h-3.5 w-3.5" /></a>}
              </div>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 border-t border-stone-200 pt-3 sm:gap-4 sm:pt-5 dark:border-white/10 md:grid-cols-[minmax(0,1fr)_auto] md:items-end" aria-label="Roadmap controls">
              {courses.length>1 && <label className="block min-w-0 text-xs font-medium text-stone-500 dark:text-stone-400">Your courses
                <span className="relative mt-2 block md:max-w-xl">
                  {/* Keep the native picker while allowing the mobile label to wrap. */}
                  <select aria-label="Switch learning roadmap" title={goal.title || goal.targetRole} className={`${inputClass} peer absolute inset-0 h-full w-full min-w-0 cursor-pointer opacity-0 disabled:cursor-wait md:static md:block md:h-10 md:truncate md:opacity-100`} value={goal.id} disabled={switching||isCalculating} onChange={event=>switchCourse(event.target.value)}>
                    {courses.map(course=><option key={course.id} value={course.id}>{course.title || course.targetRole}</option>)}
                  </select>
                  <span aria-hidden="true" className={`${inputClass} pointer-events-none flex min-h-11 items-center justify-between gap-2 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-600 peer-disabled:opacity-60 md:hidden`}>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{goal.title || goal.targetRole}</span>
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  </span>
                </span>
              </label>}
              <div className={`flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center ${courses.length>1 ? '' : 'md:col-span-2 md:justify-end'}`}>
              <Button variant="secondary" size="sm" className="h-10 shrink-0 border-stone-300 bg-[#e7ecdf] hover:bg-[#dce4d4] text-stone-800 dark:border-white/10 dark:bg-white/[0.06] dark:hover:bg-white/[0.10] dark:text-stone-100" icon={RefreshCw} disabled={isCalculating||switching}
                aria-expanded={feedbackOpen} onClick={() => setFeedbackOpen((previous) => !previous)}>
                Re-weight path
              </Button>
              <div className="grid h-10 min-w-0 grid-cols-2 items-center gap-1 p-1 rounded-lg bg-[#e7ecdf] dark:bg-white/[0.04] border border-stone-300 dark:border-white/10" role="group" aria-label="Roadmap view">
                {views.map(({ id, label, icon: Icon }) => (
                  <Button key={id} size="sm" className={`h-8 ${activeView === id ? 'border-amber-500/60 bg-amber-100 text-amber-950 hover:bg-amber-100 dark:border-white/10 dark:bg-white/[0.06] dark:text-stone-100 dark:hover:bg-white/[0.10]' : 'text-stone-700 dark:text-stone-300'}`} disabled={switching} variant={activeView === id ? 'secondary' : 'ghost'}
                    aria-pressed={activeView === id} icon={Icon}
                    onClick={() => setParams(id === 'resources' ? { view: id } : {})}>
                    {label}
                  </Button>
                ))}
              </div>
              </div>
            </div>
          </div>
          {feedbackOpen && (
            <form onSubmit={handleRecalculate} className="mt-5 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="flex min-w-0 flex-col gap-1 text-xs font-medium">
                Feedback for your roadmap (optional)
                <input className={`${inputClass} h-10 w-full min-w-0`} value={feedback} maxLength={1000} onChange={(event) => setFeedback(event.target.value)} />
              </label>
              <Button type="submit" size="sm" className="h-10" isLoading={jobStarting} disabled={isActiveJob(job)||switching}>Recalculate</Button>
            </form>
          )}
          <div className="mt-7 pt-5 border-t border-stone-200 dark:border-white/[0.08] flex items-center gap-5">
            <ProgressRing value={roadmapProgressPercentage} size={64} stroke={6}>
              <span className="font-display text-sm font-bold tabular-nums">{roadmapProgressPercentage}%</span>
            </ProgressRing>
            <div className="min-w-0 flex-1">
              <p className="mono-label text-stone-500 dark:text-stone-400 mb-2">Roadmap coverage · {path.phases.length} stages</p>
              <ProgressBar value={roadmapProgressPercentage} size="lg" />
              {isCalculating && <p className="mt-2 text-sm text-amber-700 dark:text-amber-400" role="status">
                {jobStarting ? 'Submitting roadmap request…' : job.status === 'queued' ? 'Roadmap update queued.' : 'Updating your roadmap…'}
              </p>}
              {job?.status === 'succeeded' && job.id === requestedJobId && !isCalculating && (
                <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400" role="status">Your roadmap is up to date.</p>
              )}
              {(error || jobPollError || (!isCalculating && job?.status === 'failed')) && (
                <div className="mt-2 space-y-2">
                  <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">
                    {error || jobPollError || `${job.error || 'The roadmap update failed.'} Use Re-weight path to try again.`}
                  </p>
                  {jobPollError && <Button size="sm" variant="secondary" onClick={retryJobStatus}>Check job status again</Button>}
                </div>
              )}
            </div>
          </div>
        </div>
      </motion.div>
      <motion.div variants={fadeUp}>
        {activeView === 'roadmap' ? (
          <RoadmapCanvas key={path.id} selectedNodeId={params.get('node')}
            onSelectNode={(nodeId) => setParams(nodeId ? { node: nodeId } : {}, { replace: true })} />
        ) : <Catalog version={`${path.id}/${path.version}`} />}
      </motion.div>
    </motion.div>
  );
}

function Catalog({ version }) {
  const result = useResources('/resources', version);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const formats = [...new Set(result.resources.map((resource) => resource.format).filter(Boolean))];
  const resources = result.resources.filter((resource) => {
    const search = query.trim().toLowerCase();
    const matchesQuery = [resource.title, resource.provider, ...(resource.skillsCovered ?? [])]
      .some((value) => value?.toLowerCase().includes(search));
    return matchesQuery && (filter === 'all'
      || (filter === 'saved' && resource.isSaved)
      || (filter === 'videos' && isVideo(resource))
      || filter === `format:${resource.format}`);
  });

  return (
    <div className="space-y-4">
      <GlassCard hoverEffect={false} className="flex flex-wrap gap-3">
        <input type="search" aria-label="Search learning resources" placeholder="Search learning resources…"
          value={query} onChange={(event) => setQuery(event.target.value)} className={`${inputClass} flex-1 min-w-40`} />
        <select aria-label="Filter resources" className={inputClass} value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">All resources</option>
          <option value="saved">Saved</option>
          <option value="videos">Videos</option>
          {formats.map((format) => <option key={format} value={`format:${format}`}>{format}</option>)}
        </select>
        {(query || filter !== 'all') && <Button variant="ghost" size="sm" onClick={() => { setFilter('all'); setQuery(''); }}>Reset filters</Button>}
      </GlassCard>
      <ResourceResults result={result} resources={resources} filtered={Boolean(query) || filter !== 'all'} />
    </div>
  );
}


