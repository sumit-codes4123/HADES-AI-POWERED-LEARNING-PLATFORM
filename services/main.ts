import { mkdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { Server } from 'node:http';
import { connect, type Store } from './database.ts';
import { startCore } from './core.ts';
import { startCatalog } from './catalog.ts';
import { startAgent } from './agent.ts';

const env = process.env;
const mode = env.HADES_SERVICE || 'all';
if (!['all', 'core', 'agent', 'catalog'].includes(mode)) throw new Error('Unknown HADES_SERVICE.');
if (mode !== 'all' && !env.INTERNAL_TOKEN) throw new Error('Set INTERNAL_TOKEN for separate services.');
const token = env.INTERNAL_TOKEN || randomBytes(32).toString('base64url');
const servers: Server[] = [];
const stores: Store[] = [];
const directory = env.HADES_DATA_DIR || '.hades-data';
const corePort = Number(env.CORE_PORT || 4100);
const catalogPort = Number(env.CATALOG_PORT || 4101);
const agentPort = Number(env.AGENT_PORT || 4102);
const openStore = async (url: string | undefined, name: string) => {
  if (!url) await mkdir(directory, { recursive: true });
  const db = connect(url, join(directory, name));
  stores.push(db);
  return db;
};

async function stop() {
  await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  await Promise.all(stores.map((db) => db.close()));
}

try {
  if (mode === 'all' || mode === 'catalog') {
    servers.push(await startCatalog({
      port: catalogPort, db: await openStore(env.CATALOG_DATABASE_URL, 'catalog'),
      youtubeKey: env.YOUTUBE_API_KEY, internalToken: token,
    }));
  }
  if (mode === 'all' || mode === 'agent') {
    servers.push(await startAgent({
      ollamaUrl: env.HADES_MODEL_PROVIDER === 'ollama' ? env.OLLAMA_URL || 'http://127.0.0.1:11434' : undefined,
      ollamaModel: env.OLLAMA_MODEL, port: agentPort, internalToken: token, openaiKey: env.OPENAI_API_KEY, openaiModel: env.OPENAI_MODEL,
    }));
  }
  if (mode === 'all' || mode === 'core') {
    servers.push(await startCore({
      port: corePort, db: await openStore(env.CORE_DATABASE_URL, 'core'),
      services: {
        token, catalog: env.CATALOG_URL || `http://127.0.0.1:${catalogPort}`,
        agent: env.AGENT_URL || `http://127.0.0.1:${agentPort}`,
      },
      secureCookies: env.SECURE_COOKIES === 'true',
    }));
  }
  console.log(`HADES ${mode} listening on ${servers.map((server) => (server.address() as { port: number }).port).join(', ')}`);
} catch (error) {
  await stop();
  throw error;
}

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await stop();
    process.exitCode = 0;
  });
}

