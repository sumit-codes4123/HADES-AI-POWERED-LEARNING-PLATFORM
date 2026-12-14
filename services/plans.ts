import { randomUUID } from 'node:crypto';
import type { Store } from './database.ts';
import { type Database, HttpError, internal } from './support.ts';

export type NodeStatus = 'pending' | 'learning' | 'done' | 'skip';
export type PlanNode = {
  id: string; title: string; summary: string; minutes: number;
  prerequisites: string[]; optional?: boolean; covered?: boolean; kind?: string;
};
export type Plan = {
  title: string; source: 'template' | 'ai'; referenceUrl?: string; recommendedWeeks?: number;
  phases: { id: string; title: string; nodes: PlanNode[] }[];
};
export type ActivePlan = Plan & { id: string; version: number };
export type Goal = { id: string; title: string; targetRole: string; timeframeWeeks: number };
export type Services = { agent: string; catalog: string; token: string };

export const nodesOf = (plan: Plan | null) => plan?.phases.flatMap((phase) => phase.nodes) ?? [];
const textWithin = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const validId = (id: unknown) => typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id);

export function validatePlan(candidate: any): Plan {
  const invalid = () => new HttpError(422, 'The planner returned an invalid learning plan.');
  if (!candidate || !textWithin(candidate.title, 160) || !['template', 'ai'].includes(candidate.source)) throw invalid();
  if (!Array.isArray(candidate.phases) || candidate.phases.length < 1 || candidate.phases.length > 15) throw invalid();
  const phaseIds = new Set<string>();
  const nodes = new Map<string, PlanNode>();
  const phases = candidate.phases.map((phase: any) => {
    if (!phase || !validId(phase.id) || phaseIds.has(phase.id) || !textWithin(phase.title, 160)
        || !Array.isArray(phase.nodes) || !phase.nodes.length) throw invalid();
    phaseIds.add(phase.id);
    return { id: phase.id, title: phase.title, nodes: phase.nodes.map((node: any) => {
      if (!node || !validId(node.id) || nodes.has(node.id) || nodes.size >= 100
          || !textWithin(node.title, 160) || !textWithin(node.summary, 2000)
          || !Number.isInteger(node.minutes) || node.minutes < 1 || node.minutes > 2400
          || !Array.isArray(node.prerequisites) || !node.prerequisites.every(validId)
          || new Set(node.prerequisites).size !== node.prerequisites.length) throw invalid();
      const clean: PlanNode = {
        ...(Array.isArray(node.dailyTasks) && node.dailyTasks.length === 5 && node.dailyTasks.every(task => textWithin(task, 90)) ? { dailyTasks: node.dailyTasks } : {}),
        id: node.id, title: node.title, summary: node.summary, minutes: node.minutes,
        prerequisites: node.prerequisites, optional: node.optional === true, covered: node.covered === true,
        kind: ['topic', 'project', 'assessment'].includes(node.kind) ? node.kind : 'topic',
      };
      nodes.set(clean.id, clean);
      return clean;
    }) };
  });
  const inPath = new Set<string>();
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (inPath.has(id) || !nodes.has(id)) throw invalid();
    if (seen.has(id)) return;
    inPath.add(id);
    for (const parent of nodes.get(id)!.prerequisites) visit(parent);
    inPath.delete(id);
    seen.add(id);
  };
  for (const id of nodes.keys()) visit(id);
  if (![...nodes.values()].some((node) => !node.optional)) throw invalid();
  const source = candidate.source;
  const referenceUrl = source === 'template' && typeof candidate.referenceUrl === 'string'
    && /^https:\/\/roadmap\.sh\/[a-z0-9-]+$/.test(candidate.referenceUrl) ? candidate.referenceUrl : undefined;
  return { title: candidate.title, source, phases, referenceUrl };
}

export async function activeLearning(db: Database, learnerId: string) {
  const { rows: [row] } = await db.query(
    `SELECT g.id goal_id, g.data goal_data, p.id plan_id, p.data plan_data, p.version
     FROM core.goals g JOIN LATERAL (
       SELECT id,data,version FROM core.plans WHERE goal_id=g.id ORDER BY version DESC LIMIT 1
     ) p ON true WHERE g.learner_id=$1 AND g.active`, [learnerId],
  );
  if (!row) return { goal: null, plan: null, progress: {} as Record<string, NodeStatus> };
  const goal: Goal = { ...row.goal_data, id: row.goal_id };
  const plan: ActivePlan = { ...row.plan_data, id: row.plan_id, version: row.version };
  const { rows } = await db.query('SELECT node_id,status FROM core.node_progress WHERE goal_id=$1', [goal.id]);
  return { goal, plan, progress: Object.fromEntries(rows.map(({ node_id, status }) => [node_id, status])) };
}

export const jobView = (job: any) => job ? { id: job.id, status: job.status, error: job.error ?? undefined } : null;

export function activity(db: Database, learnerId: string, type: string, title: string) {
  return db.query('INSERT INTO core.events(id,learner_id,type,title) VALUES($1,$2,$3,$4)', [randomUUID(), learnerId, type, title]);
}

