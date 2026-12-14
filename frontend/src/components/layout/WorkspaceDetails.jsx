import React from 'react';
import { Activity, Award, User } from 'lucide-react';
import { dateLabel } from '../../context/workspaceSelectors';
import { webUrl } from '../../utils/api';
import { Badge, EmptyState } from '../ui';

export function EventList({ events }) {
  if (!events.length) return <EmptyState icon={Activity} title="No activity yet" description="Your learning activity will appear here." className="py-8" />;
  return (
    <ol className="space-y-3">
      {events.map((event) => (
        <li key={event.id} className="relative border-l border-stone-200 dark:border-white/10 pl-4">
          <span className="absolute -left-[3px] top-2 h-1.5 w-1.5 rounded-full bg-amber-500" />
          <p className="text-sm font-medium break-words">{event.title}</p>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
            {event.type && <span>{event.type.replaceAll('_', ' ').toLowerCase()}</span>}
            {event.timestamp && <time dateTime={event.timestamp}>{dateLabel(event.timestamp)}</time>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function MilestoneList({ milestones }) {
  if (!milestones.length) {
    return <EmptyState icon={Award} title="No completed phases yet" description="Cover the required topics in a phase to earn its milestone." />;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {milestones.map((phase) => (
        <li key={phase.id} className="rounded-xl border border-stone-200 dark:border-white/10 p-4 flex items-start gap-3">
          <span className="rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 p-2"><Award className="w-5 h-5" /></span>
          <div>
            <h3 className="text-sm font-semibold">{phase.title}</h3>
            <Badge className="mt-2" variant="emerald" size="sm">Phase complete</Badge>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Avatar({ profile, className = 'w-8 h-8 rounded-lg' }) {
  const avatar = webUrl(profile?.avatar);
  return (
    <span className={`${className} inline-flex items-center justify-center overflow-hidden bg-stone-100 dark:bg-white/10 shrink-0`}>
      {avatar ? (
        <img src={avatar} alt="" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.hidden = true; }} />
      ) : <User aria-hidden="true" className="w-1/2 h-1/2 text-stone-500 dark:text-stone-400" />}
    </span>
  );
}
