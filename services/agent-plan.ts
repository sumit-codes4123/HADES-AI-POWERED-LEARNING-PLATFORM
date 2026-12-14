import { completed, planNodes, type Goal, type Plan, type PlanNode, type Profile, type Progress } from './agent-contract.ts';

const studyNote = '\n\nStudy plan: ';
const genericWords = new Set([
  'a', 'an', 'and', 'for', 'from', 'of', 'the', 'to', 'with', 'using',
  'basic', 'basics', 'fundamentals', 'intro', 'introduction', 'overview', 'refresher',
]);

export function topicWords(value: string): string[] {
  const normalized = value.toLowerCase()
    .replace(/\b(node|next|vue|react|express)\.js\b/g, '$1js')
    .replace(/\bjs\b/g, 'javascript')
    .replace(/\bts\b/g, 'typescript')
    .replace(/\bpostgres\b/g, 'postgresql');
  return [...new Set((normalized.match(/[\p{L}\p{N}+#]+/gu) ?? []).filter(word => !genericWords.has(word)))];
}

function feedbackBudget(feedback: string): number | undefined {
  const match = /\b(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)\s*(?:a|per|each|\/|-)\s*(week|wk|day)\b/i.exec(feedback);
  if (!match) return;
  const amount = Number(match[1]);
  const weeklyMinutes = amount * (/^m/i.test(match[2]) ? 1 : 60) * (/^day$/i.test(match[3]) ? 7 : 1);
  if (weeklyMinutes >= 1 && weeklyMinutes <= 168 * 60) return weeklyMinutes;
}

export function studyCapacity(profile: Profile, feedback = ''): { weeklyMinutes: number; sessionMinutes: number } {
  const { weeklyHours, pace } = profile.learningPreferences;
  const relaxed = /\b(overwhelm\w*|slow(?:er)?|gentle|relaxed|lighter|less time|too (?:hard|much|fast))\b/i;
  const accelerated = /\b(accelerated|intensive|faster|aggressive)\b/i;
  const preference = relaxed.test(feedback) || accelerated.test(feedback) ? feedback : pace;
  let utilization = 0.9;
  if (relaxed.test(preference)) utilization = 0.75;
  else if (accelerated.test(preference)) utilization = 1;
  const weeklyMinutes = Math.max(1, Math.floor((feedbackBudget(feedback) ?? weeklyHours * 60) * utilization));
  const sessionMinutes = Math.min(60, Math.max(1, Math.round(weeklyMinutes / 3)));
  return { weeklyMinutes, sessionMinutes };
}

export function requiredNodeIds(nodes: PlanNode[], progress: Progress): Set<string> {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const pending = nodes.filter(node => !node.optional).map(node => node.id);
  const required = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (required.has(id) || completed(progress, id)) continue;
    required.add(id);
    pending.push(...byId.get(id)!.prerequisites);
  }
  return required;
}

export function nodeSummary(node: PlanNode): string {
  return node.summary.split(studyNote, 1)[0];
}

export function pacePlan(
  plan: Plan,
  goal: Goal,
  profile: Profile,
  progress: Progress,
  feedback: string,
  template: Plan | null,
  adapting: boolean,
): Plan {
  const nodes = planNodes(plan);
  const required = requiredNodeIds(nodes, progress);
  const templateById = new Map(planNodes(template).map(node => [node.id, node]));
  const known = new Set(profile.knownSkills.flatMap(topicWords));
  const interests = new Set(profile.interests.flatMap(topicWords));
  const { weeklyMinutes, sessionMinutes } = studyCapacity(profile, feedback);
  const experience = profile.experienceLevel.toLowerCase();
  const handsOn = /\b(projects?|hands.on|labs?|practice|exercises?)\b/i.test(
    [feedback, ...profile.learningPreferences.format].join(' '),
  );
  let remaining = 0;

  const phases = plan.phases.map(phase => ({
    ...phase,
    nodes: phase.nodes.map(node => {
      if (completed(progress, node.id)) return node;
      const topics = topicWords(node.title);
      const familiar = topics.some(word => known.has(word));
      const fullyFamiliar = familiar && topics.every(word => known.has(word));
      const sameSkill = topicWords(node.id).every(word => known.has(word));
      const project = /\b(project|capstone|portfolio|assessment|deployment)\b/i.test(node.title + ' ' + (node.kind ?? ''));
      const templateNode = templateById.get(node.id);
      const baseline = templateNode?.title === node.title ? templateNode.minutes : undefined;
      let minutes = baseline ?? node.minutes;
      if (baseline !== undefined && !project && (fullyFamiliar || (familiar && sameSkill))) {
        const fraction = fullyFamiliar && !/beginner|novice|entry/.test(experience) ? 0.7 : 0.85;
        minutes = Math.max(Math.min(15, baseline), Math.ceil(baseline * fraction));
      }
      if (required.has(node.id)) remaining += minutes;

      const notes = [];
      if (fullyFamiliar && !project) {
        notes.push('Start with a short recall exercise and focus the rest of your time on anything you miss.');
      } else if (familiar) {
        notes.push('Use what you already know to get started, then spend most of the session on the unfamiliar material.');
      }
      if (minutes > sessionMinutes) {
        notes.push('Split this into ' + sessionMinutes + '-minute sessions and end each one with a checkpoint you can pick up next time.');
      }
      if (project && topics.some(word => interests.has(word))) {
        notes.push('Choose an example from a topic you are interested in and keep the deliverable small.');
      }
      if (handsOn) {
        notes.push('Build or modify one small example and save what worked as a reference.');
      }
      if (node.optional && !required.has(node.id)) {
        notes.push('Schedule this after the required work for the week.');
      }
      const summary = nodeSummary(node);
      const guidance = notes.join(' ');
      return { ...node, minutes, summary: guidance && summary.length + studyNote.length + guidance.length <= 2000
        ? summary + studyNote + guidance
        : summary };
    }),
  }));

  const minimumWeeks = Math.ceil(remaining / weeklyMinutes);
  const recommendedWeeks = adapting || !remaining ? minimumWeeks : Math.max(goal.timeframeWeeks, minimumWeeks);
  return { ...plan, phases, recommendedWeeks };
}
