import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { BookOpen, Clock, Compass, GitBranch, PlaySquare, PencilRuler, X } from 'lucide-react';
import { useLearner } from '../../context/LearnerContext';
import { minutesLabel, NODE_STATUS_LABELS } from '../../context/workspaceSelectors';
import { Badge, Button, Eyebrow } from '../ui';
import { isVideo, ResourceResults, useResources } from './ResourceList';
import { backdrop } from '../../utils/motion';

const categories = [
  { key: 'video', label: 'Videos & playlists', icon: PlaySquare },
  { key: 'reading', label: 'Reading', icon: BookOpen },
  { key: 'practice', label: 'Practice', icon: PencilRuler },
];

export function NodeDetailDrawer({ node, onClose }) {
  const { updateBranchStatus, pendingNodes, openAssistant, nodeById, path } = useLearner();
  const [error, setError] = useState('');
  const result = useResources(`/nodes/${encodeURIComponent(node.id)}/resources`, `${path.id}/${path.version}`);
  const [selection, setSelection] = useState(null);
  const dialog = useRef(null);
  const groups = { video: [], reading: [], practice: [] };
  for (const resource of result.resources) {
    const key = isVideo(resource) ? 'video' : resource.format === 'interactive' ? 'practice' : 'reading';
    groups[key].push(resource);
  }
  const active = selection ?? categories.find(({ key }) => groups[key].length)?.key ?? 'video';
  const busy = Boolean(pendingNodes[node.id]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event) => {
      if (event.key === 'Tab') {
        const items = [...dialog.current.querySelectorAll('button:enabled, a[href], input:enabled, summary')].filter(item => item.getClientRects().length);
        const first = items[0], last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose]);

  async function handleStatus(status) {
    setError('');
    try {
      await updateBranchStatus(node.id, status);
    } catch (failure) {
      setError(`Couldn’t update this topic. ${failure.message}`);
    }
  }

  return createPortal(
    <>
      <motion.div variants={backdrop} initial="hidden" animate="show" exit="exit"
        onClick={onClose} className="fixed inset-0 z-[55] bg-stone-950/55 backdrop-blur-[2px]" />
      <motion.section ref={dialog} variants={backdrop} initial="hidden" animate="show" exit="exit"
        role="dialog" aria-modal="true" aria-labelledby="node-detail-title"
        className="fixed inset-0 sm:inset-5 lg:inset-8 z-[56] mx-auto flex min-h-0 max-w-[1440px] flex-col overflow-hidden sm:rounded-2xl bg-[var(--paper)] dark:bg-[#101013] border border-stone-200 dark:border-white/10 shadow-2xl">
        <header className="p-5 sm:px-8 sm:py-5 border-b border-stone-200 dark:border-white/10">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Eyebrow icon={GitBranch}>Roadmap topic</Eyebrow>
              <h2 id="node-detail-title" className="mt-2 text-2xl sm:text-3xl font-display font-bold">{node.title}</h2>
            </div>
            <Button type="button" autoFocus variant="ghost" size="icon" icon={X} onClick={onClose} aria-label="Close topic details" />
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(240px,0.85fr)_minmax(0,2fr)] lg:overflow-hidden">
        <aside className="space-y-3 lg:space-y-5 border-b lg:border-b-0 lg:border-r border-stone-200 dark:border-white/10 bg-[var(--sage)] dark:bg-white/[0.02] p-5 sm:p-8 lg:overflow-y-auto">
          <h3 className="font-display text-lg font-semibold">Topic overview</h3>
          {node.summary && <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed mt-2">{node.summary}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {node.kind && <Badge size="sm">{node.kind}</Badge>}
            {node.optional && <Badge size="sm">Optional</Badge>}
            {node.covered && <Badge variant="amber" size="sm">Already covered</Badge>}
            {node.minutes > 0 && <Badge size="sm"><Clock className="h-3 w-3" /> {minutesLabel(node.minutes)}</Badge>}
          </div>
          <h3 className="font-display text-base font-semibold">Your status</h3>
          <div className="flex flex-wrap gap-2 mt-4" aria-label="Topic status">
            {Object.entries(NODE_STATUS_LABELS).map(([status, label]) => (
              <Button key={status} type="button" size="sm" variant={node.status === status ? 'accent' : 'secondary'}
                disabled={busy || node.status === status} aria-pressed={node.status === status} onClick={() => handleStatus(status)}>
                {label}
              </Button>
            ))}
            {busy && <span className="text-xs self-center" role="status">Saving topic…</span>}
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

          {node.prerequisites.length > 0 && (
            <div className="rounded-xl bg-stone-100 dark:bg-white/[0.04] p-4">
              <h3 className="text-sm font-semibold mb-2">Prerequisites</h3>
              <ul className="space-y-1">
                {node.prerequisites.map((id) => (
                  <li key={id} className="text-sm text-stone-600 dark:text-stone-400">
                    {nodeById[id]?.title ?? id}
                    {nodeById[id]?.covered ? ' · Covered' : nodeById[id] && ` · ${NODE_STATUS_LABELS[nodeById[id].status]}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
        <section className="min-w-0 p-4 sm:p-8 lg:overflow-y-auto space-y-6">
          <h3 className="font-display text-xl font-semibold">Learning resources</h3>
          <div role="group" aria-label="Resource format" className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1 sm:gap-2 border-b border-stone-200 dark:border-white/10 pb-4">
            {categories.map(({ key, label, icon: Icon }) => (
              <button key={key} type="button" aria-pressed={active === key} onClick={() => setSelection(key)}
                className={`inline-flex flex-wrap justify-center items-center gap-1 sm:gap-2 rounded-lg px-1 sm:px-3 py-2 text-xs sm:text-sm font-medium ${active === key ? 'bg-amber-400 text-stone-950' : 'bg-stone-100 dark:bg-white/5'}`}>
                <Icon size={16} />{label}
                {!result.loading && !result.error && <span className="text-xs opacity-75">{groups[key].length}</span>}
              </button>
            ))}
          </div>
          {!result.loading && active !== 'practice' && !groups[active].length && (
            <a className="inline-block mb-3 underline text-amber-800 dark:text-amber-300" target="_blank" rel="noopener noreferrer"
              href={(active === 'video' ? 'https://www.youtube.com/results?search_query=' : 'https://www.google.com/search?q=') + encodeURIComponent(node.title + (active === 'video' ? '' : ' official documentation'))}>
              {active === 'video' ? 'Search this topic on YouTube' : 'Search for documentation'}
            </a>
          )}
          <ResourceResults result={result} resources={groups[active]} category={active} showVideoState={active === 'video'} />
        </section>
        </div>
        <footer className="border-t border-stone-200 dark:border-white/10 p-4">
          <Button type="button" variant="secondary" icon={Compass} onClick={() => {
            onClose();
            openAssistant(`Help me understand ${node.title}.`, node.id);
          }}>Ask Coach about this topic</Button>
        </footer>
      </motion.section>
    </>, document.body
  );
}
