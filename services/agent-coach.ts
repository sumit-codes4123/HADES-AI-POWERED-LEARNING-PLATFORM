import {
  completed, entries, planNodes, readGoal, readNode, readPlan, readProfile, readProgress, readResource,
  record, requiredText, type PlanNode, type Resource,
} from './agent-contract.ts';
import { nodeSummary, requiredNodeIds, studyCapacity, topicWords } from './agent-plan.ts';

export type CoachReply = { reply: string; resourceIds: string[] };

export function readCoachRequest(value: Record<string, unknown>) {
  const history = entries(value.history, 'history').slice(-12).map(value => {
    const turn = record(value, 'history turn');
    return {
      sender: requiredText(turn.sender, 'history sender'),
      content: requiredText(turn.content, 'history content'),
    };
  });
  const plan = value.plan === null ? null : readPlan(value.plan, 'plan');
  const contextNode = value.node == null ? undefined : record(value.node, 'node');
  const node = contextNode ? planNodes(plan).find(item => item.id === contextNode.id) ?? readNode(contextNode, 'node') : undefined;
  return {
    message: requiredText(value.message, 'message'),
    profile: readProfile(value.profile),
    goal: readGoal(value.goal),
    plan,
    node,
    progress: readProgress(value.progress),
    history,
    resources: entries(value.resources, 'resources').map(readResource),
  };
}

export type CoachRequest = ReturnType<typeof readCoachRequest>;

function overlap(words: Set<string>, input: string): number {
  return topicWords(input).filter(word => words.has(word)).length;
}

function rankResources(resources: Resource[], node: PlanNode | undefined, query: string, formats: string[]): string[] {
  const topic = new Set(topicWords(node?.title ?? query));
  const search = new Set(topicWords(query));
  const preferred = new Set(formats.flatMap(topicWords));
  const ranked = resources.map(resource => {
    const metadata = [resource.title, ...(resource.tags ?? []), resource.description ?? ''].join(' ');
    const relevance = 3 * overlap(topic, resource.title) + overlap(topic, metadata) + overlap(search, resource.title);
    const linked = node && resource.nodeId === node.id ? 10 : 0;
    const formatMatch = overlap(preferred, [resource.format, resource.type].join(' ')) ? 1 : 0;
    const score = relevance + linked;
    return { id: resource.id, score: score > 0 ? score + formatMatch : 0 };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
  return [...new Set(ranked.map(item => item.id))].slice(0, 3);
}

export function fallbackCoach(input: CoachRequest): CoachReply {
  const { message, profile, goal, plan, history, progress, resources } = input;
  const nodes = planNodes(plan);
  const byId = new Map(nodes.map(node => [node.id, node]));
  const isDone = (id: string) => completed(progress, id);
  const required = requiredNodeIds(nodes, progress);
  const ready = nodes.filter(node => !isDone(node.id) && node.prerequisites.every(isDone));
  const actionable = ready.find(node => required.has(node.id) && /^(?:learning|in[\s_-]*progress)$/i.test(progress[node.id] ?? ''))
    ?? ready.find(node => required.has(node.id))
    ?? ready[0];

  const query = message.trim();
  const previousQuestion = history.findLast(turn => /^(user|learner|human)$/i.test(turn.sender))?.content;
  const relevantText = previousQuestion && /^(what about (?:that|it)|why|how so|can you elaborate|more detail)[\s?!.]*$/i.test(query)
    ? previousQuestion : query;
  const asksNext = /\b(next|where should i start|what should i (?:do|learn))\b/i.test(relevantText);
  const asksPace = /\b(pace|pacing|schedule|time|hours?|weeks?|workload|overwhelm\w*|behind)\b/i.test(relevantText);
  const asksResources = /\b(resources?|courses?|tutorials?|links?|videos?|docs|documentation)\b/i.test(relevantText);
  const asksExplanation = /\b(explain|understand|what is|how does|why)\b/i.test(relevantText);
  const words = new Set(topicWords(relevantText));
  const ranked = nodes.map(node => ({ node, score: overlap(words, node.title) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);
  const named = ranked[0] && ranked[0].score > (ranked[1]?.score ?? 0) ? ranked[0].node : undefined;
  const node = named ?? (asksNext ? actionable : input.node ?? actionable);
  const { weeklyMinutes, sessionMinutes } = studyCapacity(profile);

  if (asksPace && nodes.length && !required.size) {
    return { reply: 'You’ve finished the required work for ' + goal.targetRole + '. Use your next session to review what you built or choose an optional topic.', resourceIds: [] };
  }
  if (asksPace && required.size) {
    const minutes = nodes.reduce((total, item) => total + (required.has(item.id) ? item.minutes : 0), 0);
    const weeks = Math.ceil(minutes / weeklyMinutes);
    let reply = 'Your remaining required work is about ' + minutes + ' minutes. At ' + weeklyMinutes
      + ' study minutes per week, budget ' + weeks + (weeks === 1 ? ' week.' : ' weeks.');
    if (actionable) reply += ' Start with ' + Math.min(actionable.minutes, sessionMinutes) + ' minutes on “' + actionable.title + '.”';
    return { reply, resourceIds: [] };
  }

  const missing = node?.prerequisites.filter(id => !isDone(id)).map(id => byId.get(id)?.title)
    .filter((title): title is string => title !== undefined) ?? [];
  if (node && missing.length && !isDone(node.id)) {
    const next = actionable && actionable.id !== node.id ? ' A step you can start now is “' + actionable.title + '.”' : '';
    return { reply: 'Before starting “' + node.title + ',” finish ' + missing.map(title => '“' + title + '”').join(', ') + '.' + next, resourceIds: [] };
  }

  if (node && /\bprerequisites?\b/i.test(relevantText)) {
    const titles = node.prerequisites.map(id => byId.get(id)?.title).filter(Boolean);
    const reply = titles.length ? 'The prerequisites for “' + node.title + '” are ' + titles.join(', ') + '.'
      : '“' + node.title + '” is a starting topic with no required prerequisites.';
    return { reply, resourceIds: [] };
  }

  const resourceIds = rankResources(resources, node, relevantText, profile.learningPreferences.format);
  if (asksResources) {
    const topic = node ? '“' + node.title + '”' : 'your question';
    const reply = resourceIds.length
      ? 'Start with the first suggested resource for ' + topic + '. Work through one example, then try it again from memory.'
      : 'The supplied resources don’t cover ' + topic + ' closely. ' + (node ? nodeSummary(node) : 'Name the specific topic or skill you want to practice.');
    return { reply, resourceIds };
  }
  if (node) {
    const summary = nodeSummary(node);
    if (asksExplanation || isDone(node.id)) {
      return { reply: 'For “' + node.title + ',” the plan focuses on this task. ' + summary + ' Which part would you like to work through?', resourceIds };
    }
    const minutes = Math.min(node.minutes, sessionMinutes);
    return { reply: 'Spend ' + minutes + ' minutes on “' + node.title + '.” ' + summary + ' End by writing down what you can do independently and one question to revisit.', resourceIds };
  }
  const reply = nodes.length
    ? 'You’ve completed the roadmap for ' + goal.targetRole + '. Revisit one finished task and try it independently as a skills check.'
    : 'What skill would you like to practice for ' + goal.targetRole + '? Name the topic and how much time you have for your next session.';
  return { reply, resourceIds: [] };
}
