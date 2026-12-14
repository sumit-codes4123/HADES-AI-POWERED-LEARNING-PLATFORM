import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { connect } from '../services/database.ts';
import { startAgent } from '../services/agent.ts';
import { startCatalog } from '../services/catalog.ts';
import { internal } from '../services/support.ts';

const address = (server: Server) => `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const token = 'test-services';

test('custom goal uses structured model output and topic search returns provider IDs', async (t) => {
  const realFetch = fetch;
  let modelCalls = 0;
  let searchCalls = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.hostname === 'api.openai.com') {
      modelCalls++;
      const payload = JSON.parse(String(options?.body));
      assert.equal(payload.store, false);
      assert.equal(payload.text.format.strict, true);
      const data = { title: 'Horology Fundamentals', phases: [{ id: 'start', title: 'Foundations', nodes: [
        { id: 'gears', title: 'Gear ratios', summary: 'Calculate ratios in a simple clock train.', minutes: 60, prerequisites: [], optional: false, kind: 'topic' },
      ] }] };
      return Response.json({ status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(data) }] }] });
    }
    if (url.hostname === 'www.googleapis.com' || url.hostname === 'youtube.googleapis.com') {
      const snippet = { title: 'Gear ratios explained', description: 'Gear ratios tutorial for beginners', channelTitle: 'Example Learning' };
      if (url.pathname.endsWith('/search')) {
        searchCalls++;
        assert.match(url.searchParams.get('q') || '', /gear ratios/i);
        return Response.json({ items: [
          { id: { kind: 'youtube#video', videoId: 'abcdefghijk' }, snippet },
          { id: { kind: 'youtube#playlist', playlistId: 'PL_example_123456' }, snippet },
        ] });
      }
      if (url.pathname.endsWith('/videos')) {
        return Response.json({ items: [{ id: 'abcdefghijk', snippet, status: { privacyStatus: 'public' }, contentDetails: { duration: 'PT45M' } }] });
      }
      if (url.pathname.endsWith('/playlists')) {
        return Response.json({ items: [{ id: 'PL_example_123456', snippet, status: { privacyStatus: 'public' }, contentDetails: { itemCount: 4 } }] });
      }
      assert.fail(`Unexpected YouTube route ${url.pathname}`);
    }
    if (url.hostname === 'learn.microsoft.com') return Response.json({results:[
      {title:'Gear ratios handbook',url:'https://learn.microsoft.com/en-us/gear-ratios'},
      {title:'Gear ratios unrelated host',url:'https://bad.example/gear-ratios'}]});
    if (url.hostname === 'en.wikipedia.org') return new Response('',{status:503});
    return realFetch(input, options);
  });
  const db = connect(undefined);
  const servers: Server[] = [];
  t.after(async () => {
    await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
    await db.close();
  });
  const agent = await startAgent({ port: 0, internalToken: token, openaiKey: 'dummy' });
  servers.push(agent);
  const catalog = await startCatalog({ port: 0, db, internalToken: token, youtubeKey: 'dummy' });
  servers.push(catalog);
  const result = await internal(address(agent), '/plan', token, {
    goal: { title: 'Build a clock', targetRole: 'Horology Fundamentals', timeframeWeeks: 4 },
    profile: { experienceLevel: 'Beginner', interests: [], knownSkills: [], learningPreferences: { format: [], pace: 'Steady', weeklyHours: 5 } },
    template: null,
  });
  assert.equal(modelCalls, 1);
  assert.equal(result.plan.source, 'ai');
  const path = '/resources?topic=Gear%20ratios&level=Beginner&language=en';
  const resources = await internal(address(catalog), path, token);
  assert.ok(resources.resources.some((item: any) => item.url === 'https://www.youtube.com/watch?v=abcdefghijk'), JSON.stringify(resources));
  assert.ok(resources.resources.some((item: any) => item.url === 'https://www.youtube.com/playlist?list=PL_example_123456'));
  assert.ok(resources.resources.some(r=>r.title==='Gear ratios handbook'));
  assert.ok(!resources.resources.some(r=>r.url.includes('bad.example')));
  assert.ok(resources.resources.some(r=>r.exercise?.length===5));
  const count = searchCalls;
  assert.ok(count > 0);
  await internal(address(catalog), path, token);
  assert.equal(searchCalls, count);
});
