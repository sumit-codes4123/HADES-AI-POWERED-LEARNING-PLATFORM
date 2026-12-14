import React, { useEffect, useId, useState } from 'react';
import { Bookmark, ExternalLink, Layers, SearchX } from 'lucide-react';
import { useLearner } from '../../context/LearnerContext';
import { webUrl } from '../../utils/api';
import { minutesLabel } from '../../context/workspaceSelectors';
import { Badge, Button, EmptyState, GlassCard, ProgressBar } from '../ui';

export function useResources(endpoint, planVersion) {
  const { authenticatedApi, resourceUpdates, resourceRevision } = useLearner();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!endpoint) return;
    const controller = new AbortController();
    const { signal } = controller;
    const revision = resourceRevision.current;
    authenticatedApi(endpoint, { signal }).then(({ resources, status, reason }) => {
      if (!signal.aborted) setResult({ endpoint, planVersion, attempt, resources, status, reason, revision });
    }).catch((error) => {
      if (!signal.aborted) setResult({ endpoint, planVersion, attempt, error: error.message });
    });
    return () => controller.abort();
  }, [endpoint, planVersion, attempt, authenticatedApi, resourceRevision]);

  const current = result?.endpoint === endpoint && result?.planVersion === planVersion && result?.attempt === attempt
    ? result : null;
  return {
    loading: Boolean(endpoint) && !current,
    error: current?.error,
    status: current?.status,
    reason: current?.reason,
    retry: () => setAttempt((previous) => previous + 1),
    resources: (current?.resources ?? []).map((resource) => {
      const update = resourceUpdates[resource.id];
      return update?.revision > current.revision
        ? { ...resource, progress: update.progress, isSaved: update.isSaved }
        : resource;
    }),
  };
}

export const isVideo = (resource) => /video|youtube|playlist/i.test(`${resource.format} ${resource.type}`);

function unavailable(status) {
  const videoStatus = typeof status === 'string'
    ? status
    : status?.video ?? status?.videos ?? status?.youtube ?? status?.videoStatus ?? status?.youtubeStatus ?? status?.status;
  const value = typeof videoStatus === 'object' ? videoStatus?.status : videoStatus;
  return value === false || status?.youtubeAvailable === false || status?.videoAvailable === false
    || /unavailable|disabled|offline|failed|error|not.configured|missing.key/i.test(String(value ?? ''));
}

export function ResourceResults({ result, resources = result.resources, showVideoState = false, filtered = false, category }) {
  if (result.loading) return <p role="status" className="p-5 text-sm text-stone-500 dark:text-stone-400">Loading resources…</p>;
  if (result.error) {
    return <EmptyState icon={Layers} title="Couldn’t load resources" description={result.error}
      action={<Button variant="secondary" onClick={result.retry}>Retry resources</Button>} />;
  }
  const videosUnavailable = unavailable(result.status);
  return (
    <>
      {((videosUnavailable && (!category || showVideoState)) || (showVideoState && !result.resources.some((resource) => isVideo(resource) && webUrl(resource.url)))) && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-white/10 px-4 py-3 text-sm text-stone-600 dark:text-stone-400">
          {result.reason === 'missing_key' ? 'Live YouTube search is disabled. Set YOUTUBE_API_KEY in the server .env and restart the catalog to enable it.' : videosUnavailable ? 'Live YouTube search is temporarily unavailable.' : 'No video links are available for this topic.'}
          {videosUnavailable && result.reason !== 'missing_key' && <Button size="sm" variant="secondary" onClick={result.retry}>Retry resources</Button>}
        </div>
      )}
      {resources.length ? (
        <div className="grid gap-5 xl:grid-cols-2">
          {resources.map((resource) => <ResourceCard key={resource.id} resource={resource} />)}
        </div>
      ) : (
        <EmptyState icon={SearchX} title={category ? ({ video: 'No videos yet', reading: 'No reading materials yet', practice: 'No practice resources yet' })[category] : filtered ? 'No matching resources' : 'No resources yet'}
          description={category ? 'Choose another format to explore this topic.' : filtered ? 'Try another search or clear your filters.' : 'Recommendations will appear here when available.'} />
      )}
    </>
  );
}

