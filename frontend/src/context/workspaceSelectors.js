export const EMPTY_STATS = { minutesStudied: 0, weeklyMinutes: 0, streak: 0 };

export const PLAN_SOURCES = {
  template: 'Template roadmap',
  ai: 'AI-generated roadmap',
  demo: 'Demo roadmap',
};

export const NODE_STATUS_LABELS = {
  pending: 'Queued',
  learning: 'Learning',
  done: 'Done',
  skip: 'Skipped',
};

export const isActiveJob = (job) => job?.status === 'queued' || job?.status === 'running';

const isCovered = (node) => node.status === 'done' || Boolean(node.covered);
const percent = (done, total) => total ? Math.round(done * 100 / total) : 0;

export function scheduleStages(phases, scheduleWeeks) {
  const topics = phases.flatMap(stage => stage.nodes);
  // Generated pairs stay together regardless of unequal weekly effort.
  if (topics.length === scheduleWeeks * 2 && phases.every(stage => stage.nodes.length % 2 === 0)
    && topics.every((n,i) => n.id === 'week-'+(1+Math.floor(i/2))+(i%2 ? '-application' : '-concept'))) {
    let week=0;
    return phases.map(stage=>({...stage,branches:stage.nodes,
      weeks:stage.nodes.filter((_,i)=>i%2===0).map((_,i)=>({
        week:++week,tasks:stage.nodes.slice(i*2,i*2+2).map(branch=>({branch,minutes:branch.minutes}))
      }))
    }));
  }
  if (topics.length === scheduleWeeks) {
    let week = 0;
    return phases.map(stage => ({ ...stage, branches: stage.nodes, weeks: stage.nodes.map(branch => ({
      week: ++week, tasks: [{ branch, minutes: branch.minutes }]
    })) }));
  }
  const weekCount = scheduleWeeks;
  const effort = node => Math.max(1, Math.round(node.minutes || 1));
  // One minute equals weekCount units, so day boundaries stay exact even for short courses.
  const unitsPerWeek = phases.flatMap(phase => phase.nodes).reduce((sum, node) => sum + effort(node), 0);
  let elapsed = 0;
  return phases.map(phase => {
    const weeks = [];
    for (const branch of phase.nodes) {
      const units = effort(branch) * weekCount;
      let remaining = units;
      while (remaining > 0) {
        const week = Math.floor(elapsed / unitsPerWeek) + 1;
        const slice = Math.min(remaining, unitsPerWeek - elapsed % unitsPerWeek);
        if (weeks.at(-1)?.week !== week) weeks.push({ week, tasks: [] });
        weeks.at(-1).tasks.push({ branch, minutes: slice / scheduleWeeks, continued: remaining < units });
        remaining -= slice;
        elapsed += slice;
      }
    }
    return { ...phase, branches: phase.nodes, weeks };
  });
}

export function selectWorkspace(workspace) {
  const plan = workspace?.plan;
  const requestedWeeks = Number(workspace?.goal?.timeframeWeeks ?? plan?.recommendedWeeks);
  const scheduleWeeks = Number.isInteger(requestedWeeks) && requestedWeeks > 0 ? Math.min(104, requestedWeeks) : 1;
  const allNodes = plan?.phases.flatMap((phase) => phase.nodes) ?? [];
  const nodeById = Object.create(null);
  for (const node of allNodes) {
    const status = Object.hasOwn(workspace.progress, node.id) ? workspace.progress[node.id] : 'pending';
    nodeById[node.id] = { ...node, status };
  }

  const phases = plan?.phases.map((phase) => {
    const nodes = phase.nodes.map((node) => nodeById[node.id]);
    const required = nodes.filter((node) => !node.optional);
    const milestoneNodes = required.length ? required : nodes;
    const done = milestoneNodes.length > 0 && milestoneNodes.every(isCovered);
    const started = nodes.some((node) => isCovered(node) || node.status === 'learning');
    return {
      ...phase,
      nodes,
      progress: percent(nodes.filter(isCovered).length, nodes.length),
      status: done ? 'done' : started ? 'learning' : 'pending',
    };
  }) ?? [];

  const nodes = Object.values(nodeById);
  const openNodes = nodes.filter((node) => !isCovered(node) && node.status !== 'skip');
  const available = openNodes.filter((node) =>
    node.prerequisites.every((id) => {
      const prerequisite = nodeById[id];
      return prerequisite && (isCovered(prerequisite) || (prerequisite.optional && prerequisite.status === 'skip'));
    }),
  );
  const nextNode = available.find((node) => node.status === 'learning') ?? available[0] ?? null;
  const activePhase = phases.find((phase) => phase.nodes.includes(nextNode))
    ?? phases.find((phase) => phase.status === 'learning')
    ?? phases.find((phase) => phase.status === 'pending')
    ?? null;
  const roadmapProgressPercentage = percent(nodes.filter(isCovered).length, nodes.length);

  const skillsByName = new Map();
  const addSkill = (name, evidence) => {
    const id = name.trim().toLowerCase();
    if (!id) return;
    const previous = skillsByName.get(id) ?? { id, name: name.trim() };
    skillsByName.set(id, { ...previous, [evidence]: true });
  };
  for (const skill of workspace?.profile?.knownSkills ?? []) addSkill(skill, 'selfReported');
  for (const node of nodes) {
    if (node.covered) addSkill(node.title, 'selfReported');
    if (node.status === 'done') addSkill(node.title, 'completed');
  }

  return {
    path: plan && {
      ...plan,
      phases,
      overallProgress: roadmapProgressPercentage,
      minutesLeft: openNodes.reduce((sum, node) => sum + (node.minutes ?? 0), 0),
      pathAdaptationBanner: workspace.adaptation,
    },
    roadmap: plan && {
      title: plan.title,
      rootTopic: workspace.goal?.targetRole || workspace.profile?.targetRole || plan.title,
      scheduleWeeks,
      mainNodes: scheduleStages(phases, scheduleWeeks),
    },
    roadmapProgressPercentage,
    nodeById,
    nextNode,
    activePhase,
    skills: [...skillsByName.values()],
    milestones: phases.filter((phase) => phase.status === 'done'),
  };
}

export function minutesLabel(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainder = Math.floor(minutes % 60);
  if (!hours) return `${remainder} min`;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

export function dateLabel(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? String(timestamp) : date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function splitList(value) {
  const unique = new Map();
  for (const entry of value.split(/[,\n]/)) {
    const item = entry.trim();
    if (item && !unique.has(item.toLowerCase())) unique.set(item.toLowerCase(), item);
  }
  return [...unique.values()];
}




