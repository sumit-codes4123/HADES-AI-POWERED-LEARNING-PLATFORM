import { localPlan, localCoach } from '../services/local-model.mjs';
import { writeFile } from 'node:fs/promises';
const config = { ollamaUrl: process.env.OLLAMA_URL || 'http://127.0.0.1:11434' };
const report = [];
for (const role of ['Museum Collections Assistant','Data Engineer']) {
  const goal = { targetRole:role, title:'Become a ' + role, timeframeWeeks:2 };
  const profile = { experienceLevel:'Beginner',knownSkills:[],learningPreferences:{weeklyHours:1} };
  const plan = await localPlan(config,{goal,profile},value => value);
  const nodes = plan.phases.flatMap(p => p.nodes);
  const replies = [];
  for (const message of role === 'Data Engineer' ? ['Explain LEFT JOIN with a small example that includes an unmatched row.'] : ['Where do I mark this topic complete?', 'What topic have I already completed?']) {
    replies.push(await localCoach(config,{goal,profile,plan,node:nodes[1],progress:{[nodes[0].id]:'done'},resources:[],history:[],message}));
  }
  report.push({role,plan,replies});
  await writeFile(new URL('./local-workflow-results.json',import.meta.url),JSON.stringify(report,null,2));
  console.log(role,nodes.map(n=>n.title),replies);
}
