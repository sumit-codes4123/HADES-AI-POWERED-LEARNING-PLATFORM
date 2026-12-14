import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Server } from 'node:http';
import { connect } from '../services/database.ts';
import { startCore } from '../services/core.ts';
import { startAgent } from '../services/agent.ts';
import { startCatalog } from '../services/catalog.ts';
import { nodesOf, validatePlan } from '../services/plans.ts';

const coreDb = connect(undefined);
const catalogDb = connect(undefined);
const token = 'internal-test-token';
const servers: Server[] = [];
const address = (server: Server) => `http://127.0.0.1:${(server.address() as { port: number }).port}`;
let base = '';

before(async () => {
  const catalog = await startCatalog({ port: 0, db: catalogDb, internalToken: token });
  const agent = await startAgent({ port: 0, internalToken: token });
  servers.push(catalog, agent);
  const core = await startCore({ port: 0, db: coreDb, services: { token, catalog: address(catalog), agent: address(agent) } });
  servers.push(core);
  base = address(core) + '/api/v1';
});
after(async () => {
  await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all([coreDb.close(), catalogDb.close()]);
});

async function call(route: string, cookie = '', method = 'GET', data?: object) {
  const response = await fetch(base + route, {
    method, headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: data ? JSON.stringify(data) : undefined,
  });
  return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0] ?? '', data: await response.json() };
}

async function success(route: string, cookie: string, method = 'GET', data?: object) {
  const result = await call(route, cookie, method, data);
  assert.ok(result.status >= 200 && result.status < 300, JSON.stringify(result));
  return result;
}

test('unconfigured external sign-in creates neither account nor session', async () => {
  const result=await call('/auth/external','','POST',{idToken:'forged.token.value'});
  assert.ok([401,503].includes(result.status));
  assert.equal(result.cookie,'');
  assert.equal((await call('/workspace')).status,401);
});

async function waitForJob(id: string, cookie: string) {
  for (let index = 0; index < 45; index += 1) {
    const { data: { job } } = await success(`/jobs/${id}`, cookie);
    if (job.status === 'succeeded' || job.status === 'failed') return job;
    await sleep(160);
  }
  assert.fail('Planning job did not finish');
}

test('Core rejects a cycle and unknown prerequisite', () => {
  const node = { id: 'a', title: 'A', summary: 'Practice A', minutes: 30, prerequisites: ['a'] };
  const plan = { title: 'Sample', source: 'ai', phases: [{ id: 'start', title: 'Start', nodes: [node] }] };
  assert.throws(() => validatePlan(plan));
  node.prerequisites = ['missing'];
  assert.throws(() => validatePlan(plan));
});