type Payload = {
  revision: string; goal: Goal; previousPlan?: ActivePlan;
  progress: Record<string, NodeStatus>; profile: any; feedback?: string; updateProfile?: boolean;
};

export function startWorker(db: Store, services: Services) {
  let stopped = false;
  let busy = false;
  const timer = setInterval(tick, 350);
  timer.unref();
  async function tick() {
    if (busy || stopped) return;
    busy = true;
    try {
      await db.query(`UPDATE core.jobs SET status='failed',error='Planning timed out. Please retry.'
        WHERE status='running' AND lease_until<now() AND attempts>=3`);
      const { rows: [job] } = await db.query(
        `UPDATE core.jobs SET status='running',attempts=attempts+1,lease_until=now()+interval '20 minutes'
         WHERE id=(SELECT id FROM core.jobs WHERE status='queued'
           OR (status='running' AND lease_until<now() AND attempts<3)
           ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`,
      );
      if (job) await processJob(job);
    } catch (error) {
      console.error('Planning worker failed', error);
    } finally {
      busy = false;
    }
  }
  async function processJob(job: any) {
    const payload: Payload = job.payload;
    try {
      const { template } = payload.previousPlan ? { template: null } : await internal(
        services.catalog, `/template?goal=${encodeURIComponent(payload.goal.targetRole)}`, services.token,
      );
      const { experienceLevel, knownSkills, interests, learningPreferences } = payload.profile;
      const reply = await internal(services.agent, '/plan', services.token, {
        goal: payload.goal, profile: { experienceLevel, knownSkills, interests, learningPreferences },
        template, previousPlan: payload.previousPlan, progress: payload.progress, feedback: payload.feedback,
      });
      const plan = validatePlan(reply.plan);
      const priorNodes = nodesOf(payload.previousPlan ?? null);
      const proposedNodes = nodesOf(plan);
      for (const original of priorNodes) {
        if (payload.progress[original.id] !== 'done') continue;
        const item = proposedNodes.find((node) => node.id === original.id);
        if (!item || item.title !== original.title || item.minutes !== original.minutes
            || item.summary !== original.summary || item.optional !== original.optional
            || JSON.stringify(item.prerequisites) !== JSON.stringify(original.prerequisites)) {
          throw new HttpError(422, 'The new plan attempted to change completed work.');
        }
      }
      const hours = payload.profile.learningPreferences.weeklyHours;
      const remaining = proposedNodes.filter((node) => !node.covered && !node.optional
        && payload.progress[node.id] !== 'done').reduce((sum, node) => sum + node.minutes, 0);
      const suggestedWeeks = reply.plan.recommendedWeeks;
      const proposedWeeks = Number.isSafeInteger(suggestedWeeks) && suggestedWeeks >= 0 && suggestedWeeks <= 10_000
        ? suggestedWeeks : 0;
      plan.recommendedWeeks = Math.max(Math.ceil(remaining / (hours * 60)), proposedWeeks);
      await db.transaction(async (tx) => {
        const { rows: [learner] } = await tx.query('SELECT revision FROM core.learners WHERE id=$1 FOR UPDATE', [job.learner_id]);
        const { rows: [claimed] } = await tx.query('SELECT status,attempts FROM core.jobs WHERE id=$1 FOR UPDATE', [job.id]);
        if (claimed?.status !== 'running' || claimed.attempts !== job.attempts) return;
        if (String(learner.revision) !== payload.revision) {
          throw new HttpError(409, 'Your learning data changed while planning. Run the planner again.');
        }
        if (!payload.previousPlan) {
          await tx.query('UPDATE core.goals SET active=false WHERE learner_id=$1 AND active', [job.learner_id]);
          await tx.query('INSERT INTO core.goals(id,learner_id,data,active) VALUES($1,$2,$3,true)',
            [payload.goal.id, job.learner_id, JSON.stringify(payload.goal)]);
          if (payload.updateProfile) {
            await tx.query('UPDATE core.learners SET profile=$1,revision=revision+1 WHERE id=$2',
              [JSON.stringify(payload.profile), job.learner_id]);
          }
        }
        await tx.query('INSERT INTO core.plans(id,goal_id,version,data) VALUES($1,$2,$3,$4)',
          [randomUUID(), payload.goal.id, (payload.previousPlan?.version ?? 0) + 1, JSON.stringify(plan)]);
        await tx.query("UPDATE core.jobs SET status='succeeded',lease_until=NULL WHERE id=$1", [job.id]);
        await activity(tx, job.learner_id, payload.previousPlan ? 'PATH_ADAPTED' : 'ROADMAP_GENERATED', plan.title);
      });
    } catch (error) {
      const message = error instanceof HttpError ? error.message : 'Plan generation failed. Try again.';
      if (!(error instanceof HttpError)) console.error('Plan publication failed', error);
      const retry = error instanceof HttpError && [408, 429, 502, 504].includes(error.status) && job.attempts < 2;
      await db.query(`UPDATE core.jobs SET status=$1,error=$2,lease_until=NULL
        WHERE id=$3 AND status='running' AND attempts=$4`, [retry ? 'queued' : 'failed', retry ? null : message, job.id, job.attempts]);
    }
  }
  return () => { stopped = true; clearInterval(timer); };
}