function ResourceCard({ resource }) {
  const { patchResource, pendingResources } = useLearner();
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const progressId = useId();
  const { id, title, provider, type, format, difficulty, duration, progress, isSaved } = resource;
  const busy = Boolean(pendingResources[id]);
  const value = draft ?? String(progress);
  const progressValue = Number(value);
  const validProgress = Number.isInteger(progressValue) && progressValue >= 0 && progressValue <= 100;
  const url = webUrl(resource.url);
  const thumbnail = webUrl(resource.thumbnail);
  const durationLabel = typeof duration === 'number' ? minutesLabel(duration) : duration;

  async function update(changes) {
    setError('');
    try {
      await patchResource(id, changes);
      if ('progress' in changes) setDraft(null);
    } catch (failure) {
      setError(`Couldn’t update ${title}. ${failure.message}`);
    }
  }

  return (
    <GlassCard hoverEffect={false} className="flex flex-col gap-4">
      <div className="flex gap-3 items-start">
        {thumbnail && <img src={thumbnail} alt="" loading="lazy" className="h-16 w-24 rounded-lg object-cover" />}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap gap-1.5 mb-2">
            {type && <Badge size="sm">{type}</Badge>}
            {format && format !== type && <Badge size="sm">{format}</Badge>}
          </div>
          <h3 className="font-display text-base font-semibold break-words">{title}</h3>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            {[provider, durationLabel, difficulty].filter(Boolean).join(' · ')}
          </p>
        </div>
        <Button type="button" variant={isSaved ? 'accent' : 'secondary'} size="icon" icon={Bookmark}
          disabled={busy} aria-pressed={isSaved} aria-label={`${isSaved ? 'Unsave' : 'Save'} ${title}`}
          onClick={() => update({ isSaved: !isSaved })} />
      </div>
      {resource.whyRecommended && <p className="text-sm text-stone-600 dark:text-stone-400">{resource.whyRecommended}</p>}
      {resource.exercise && <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">Show task & completion checklist</summary>
        <ol className="mt-3 list-decimal space-y-2 pl-5">{resource.exercise.map((step, index) => <li key={index}>{step}</li>)}</ol>
      </details>}
      {resource.skillsCovered?.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {resource.skillsCovered.map((skill) => <Badge size="sm" key={skill}>{skill}</Badge>)}
        </div>
      )}
      <div className="mt-auto space-y-3 border-t border-stone-200 dark:border-white/10 pt-3">
        <ProgressBar value={progress} showValue />
        <div className="flex flex-wrap items-center gap-2">
          {url ? (
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-amber-700 dark:text-amber-300 hover:underline">
              Open {isVideo(resource) ? 'video' : 'resource'} <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : resource.exercise ? null : <p className="text-xs text-stone-500 dark:text-stone-400">{isVideo(resource) ? 'Video link unavailable' : 'Resource link unavailable'}</p>}
          <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
            event.preventDefault();
            if (validProgress && progressValue !== progress && !busy) void update({ progress: progressValue });
          }}>
            <label className="sr-only" htmlFor={progressId}>Progress for {title} (%)</label>
            <input id={progressId} type="number" min="0" max="100" step="1" required value={value}
              onChange={(event) => setDraft(event.target.value)} disabled={busy}
              className="w-16 rounded-md border border-stone-200 dark:border-white/10 bg-transparent px-2 py-1.5 text-xs" />
            <Button type="submit" variant="secondary" size="sm" disabled={busy || !validProgress || progressValue === progress}>Save progress</Button>
          </form>
          {progress !== 100 && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => update({ progress: 100 })}>Mark complete</Button>}
          {busy && <span className="text-xs text-stone-500" role="status">Saving…</span>}
        </div>
        {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    </GlassCard>
  );
}