test('learner journey across all three services', async () => {
  assert.equal((await call('/workspace')).status, 401);
  const credentials = { name: 'Alex', email: 'alex@example.test', password: 'long-password-dev' };
  const { cookie } = await success('/auth/sign-up', '', 'POST', credentials);
  assert.ok(cookie.startsWith('hades_session='));
  assert.equal((await success('/planning-availability?role=Web%20Developer', cookie)).data.available, true);
  assert.equal((await success('/planning-availability?role=custom-role', cookie)).data.available, false);
  const { data: { job } } = await success('/onboarding', cookie, 'POST', {
    profile: { knownSkills: [], learningPreferences: { weeklyHours: 5 } },
    goal: { title: 'Build my first site', targetRole: 'Full Stack Developer', timeframeWeeks: 12 },
  });
  const second = await success('/auth/sign-up', '', 'POST', { ...credentials, name: 'Robin', email: 'robin@example.test' });
  assert.equal((await call(`/jobs/${job.id}`, second.cookie)).status, 404);
  const generated = await waitForJob(job.id, cookie);
  assert.equal(generated.status, 'succeeded', generated.error);
  const { data: { plan } } = await success('/workspace', cookie);
  assert.equal(plan.source, 'template');
  const nodes = nodesOf(plan);
  const root = nodes.find((node) => !node.prerequisites.length && !node.optional)!;
  const gated = nodes.find((node) => node.prerequisites.length)!;
  assert.ok(root && gated);
  assert.equal((await call(`/nodes/${gated.id}`, cookie, 'PATCH', { status: 'done', planId: plan.id })).status, 409);
  await success(`/nodes/${root.id}`, cookie, 'PATCH', { status: 'done', planId: plan.id });
  await success(`/nodes/${root.id}`, cookie, 'PATCH', { status: 'done', planId: plan.id });
  const child=nodes.find(node=>node.prerequisites.length===1 && node.prerequisites[0]===root.id)!;
  await success(`/nodes/${child.id}`,cookie,'PATCH',{status:'done',planId:plan.id});
  assert.equal((await call(`/nodes/${root.id}`,cookie,'PATCH',{status:'pending',planId:plan.id})).status,409);
  await success(`/nodes/${child.id}`,cookie,'PATCH',{status:'pending',planId:plan.id});
  const { data: { resources } } = await success('/resources', cookie);
  assert.ok(resources.length > 1);
  const gitResources = (await success('/nodes/git/resources', cookie)).data;
  assert.equal(gitResources.reason, 'missing_key');
  assert.ok(gitResources.resources.some((item: any) => item.format === 'video'));
  await Promise.all(resources.slice(0, 2).map((resource: any) =>
    success(`/resource-progress/${resource.id}`, cookie, 'PATCH', { progress: 25, isSaved: true })));
  await success(`/resource-progress/${resources[0].id}`, cookie, 'PATCH', { progress: 100 });
  const updated = await success('/resources', cookie);
  assert.equal(updated.data.resources.find((item: any) => item.id === resources[1].id).progress, 25);
  assert.equal(updated.data.resources.find((item: any) => item.id === resources[0].id).isSaved, true);
  const { data: { messages } } = await success('/chat', cookie, 'POST', { message: 'How do I practice this?', nodeId: root.id });
  assert.equal(messages.at(-1).sender, 'assistant');
  assert.ok(messages.at(-1).content.length);
  const streamed=await fetch(base+'/chat/stream',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({message:'Where are my resources?'})});
  assert.match(streamed.headers.get('content-type')||'',/ndjson/);
  const events=(await streamed.text()).trim().split('\n').map(line=>JSON.parse(line));
  assert.equal(events.at(-1).type,'done');
  assert.equal(events.at(-1).messages.at(-1).sender,'assistant');
  assert.equal((await call('/chat/stream','','POST',{message:'Show my progress'})).status,401);
  assert.deepEqual((await success('/chat',second.cookie)).data.messages,[]);
  const owner=(await coreDb.query('SELECT learner_id,goal_id FROM core.messages LIMIT 1')).rows[0];
  const retained={id:'youtube-video-expired',title:'Saved video title',provider:'YouTube',format:'video',url:'https://www.youtube.com/watch?v=expired'};
  await coreDb.query('INSERT INTO core.resource_progress(learner_id,resource_id,progress,saved,metadata) VALUES($1,$2,40,true,$3)',[owner.learner_id,retained.id,JSON.stringify(retained)]);
  assert.ok((await success('/resources',cookie)).data.resources.some(item=>item.title===retained.title && item.progress===40));
  await success('/resource-progress/'+retained.id,cookie,'PATCH',{progress:50});
  assert.equal((await call('/resource-progress/'+retained.id,second.cookie,'PATCH',{progress:50})).status,404);
  await coreDb.query(`INSERT INTO core.messages(learner_id,goal_id,sender,content,resource_ids)
    SELECT $1,$2,'assistant','history ' || n,'[]'::jsonb FROM generate_series(1,110) n`,[owner.learner_id,owner.goal_id]);
  assert.equal((await success('/chat',cookie)).data.messages.at(-1).content,'history 110');
  await success('/study-sessions', cookie, 'POST', { minutes: 30 });
  let current = await success('/workspace', cookie);
  assert.equal(current.data.stats.minutesStudied, 30);
  assert.equal(current.data.stats.streak, 1);
  assert.equal(current.data.events.filter((event: any) => event.type === 'NODE_STATUS_UPDATED').length, 3);
  await success('/profile', cookie, 'PATCH', { learningPreferences: { weeklyHours: 1 } });
  const { data: recalculation } = await success('/recalculate', cookie, 'POST', { feedback: 'Too much per week' });
  const recalculated = await waitForJob(recalculation.job.id, cookie);
  assert.equal(recalculated.status, 'succeeded', recalculated.error);
  current = await success('/workspace', cookie);
  assert.equal(current.data.plan.version, 2);
  assert.equal(current.data.progress[root.id], 'done');
  assert.ok(current.data.plan.recommendedWeeks > plan.recommendedWeeks);
  const { data: fallback } = await success('/onboarding', cookie, 'POST', {
    profile: {}, goal: { title: 'Build a clock', targetRole: 'Horology Fundamentals', timeframeWeeks: 12 },
  });
  assert.equal((await waitForJob(fallback.job.id, cookie)).status, 'failed');
  const reloaded = await success('/workspace', cookie);
  assert.equal(reloaded.data.plan.id, current.data.plan.id);
  assert.equal((await success('/workspace', second.cookie)).data.plan, null);
  assert.equal((await success('/history', cookie)).data.plans.length, 2);
  const { data: replacement } = await success('/onboarding', cookie, 'POST', {
    profile: { knownSkills: ['HTML', 'CSS', 'JavaScript'], experienceLevel: 'Intermediate' },
    goal: { title: 'Focus on the frontend', targetRole: 'Frontend Developer', timeframeWeeks: 8 },
  });
  const newPlan = await waitForJob(replacement.job.id, cookie);
  assert.equal(newPlan.status, 'succeeded', newPlan.error);
  const { data: history } = await success('/history', cookie);
  assert.equal(history.plans.filter((entry: any) => entry.active).length, 1);
  assert.equal(history.plans.length, 3);
  assert.ok(history.topics.some((topic: any) => topic.node_id === root.id && topic.status === 'done'));
  const goals=(await success('/goals',cookie)).data.goals;
  const oldGoal=goals.find(item=>item.targetRole==='Full Stack Developer');
  const activeGoal=goals.find(item=>item.active);
  assert.equal((await call(`/goals/${oldGoal.id}/activate`,second.cookie,'POST')).status,404);
  const switched=await success(`/goals/${oldGoal.id}/activate`,cookie,'POST');
  assert.equal(switched.data.progress[root.id],'done');
  await success(`/goals/${activeGoal.id}/activate`,cookie,'POST');
  await success('/auth/sign-out', cookie, 'POST');
  assert.equal((await call('/workspace', cookie)).status, 401);
  const signedIn = await success('/auth/sign-in', '', 'POST', credentials);
  assert.equal(signedIn.data.goal.targetRole, 'Frontend Developer');
  assert.deepEqual(signedIn.data.progress, {});
});
