import { HttpError } from './support.ts';

export type Goal = {
  title: string;
  targetRole: string;
  timeframeWeeks: number;
};

export type Profile = {
  experienceLevel: string;
  knownSkills: string[];
  interests: string[];
  learningPreferences: { weeklyHours: number; format: string[]; pace: string };
};

export type PlanNode = {
  id: string;
  title: string;
  summary: string;
  minutes: number;
  prerequisites: string[];
  optional?: boolean;
  covered?: boolean;
  kind?: string;
};

export type Plan = {
  title: string;
  referenceUrl?: string;
  source: 'template' | 'ai' | 'demo';
  phases: { id: string; title: string; nodes: PlanNode[] }[];
  recommendedWeeks?: number;
};

export type Progress = Record<string, string>;

export type Resource = {
  id: string;
  title: string;
  nodeId?: string;
  format?: string;
  type?: string;
  description?: string;
  tags?: string[];
};

function invalid(field: string): never {
  throw new HttpError(400, `Invalid or missing ${field}.`);
}

export function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(field);
  return value as Record<string, unknown>;
}

export function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) invalid(field);
  return value;
}

export function entries(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) invalid(field);
  return value;
}

function strings(value: unknown, field: string): string[] {
  return entries(value, field).map(entry => requiredText(entry, field));
}

function integer(value: unknown, field: string, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) invalid(field);
  return value;
}

export function readGoal(value: unknown): Goal {
  const goal = record(value, 'goal');
  return {
    title: requiredText(goal.title, 'goal.title'),
    targetRole: requiredText(goal.targetRole, 'goal.targetRole'),
    timeframeWeeks: integer(goal.timeframeWeeks, 'goal.timeframeWeeks', 1),
  };
}

export function readProfile(value: unknown): Profile {
  const profile = record(value, 'profile');
  const preferences = record(profile.learningPreferences, 'profile.learningPreferences');
  const { weeklyHours } = preferences;
  if (typeof weeklyHours !== 'number' || !Number.isFinite(weeklyHours) || weeklyHours <= 0 || weeklyHours > 168) {
    invalid('profile.learningPreferences.weeklyHours');
  }
  return {
    experienceLevel: profile.experienceLevel === '' ? 'unspecified' : requiredText(profile.experienceLevel, 'profile.experienceLevel'),
    knownSkills: strings(profile.knownSkills, 'profile.knownSkills'),
    interests: profile.interests === undefined ? [] : strings(profile.interests, 'profile.interests'),
    learningPreferences: {
      weeklyHours,
      format: strings(preferences.format, 'profile.learningPreferences.format'),
      pace: preferences.pace === '' ? 'steady' : requiredText(preferences.pace, 'profile.learningPreferences.pace'),
    },
  };
}

export function readProgress(value: unknown): Progress {
  if (value === undefined) return Object.create(null) as Progress;
  return Object.fromEntries(Object.entries(record(value, 'progress')).map(
    ([id, status]) => [id, requiredText(status, 'progress status')],
  ));
}

export function readNode(value: unknown, field: string): PlanNode {
  const node = record(value, field);
  const result: PlanNode = {
    id: requiredText(node.id, `${field}.id`),
    title: requiredText(node.title, `${field}.title`),
    ...(Array.isArray(node.dailyTasks) ? {dailyTasks: strings(node.dailyTasks, 'daily tasks')} : {}),
    summary: requiredText(node.summary, `${field}.summary`),
    minutes: integer(node.minutes, `${field}.minutes`, 1),
    prerequisites: strings(node.prerequisites, `${field}.prerequisites`),
  };
  if (node.optional !== undefined) {
    if (typeof node.optional !== 'boolean') invalid(`${field}.optional`);
    result.optional = node.optional;
  }
  if (typeof node.covered === 'boolean') result.covered = node.covered;
  if (node.kind !== undefined) result.kind = requiredText(node.kind, `${field}.kind`);
  return result;
}

export function readPlan(value: unknown, field: string, defaultSource?: Plan['source']): Plan {
  const plan = record(value, field);
  const source = plan.source ?? defaultSource;
  if (source !== 'template' && source !== 'ai' && source !== 'demo') invalid(`${field}.source`);
  const phaseIds = new Set<string>();
  const phases = entries(plan.phases, `${field}.phases`).map(value => {
    const phase = record(value, `${field} phase`);
    const id = requiredText(phase.id, `${field} phase id`);
    if (phaseIds.has(id)) invalid(`${field} phase IDs (must be unique)`);
    phaseIds.add(id);
    const nodes = entries(phase.nodes, `${field} nodes`).map(node => readNode(node, `${field} node`));
    if (!nodes.length) invalid(`${field} nodes`);
    return { id, title: requiredText(phase.title, `${field} phase title`), nodes };
  });
  if (!phases.length) invalid(`${field}.phases`);
  const result: Plan = { title: requiredText(plan.title, `${field}.title`), source, phases };
  if (plan.referenceUrl !== undefined) {
    const url = requiredText(plan.referenceUrl, `${field}.referenceUrl`);
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) invalid(`${field}.referenceUrl`);
    result.referenceUrl = url;
  }
  if (plan.recommendedWeeks !== undefined) {
    result.recommendedWeeks = integer(plan.recommendedWeeks, `${field}.recommendedWeeks`, 0);
  }
  validateGraph(planNodes(result), field);
  return result;
}

export function planNodes(plan: Plan | null): PlanNode[] {
  return plan?.phases.flatMap(phase => phase.nodes) ?? [];
}

function validateGraph(nodes: PlanNode[], field: string): void {
  const dependents = new Map(nodes.map(node => [node.id, [] as string[]]));
  if (dependents.size !== nodes.length) invalid(`${field} node IDs (must be unique)`);
  const incoming = new Map(nodes.map(node => [node.id, node.prerequisites.length]));
  const ready = nodes.filter(node => !node.prerequisites.length).map(node => node.id);
  for (const node of nodes) {
    if (new Set(node.prerequisites).size !== node.prerequisites.length) invalid(`${field} duplicate prerequisites`);
    for (const prerequisite of node.prerequisites) {
      const targets = dependents.get(prerequisite);
      if (!targets) invalid(`${field} prerequisite IDs (must refer to plan nodes)`);
      targets.push(node.id);
    }
  }
  for (let index = 0; index < ready.length; index++) {
    for (const id of dependents.get(ready[index])!) {
      const count = incoming.get(id)! - 1;
      incoming.set(id, count);
      if (count === 0) ready.push(id);
    }
  }
  if (ready.length !== nodes.length) invalid(`${field} prerequisites (cycle detected)`);
}

export function completed(progress: Progress, id: string): boolean {
  if (!Object.hasOwn(progress, id)) return false;
  return /^(completed?|done|finished)$/i.test(progress[id].trim());
}

export function readResource(value: unknown): Resource {
  const resource = record(value, 'resource');
  // Coach consumes resource metadata. Inline practice tasks may have no URL.
  return {
    id: requiredText(resource.id, 'resource.id'),
    title: requiredText(resource.title, 'resource.title'),
    nodeId: typeof resource.nodeId === 'string' ? resource.nodeId : undefined,
    format: typeof resource.format === 'string' ? resource.format : undefined,
    type: typeof resource.type === 'string' ? resource.type : undefined,
    description: typeof resource.description === 'string' ? resource.description
      : typeof resource.whyRecommended === 'string' ? resource.whyRecommended : undefined,
    tags: [resource.tags, resource.skillsCovered].flatMap(tags =>
      Array.isArray(tags) ? tags.filter(tag => typeof tag === 'string') : []),
  };
}


