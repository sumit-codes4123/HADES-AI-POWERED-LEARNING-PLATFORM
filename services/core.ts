import { verifyExternal } from './external-auth.ts';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { initializeCore, type Store } from './database.ts';
import { activeLearning, activity, jobView, nodesOf, startWorker, type Services } from './plans.ts';
import { body, type Database, HttpError, internal, serve } from './support.ts';
import { frames, sendFrame } from './chat-stream.mjs';

const scryptAsync = promisify(scrypt);
const week = 7 * 86_400_000;
const day = 86_400_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const notFound = () => new HttpError(404, 'This item is unavailable.');

function inputText(value: unknown, limit: number, required = false): string {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > limit || (required && !value.trim())) {
    throw new HttpError(400, 'Check the length of your input and fill the required fields.');
  }
  return value.trim();
}

function integer(value: unknown, min: number, max: number, label: string): number {
  if (!Number.isInteger(value) || Number(value) < min || Number(value) > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max}.`);
  }
  return Number(value);
}

function list(value: unknown) {
  if (!Array.isArray(value) || value.length > 30) throw new HttpError(400, 'Use a list of up to 30 short entries.');
  return [...new Set(value.map((item) => inputText(item, 100, true)))];
}

function cleanProfile(input: any, current: any) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Enter a valid profile.');
  const profile = { ...current, learningPreferences: { ...current.learningPreferences } };
  for (const key of ['name', 'currentRole', 'targetRole', 'educationLevel', 'experienceLevel', 'bio']) {
    if (key in input) profile[key] = inputText(input[key], key === 'bio' ? 500 : 120, key === 'name');
  }
  for (const key of ['knownSkills', 'interests']) {
    if (key in input) profile[key] = list(input[key]);
  }
  if ('avatar' in input) {
    const avatar = inputText(input.avatar, 1000);
    if (avatar && !/^https:\/\/[^\s]+$/i.test(avatar)) throw new HttpError(400, 'Use an HTTPS avatar URL.');
    profile.avatar = avatar;
  }
  if ('learningPreferences' in input) {
    const prefs = input.learningPreferences;
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) throw new HttpError(400, 'Enter valid preferences.');
    if ('weeklyHours' in prefs) profile.learningPreferences.weeklyHours = integer(prefs.weeklyHours, 1, 80, 'Weekly hours');
    if ('format' in prefs) profile.learningPreferences.format = list(prefs.format);
    if ('pace' in prefs) profile.learningPreferences.pace = inputText(prefs.pace, 50);
    if ('language' in prefs) profile.learningPreferences.language = inputText(prefs.language, 12);
  }
  return profile;
}

async function passwordHash(password: string, salt: string) {
  return (await scryptAsync(password, salt, 64) as Buffer).toString('hex');
}

function cookie(req: IncomingMessage) {
  return req.headers.cookie?.split(';').map((value) => value.trim()).find((value) => value.startsWith('hades_session='))?.slice(14);
}

function setCookie(res: ServerResponse, token: string, secure: boolean) {
  const age = token ? week / 1000 : 0;
  res.setHeader('Set-Cookie', `hades_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`);
}

async function workspace(db: Database, learner: any) {
  const { goal, plan, progress } = await activeLearning(db, learner.id);
  const { rows: events } = await db.query(`SELECT id,type,title,created_at timestamp FROM core.events
    WHERE learner_id=$1 ORDER BY created_at DESC LIMIT 25`, [learner.id]);
  const { rows: studyDays } = await db.query(`SELECT (created_at AT TIME ZONE 'UTC')::date::text date,
    sum(minutes)::int minutes FROM core.study_sessions WHERE learner_id=$1 GROUP BY 1`, [learner.id]);
  const minutesByDay = new Map(studyDays.map((row) => [row.date, row.minutes]));
  const utcDate = (offset: number) => new Date(Date.now() - offset * day).toISOString().slice(0, 10);
  const minutesStudied = studyDays.reduce((sum, row) => sum + row.minutes, 0);
  const weeklyMinutes = Array.from({ length: 7 }, (_, n) => minutesByDay.get(utcDate(n)) ?? 0).reduce((a, b) => a + b, 0);
  let offset = minutesByDay.has(utcDate(0)) ? 0 : 1;
  let streak = 0;
  while (minutesByDay.has(utcDate(offset++))) streak += 1;
  const { rows: [job] } = await db.query('SELECT id,status,error FROM core.jobs WHERE learner_id=$1 ORDER BY created_at DESC LIMIT 1', [learner.id]);
  let adaptation = null;
  if (plan && plan.version > 1) {
    const { rows } = await db.query('SELECT 1 FROM core.adaptation_seen WHERE learner_id=$1 AND plan_id=$2', [learner.id, plan.id]);
    adaptation = {
      visible: !rows.length, title: 'Your plan was recalculated',
      message: plan.recommendedWeeks
        ? `Estimated time remaining: ${plan.recommendedWeeks} ${plan.recommendedWeeks === 1 ? 'week' : 'weeks'}. Completed topics were kept.`
        : 'All required topics are complete.',
    };
  }
  return { profile: learner.profile, goal, plan, progress, events, stats: { minutesStudied, weeklyMinutes, streak }, job: jobView(job), adaptation };
}

export async function startCore({ port, db, services, secureCookies = false }: {
  port: number; db: Store; services: Services; secureCookies?: boolean;
}) {
  await initializeCore(db);
  const stop = startWorker(db, services);
  const activeChats = new Set<string>();
  const recentAuth = new Map<string, { count: number; until: number }>();
  const catalog = <T = any>(route: string) => internal<T>(services.catalog, route, services.token);
  const server = await serve(port, async (req, url, res) => {
    const { pathname } = url;
    const method = req.method;
    if (method === 'GET' && pathname === '/health') {
      await db.query('SELECT 1');
      return { status: 'ok' };
    }
    if (!pathname.startsWith('/api/v1/')) throw notFound();
    const route = pathname.slice(7);
    if (method === 'POST' && ['/auth/sign-in', '/auth/sign-up', '/auth/external'].includes(route)) return auth(req, res, route);
    const token = cookie(req);
    if (method === 'POST' && route === '/auth/sign-out') {
      if (token) await db.query('DELETE FROM core.sessions WHERE token_hash=$1', [digest(token)]);
      setCookie(res, '', secureCookies);
      return { ok: true };
    }
    const { rows: [learner] } = token ? await db.query(
      `SELECT l.* FROM core.sessions s JOIN core.learners l ON l.id=s.learner_id
       WHERE s.token_hash=$1 AND s.expires_at>now()`, [digest(token)],
    ) : { rows: [] };
    if (!learner) throw new HttpError(401, 'Sign in to continue.');
    const id = learner.id;

    if (method === 'GET' && route === '/planning-availability') {
      const role = inputText(url.searchParams.get('role'), 120, true);
      const { template } = await catalog('/template?goal=' + encodeURIComponent(role));
      if (template) return { available: true, maxWeeks:104 };
      const agent = await internal<{ customPlanning: boolean; maxWeeks?: number }>(services.agent, '/capabilities', services.token);
      return { available: agent.customPlanning, maxWeeks:agent.maxWeeks || 104 };
    }
    if (method === 'GET' && route === '/workspace') return workspace(db, learner);
    if(method==='GET' && route==='/goals') {
      const {rows:goals}=await db.query('SELECT id,data,active FROM core.goals WHERE learner_id=$1 ORDER BY created_at DESC',[id]);
      return {goals:goals.map(row=>({id:row.id,...row.data,active:row.active}))};
    }
    const activateGoal=/^\/goals\/([a-f0-9-]+)\/activate$/.exec(route)?.[1];
    if(method==='POST' && activateGoal && uuid.test(activateGoal)) {
      const updated=await db.transaction(async tx=>{
        const {rows:[current]}=await tx.query('SELECT * FROM core.learners WHERE id=$1 FOR UPDATE',[id]);
        const {rows:[goal]}=await tx.query('SELECT id,data FROM core.goals WHERE id=$1 AND learner_id=$2',[activateGoal,id]);
        if(!goal)throw notFound();
        const {rows:jobs}=await tx.query("SELECT id FROM core.jobs WHERE learner_id=$1 AND status IN ('queued','running')",[id]);
        if(jobs.length)throw new HttpError(409,'Wait for roadmap generation before switching courses.');
        await tx.query('UPDATE core.goals SET active=false WHERE learner_id=$1 AND active',[id]);
        await tx.query('UPDATE core.goals SET active=true WHERE id=$1',[activateGoal]);
        const profile={...current.profile,targetRole:goal.data.targetRole};
        await tx.query('UPDATE core.learners SET profile=$1,revision=revision+1 WHERE id=$2',[JSON.stringify(profile),id]);
        return {...current,profile};
      });
      return workspace(db,updated);
    }
    if (method === 'PATCH' && route === '/profile') {
      const changes = await body(req);
      const updated = await db.transaction(async (tx) => {
        const { rows: [current] } = await tx.query('SELECT * FROM core.learners WHERE id=$1 FOR UPDATE', [id]);
        const profile = cleanProfile(changes, current.profile);
        // The goal wizard is the only way to change the active target or registered email.
        profile.targetRole = current.profile.targetRole;
        await tx.query('UPDATE core.learners SET profile=$1,revision=revision+1 WHERE id=$2', [JSON.stringify(profile), id]);
        await activity(tx, id, 'PROFILE_UPDATED', 'Learner profile updated');
        return { ...current, profile };
      });
      return workspace(db, updated);
    }
    if (method === 'POST' && ['/onboarding', '/recalculate'].includes(route)) {
      const request = await body(req);
      const job = await db.transaction(async (tx) => {
        const { rows: [current] } = await tx.query('SELECT * FROM core.learners WHERE id=$1 FOR UPDATE', [id]);
        const { rows: [activeJob] } = await tx.query(
          "SELECT id,status FROM core.jobs WHERE learner_id=$1 AND status IN ('queued','running')", [id],
        );
        if (activeJob) return activeJob;
        let profile = current.profile;
        const previous = await activeLearning(tx, id);
        let goal = previous.goal;
        if (route === '/onboarding') {
          const targetRole = inputText(request.goal?.targetRole, 120, true);
          goal = {
            id: randomUUID(), targetRole, title: inputText(request.goal?.title, 150) || targetRole,
            timeframeWeeks: integer(request.goal?.timeframeWeeks, 1, 104, 'Timeframe'),
          };
          profile = cleanProfile(request.profile, current.profile);
        }
        if (!goal) throw new HttpError(409, 'Create a learning goal first.');
        const payload = {
          revision: String(current.revision), goal, profile: { ...profile, targetRole: goal.targetRole },
          previousPlan: route === '/recalculate' ? previous.plan : undefined,
          progress: route === '/recalculate' ? previous.progress : {},
          feedback: inputText(request.feedback, 1000),
          updateProfile: route === '/onboarding',
        };
        const { rows: [job] } = await tx.query(
          'INSERT INTO core.jobs(id,learner_id,payload) VALUES($1,$2,$3) RETURNING id,status', [randomUUID(), id, JSON.stringify(payload)],
        );
        return job;
      });
      res.statusCode = 202;
      return { job: jobView(job) };
    }
    const jobId = /^\/jobs\/([^/]+)$/.exec(route)?.[1];
    if (method === 'GET' && jobId && uuid.test(jobId)) {
      const { rows: [job] } = await db.query('SELECT id,status,error FROM core.jobs WHERE id=$1 AND learner_id=$2', [jobId, id]);
      if (!job) throw notFound();
      return { job: jobView(job) };
    }
    const nodeId = /^\/nodes\/([\w-]+)$/.exec(route)?.[1];
    if (method === 'PATCH' && nodeId) {
      const { status, planId } = await body(req);
      if (!['pending', 'learning', 'done', 'skip'].includes(status)) throw new HttpError(400, 'Choose a valid topic status.');
      await db.transaction(async (tx) => {
        await tx.query('SELECT id FROM core.learners WHERE id=$1 FOR UPDATE', [id]);
        const { goal, plan, progress } = await activeLearning(tx, id);
        if (!goal || !plan || plan.id !== planId) throw new HttpError(409, 'Your roadmap changed. Refresh it and try again.');
        const nodes = nodesOf(plan);
        const node = nodes.find((item) => item.id === nodeId);
        if (!node) throw notFound();
        if ((progress[nodeId] || 'pending') === status) return;
        const byId = new Map(nodes.map((item) => [item.id, item]));
        if (['learning', 'done'].includes(status) && node.prerequisites.some((p) => {
          const prerequisite = byId.get(p)!;
          return !prerequisite.covered && progress[p] !== 'done' && !(prerequisite.optional && progress[p] === 'skip');
        })) throw new HttpError(409, 'Finish the required prerequisites first.');
        if(!node.covered && status!=='done' && !(node.optional && status==='skip')) {
          const descendants=new Set([nodeId]);
          let changed=true;
          while(changed){changed=false;for(const item of nodes)if(!descendants.has(item.id)&&item.prerequisites.some(p=>descendants.has(p))){descendants.add(item.id);changed=true;}}
          if(nodes.some(item=>item.id!==nodeId && descendants.has(item.id) && !item.covered && ['learning','done'].includes(progress[item.id])))
            throw new HttpError(409,'Reset dependent topics before changing this prerequisite.');
        }
        await tx.query(`INSERT INTO core.node_progress(goal_id,node_id,status) VALUES($1,$2,$3)
          ON CONFLICT(goal_id,node_id) DO UPDATE SET status=EXCLUDED.status`, [goal.id, nodeId, status]);
        await tx.query('UPDATE core.learners SET revision=revision+1 WHERE id=$1', [id]);
        await activity(tx, id, 'NODE_STATUS_UPDATED', `${node.title}: ${status}`);
      });
      return workspace(db, learner);
    }
    const resourceNode = /^\/nodes\/([\w-]+)\/resources$/.exec(route)?.[1];
    if (method === 'GET' && (route === '/resources' || resourceNode)) {
      const { plan } = await activeLearning(db, id);
      const node = nodesOf(plan).find((item) => item.id === resourceNode);
      if (resourceNode && !node) throw notFound();
      return getResources(learner, node?.title, node?.summary);
    }
    const resourceId = /^\/resource-progress\/([\w:-]{1,150})$/.exec(route)?.[1];
    if (method === 'PATCH' && resourceId) {
      const request = await body(req);
      const progress = 'progress' in request ? integer(request.progress, 0, 100, 'Progress') : null;
      const saved = request.isSaved ?? null;
      if ((saved !== null && typeof saved !== 'boolean') || (progress === null && saved === null)) {
        throw new HttpError(400, 'Send a course progress or bookmark change.');
      }
      const {rows:[owned]}=await db.query('SELECT metadata FROM core.resource_progress WHERE learner_id=$1 AND resource_id=$2',[id,resourceId]);
      const { resource:currentResource } = await catalog(`/resource?id=${encodeURIComponent(resourceId)}`).catch(()=>({resource:null}));
      const resource=currentResource || owned?.metadata || (owned ? {id:resourceId,title:'Saved learning resource',provider:'Saved resource',format:'article',url:''}:null);
      if (!resource) throw notFound();
      const { rows: [row] } = await db.transaction(async (tx) => {
        await tx.query('SELECT id FROM core.learners WHERE id=$1 FOR UPDATE', [id]);
        const { rows: [before] } = await tx.query('SELECT progress,saved FROM core.resource_progress WHERE learner_id=$1 AND resource_id=$2', [id, resourceId]);
        const change = await tx.query(`INSERT INTO core.resource_progress(learner_id,resource_id,progress,saved,metadata)
          VALUES ($1,$2,COALESCE($3,0),COALESCE($4,false),$5) ON CONFLICT(learner_id,resource_id)
          DO UPDATE SET progress=COALESCE($3,core.resource_progress.progress),
          saved=COALESCE($4,core.resource_progress.saved),metadata=EXCLUDED.metadata RETURNING progress,saved`, [id, resourceId, progress, saved,JSON.stringify(resource)]);
        if (progress === 100 && before?.progress !== 100) await activity(tx, id, 'RESOURCE_COMPLETED', resource.title);
        return change;
      });
      return { progress: row.progress, isSaved: row.saved };
    }
    if (method === 'POST' && route === '/study-sessions') {
      const minutes = integer((await body(req)).minutes, 1, 720, 'Study minutes');
      await db.transaction(async (tx) => {
        await tx.query('INSERT INTO core.study_sessions(id,learner_id,minutes) VALUES($1,$2,$3)', [randomUUID(), id, minutes]);
        await activity(tx, id, 'STUDY_LOGGED', `Logged ${minutes} minutes of study`);
      });
      return workspace(db, learner);
    }
    if (method === 'PATCH' && route === '/adaptation/dismiss') {
      const { plan } = await activeLearning(db, id);
      if (plan) await db.query('INSERT INTO core.adaptation_seen(learner_id,plan_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [id, plan.id]);
      return workspace(db, learner);
    }
    if (method === 'GET' && route === '/history') {
      const { rows } = await db.query(`SELECT g.id,g.data goal,g.active,p.version,p.data plan,p.created_at
        FROM core.goals g JOIN core.plans p ON p.goal_id=g.id WHERE g.learner_id=$1 ORDER BY p.created_at`, [id]);
      const { rows: topics } = await db.query(`SELECT np.goal_id,np.node_id,np.status FROM core.node_progress np
        JOIN core.goals g ON g.id=np.goal_id WHERE g.learner_id=$1`, [id]);
      const { rows: resources } = await db.query('SELECT resource_id,progress,saved FROM core.resource_progress WHERE learner_id=$1', [id]);
      const { rows: sessions } = await db.query('SELECT minutes,created_at FROM core.study_sessions WHERE learner_id=$1', [id]);
      const { rows: messages } = await db.query('SELECT goal_id,sender,content,created_at FROM core.messages WHERE learner_id=$1 ORDER BY id', [id]);
      return { profile: learner.profile, plans: rows, topics, resources, sessions, messages, exportedAt: new Date().toISOString() };
    }
    if (['/chat','/chat/stream'].includes(route) && ['GET', 'POST'].includes(method || '')) {
      const { goal, plan, progress } = await activeLearning(db, id);
      if (method === 'GET') return { messages: await chatHistory(id, goal?.id) };
      if (!plan || !goal) throw new HttpError(409, 'Create a learning plan before asking the Coach.');
      const request = await body(req);
      const message = inputText(request.message, 2500, true);
      const node = nodesOf(plan).find((item) => item.id === request.nodeId);
      if (request.nodeId && !node) throw notFound();
      if (activeChats.has(id)) throw new HttpError(409, 'Wait for the current reply.');
      activeChats.add(id);
      try {
        const history = await chatHistory(id, goal.id, 12, false);
        // Coach reads already-discovered resources. Chat never spends YouTube search quota.
        const base = await getResources(learner);
        const keywords = new Set((node?.title || message).toLowerCase().split(/\W+/).filter(Boolean));
        const relevance = item => Number(item.isSaved) + item.title.toLowerCase().split(/\W+/).filter(word => keywords.has(word)).length;
        const resources = base.resources.sort((a,b) => relevance(b) - relevance(a)).slice(0, 10);
        const { name, knownSkills, experienceLevel, learningPreferences } = learner.profile;
        const controller = new AbortController();
        res.once('close', () => controller.abort());
        const payload = {
          message, profile: { name, knownSkills, experienceLevel, learningPreferences }, goal, plan, node, progress, history, resources,
        };
        let answer;
        if (route === '/chat/stream') {
          const response = await fetch(new URL('/coach/stream',services.agent),{
            method:'POST',headers:{Authorization:`Bearer ${services.token}`,'Content-Type':'application/json'},
            body:JSON.stringify(payload),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(9*60_000)])
          });
          for await (const frame of frames(response)) {
            if (frame.type==='text') sendFrame(res,frame);
            if (frame.type==='done') answer=frame.answer;
            if (frame.type==='error') throw new HttpError(503,frame.message);
          }
          if (!answer) throw new HttpError(503,'The reply was interrupted. Please retry.');
        } else answer = await internal(services.agent, '/coach', services.token, payload, controller.signal);
        const reply = inputText(answer.reply, 12000, true);
        const resourceIds = Array.isArray(answer.resourceIds)
          ? resources.filter((item) => answer.resourceIds.includes(item.id)).map((item) => item.id).slice(0, 5) : [];
        await db.query(`INSERT INTO core.messages(learner_id,goal_id,sender,content,resource_ids)
          VALUES($1,$2,'user',$3,'[]'),($1,$2,'assistant',$4,$5)`, [id, goal.id, message, reply, JSON.stringify(resourceIds)]);
        const messages = await chatHistory(id, goal.id);
        if (route === '/chat/stream') {sendFrame(res,{type:'done',messages});res.end();return;}
        return { messages };
      } finally {
        activeChats.delete(id);
      }
    }
    throw notFound();
  });
  server.once('close', stop);
  return server;

  async function getResources(learner: any, topic?: string, summary?: string) {
    const params = new URLSearchParams();
    if (topic) {
      params.set('topic', topic);
      if (summary) params.set('outcome', summary.split('\n\nStudy plan:')[0]);
      params.set('level', learner.profile.experienceLevel || 'beginner');
      params.set('language', learner.profile.learningPreferences.language || 'en');
    }
    const [result, { rows }] = await Promise.all([
      catalog(`/resources?${params}`).catch(() => ({ resources: [], status: 'unavailable' })),
      db.query('SELECT resource_id,progress,saved,metadata FROM core.resource_progress WHERE learner_id=$1', [learner.id]),
    ]);
    const progress = new Map(rows.map((row) => [row.resource_id, row]));
    const resources = [...result.resources];
    if (!topic) {
      const displayedIds = new Set(resources.map((resource) => resource.id));
      const extras = rows.filter((row) => !displayedIds.has(row.resource_id));
      const results = await Promise.all(extras.map((row) =>
        catalog(`/resource?id=${encodeURIComponent(row.resource_id)}`).catch(() => ({ resource: null })),
      ));
      resources.push(...results.flatMap(({ resource },i) => {
        const item=resource || extras[i].metadata || {id:extras[i].resource_id,title:'Saved learning resource (metadata unavailable)',provider:'Saved resource',format:'article',url:''};
        return [item];
      }));
    }
    return {
      status: result.status, reason: result.reason,
      resources: resources.map((item) => ({ ...item, isSaved: progress.get(item.id)?.saved ?? false, progress: progress.get(item.id)?.progress ?? 0 })),
    };
  }

  async function chatHistory(learnerId: string, goalId?: string, limit = 60, links = true) {
    if (!goalId) return [];
    const { rows } = await db.query(`SELECT id::text,sender,content,created_at timestamp,resource_ids
      FROM core.messages WHERE learner_id=$1 AND goal_id=$2 ORDER BY core.messages.id DESC LIMIT $3`, [learnerId, goalId, limit]);
    const resourceMap = new Map();
    if (links) {
      const ids = [...new Set<string>(rows.flatMap((row) => row.resource_ids))];
      await Promise.all(ids.map(async (id) => {
        const { resource } = await catalog(`/resource?id=${encodeURIComponent(id)}`).catch(() => ({ resource: null }));
        if (resource) resourceMap.set(id, { id, title: resource.title, url: resource.url });
      }));
    }
    return rows.reverse().map(({ resource_ids, ...row }) => ({
      ...row, resources: resource_ids.flatMap((id: string) => resourceMap.has(id) ? [resourceMap.get(id)] : []),
    }));
  }

  async function auth(req: IncomingMessage, res: ServerResponse, route: string) {
    const request = await body(req);
    if (route === '/auth/external') {
      const key = 'external:' + (req.socket.remoteAddress || '');
      const now = Date.now();
      const old = recentAuth.get(key);
      const rate = old && old.until > now ? old : {count:0,until:now+10*60_000};
      recentAuth.set(key, rate);
      if (++rate.count > 30) throw new HttpError(429, 'Too many attempts. Wait a few minutes and try again.');
    }
    const external = route === '/auth/external' ? await verifyExternal(request.idToken) : null;
    const email = external ? external.email || 'phone-'+digest(external.uid)+'@identity.hades.invalid' : inputText(request.email, 255, true).toLowerCase();
    const password = external ? '' : inputText(request.password, 128, true);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Use a valid email address.');
    const now = Date.now();
    for (const [key, value] of recentAuth) if (value.until < now) recentAuth.delete(key);
    const address = req.socket.remoteAddress || '';
    for (const [key, max] of [[address, 120], [`${address}:${email}`, 12]] as const) {
      const rate = recentAuth.get(key) || { count: 0, until: now + 10 * 60_000 };
      if (++rate.count > max) throw new HttpError(429, 'Too many attempts. Wait a few minutes and try again.');
      recentAuth.set(key, rate);
    }
    let learner;
    if (external) {
      learner = await db.transaction(async tx => {
        const {rows:[mapped]} = await tx.query('SELECT l.id,l.profile FROM core.auth_identities a JOIN core.learners l ON l.id=a.learner_id WHERE a.provider_uid=$1',[external.uid]);
        if(mapped) return mapped;
        const profile = {name:external.name,email:external.email,phone:external.phone,currentRole:'',targetRole:'',educationLevel:'',experienceLevel:'Beginner',interests:[],knownSkills:[],learningPreferences:{weeklyHours:5,format:[],pace:'Steady'}};
        const salt=randomBytes(16).toString('hex');
        await tx.query('INSERT INTO core.learners(id,email,password_hash,profile) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING',
          [randomUUID(),email,salt+':'+await passwordHash(randomBytes(32).toString('hex'),salt),JSON.stringify(profile)]);
        const {rows:[account]}=await tx.query('SELECT id,profile FROM core.learners WHERE email=$1',[email]);
        await tx.query('INSERT INTO core.auth_identities VALUES($1,$2) ON CONFLICT(provider_uid) DO NOTHING',[external.uid,account.id]);
        return account;
      });
    } else if (route === '/auth/sign-up') {
      const name = inputText(request.name, 120, true);
      if (password.length < 8) throw new HttpError(400, 'Choose a password with at least 8 characters.');
      const salt = randomBytes(16).toString('hex');
      const profile = {
        name, email, currentRole: '', targetRole: '', educationLevel: '', experienceLevel: 'Beginner',
        interests: [], knownSkills: [], learningPreferences: { weeklyHours: 5, format: [], pace: 'Steady' },
      };
      const { rows: [created] } = await db.query(`INSERT INTO core.learners(id,email,password_hash,profile)
        VALUES($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING RETURNING id,profile`,
      [randomUUID(), email, `${salt}:${await passwordHash(password, salt)}`, JSON.stringify(profile)]);
      if (!created) throw new HttpError(409, 'This email already has an account. Sign in instead.');
      learner = created;
      res.statusCode = 201;
    } else {
      const { rows: [stored] } = await db.query('SELECT id,profile,password_hash FROM core.learners WHERE email=$1', [email]);
      const [salt, hash] = stored?.password_hash.split(':') ?? ['0000000000000000', '0'.repeat(128)];
      const supplied = Buffer.from(await passwordHash(password, salt), 'hex');
      if (!timingSafeEqual(supplied, Buffer.from(hash, 'hex')) || !stored) throw new HttpError(401, 'Check your email and password.');
      learner = stored;
    }
    const token = randomBytes(32).toString('base64url');
    const previous = cookie(req);
    await db.transaction(async (tx) => {
      if (previous) await tx.query('DELETE FROM core.sessions WHERE token_hash=$1', [digest(previous)]);
      await tx.query('DELETE FROM core.sessions WHERE learner_id=$1 AND expires_at<now()', [learner.id]);
      await tx.query('INSERT INTO core.sessions(token_hash,learner_id,expires_at) VALUES($1,$2,$3)',
        [digest(token), learner.id, new Date(now + week).toISOString()]);
    });
    setCookie(res, token, secureCookies);
    return workspace(db, learner);
  }
}

