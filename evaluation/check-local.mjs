import { readFileSync } from 'node:fs';

const suite = JSON.parse(readFileSync(new URL('./hades-20-cases.json', import.meta.url)));
const results = readFileSync(new URL('./qwen3-local-results.jsonl', import.meta.url), 'utf8')
  .trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const slug = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function checkRoadmap(plan) {
  if (!nonempty(plan?.title) || !Array.isArray(plan.phases) || plan.phases.length < 2 || plan.phases.length > 6) {
    throw new Error('Invalid roadmap title or phases');
  }
  const seen = new Set();
  for (const phase of plan.phases) {
    if (!slug(phase?.id) || !nonempty(phase.title) || !Array.isArray(phase.nodes) || !phase.nodes.length) {
      throw new Error('Invalid roadmap phase');
    }
    for (const node of phase.nodes) {
      if (!slug(node?.id) || seen.has(node.id) || !nonempty(node.title) || !nonempty(node.summary)
        || !Number.isInteger(node.minutes) || node.minutes < 1 || node.minutes > 1200
        || typeof node.optional !== 'boolean' || !['topic', 'project', 'assessment'].includes(node.kind)) {
        throw new Error('Invalid or duplicate node');
      }
      if (!Array.isArray(node.prerequisites) || !node.prerequisites.every(id => seen.has(id))) {
        throw new Error('Unknown, cyclic, or forward prerequisite');
      }
      seen.add(node.id);
    }
  }
  if (seen.size > 24) throw new Error('More than 24 nodes');
}

for (const result of results) {
  const test = suite.cases.find(item => item.id === result.id);
  const content = result.message.content;
  try {
    const data = JSON.parse(content);
    if (/https?:\/\//i.test(content)) throw new Error('Unexpected URL');
    if (test.kind === 'roadmap') {
      checkRoadmap(data);
    } else {
      if (!nonempty(data?.reply) || !Array.isArray(data.resourceIds) || data.resourceIds.length > 3
        || Object.keys(data).some(key => !['reply', 'resourceIds'].includes(key))) {
        throw new Error('Invalid coach response shape');
      }
      const allowed = new Set((test.input.resources ?? []).map(resource => resource.id));
      if (!data.resourceIds.every(id => allowed.has(id))) throw new Error('Unknown resource ID');
    }
    console.log(result.repeat, result.id, 'STRUCTURE_OK', process.argv.includes('--details') ? content : '');
  } catch (error) {
    console.log(result.repeat, result.id, 'FAIL', error.message, content.slice(0, 120));
  }
}
