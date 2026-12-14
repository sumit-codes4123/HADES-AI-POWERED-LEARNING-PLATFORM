import { HttpError, serve, type Database } from './support.ts';
import { curatedResources, findTemplate, type Resource } from './catalog-content.ts';
import { customMaterials, relevant, searchPhrases } from './catalog-discovery.ts';
import { fallbackVideo, roadmapResources, supplementalResources } from './catalog-roadmap.ts';
import { searchYouTube } from './catalog-youtube.ts';

type SearchResult = { resources: Resource[]; reason?: 'missing_key'; status: 'available' | 'unavailable' | 'curated' };
type ProviderResult = { resources: Resource[]; available: boolean; fresh: boolean };

const refreshAfter = '24 hours';
const retryAfter = '5 minutes';
const retainFor = '7 days';
const cleanupInterval = 60 * 60 * 1000;

const library = [...curatedResources, ...supplementalResources];
const curatedById = new Map(library.map(resource => [resource.id, resource]));
const topicCatalog = new Map(Object.entries(roadmapResources).map(([title, config]) => {
  const video = fallbackVideo(title, config);
  curatedById.set(video.id, video);
  const ids = [config.reading, ...config.practice];
  if (title === 'JavaScript') ids.push('cs50-web');
  if (title === 'Git and Version Control') ids.push('git-intro-videos');
  const materials = ids.map(id => {
    const resource = curatedById.get(id);
    if (!resource) throw new Error('Missing roadmap resource: ' + id);
    return resource;
  });
  return [searchWords(title), { config, video, materials }] as const;
}));
const levels = new Map([
  ['beginner', 'Beginner'], ['introductory', 'Beginner'], ['novice', 'Beginner'],
  ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['expert', 'Advanced'],
]);
const languages = new Map([
  ['english', 'en'], ['hindi', 'hi'], ['spanish', 'es'], ['french', 'fr'], ['german', 'de'],
  ['portuguese', 'pt'], ['arabic', 'ar'], ['chinese', 'zh'], ['japanese', 'ja'], ['korean', 'ko'],
  ['bengali', 'bn'], ['tamil', 'ta'], ['telugu', 'te'], ['urdu', 'ur'], ['marathi', 'mr'],
]);

function searchLanguage(input: string) {
  const value = input.trim().toLowerCase().replaceAll('_', '-');
  const alias = languages.get(value);
  if (alias) return alias;
  if (value === 'zh-hans' || value === 'zh-cn') return 'zh-Hans';
  if (value === 'zh-hant' || value === 'zh-tw') return 'zh-Hant';
  return /^([a-z]{2})(?:-[a-z0-9]{2,8})*$/u.exec(value)?.[1] ?? 'en';
}

function searchWords(input: string) {
  return input.toLowerCase().replace(/\bnode\.?\s?js\b/g, 'nodejs')
    .replace(/\bfront[ -]?end\b/g, 'frontend').replace(/\bfullstack\b/g, 'full stack')
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim();
}

function curatedMatches(topic: string, level: string) {
  const phrase = searchWords(topic);
  if (!phrase) return [];
  const words = [...new Set(phrase.split(' ').filter(word => !['and', 'the', 'with', 'for', 'to', 'of'].includes(word)))];
  return library.map(resource => {
    const fields = [resource.title, ...resource.skillsCovered].map(searchWords);
    const phraseScore = Math.max(...fields.map(field => field === phrase ? 3 : ` ${field} `.includes(` ${phrase} `) ? 2 : 0));
    const fieldWords = new Set(fields.flatMap(field => field.split(' ')));
    const overlap = words.filter(word => fieldWords.has(word)).length;
    const score = phraseScore * 3 + overlap / (words.length || 1);
    return { resource, score, levelMatch: Number(resource.difficulty === level) };
  }).filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || b.levelMatch - a.levelMatch)
    .slice(0, 6).map(item => item.resource);
}

async function initialize(db: Database) {
  await db.query('CREATE SCHEMA IF NOT EXISTS catalog');
  await db.query('CREATE TABLE IF NOT EXISTS catalog.discovered_resources (id text PRIMARY KEY, resource jsonb NOT NULL)');
  await db.query('CREATE TABLE IF NOT EXISTS catalog.discovery (id text PRIMARY KEY, resources jsonb NOT NULL, refresh_at timestamptz NOT NULL)');
  await db.query(`
    CREATE TABLE IF NOT EXISTS catalog.youtube_resources (
      id text PRIMARY KEY,
      resource jsonb NOT NULL,
      expires_at timestamptz NOT NULL
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS catalog.youtube_searches (
      cache_key text PRIMARY KEY,
      resource_ids text[] NOT NULL,
      available boolean NOT NULL,
      refresh_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL
    )
  `);
}

async function pruneProviderData(db: Database) {
  await db.query('DELETE FROM catalog.youtube_searches WHERE expires_at <= now()');
  await db.query('DELETE FROM catalog.youtube_resources WHERE expires_at <= now()');
}

async function readSearch(db: Database, key: string) {
  const { rows } = await db.query<ProviderResult>(`
    SELECT search.available, search.refresh_at > now() AS fresh,
      COALESCE((
        SELECT jsonb_agg(resource.resource ORDER BY hit.ordinality)
        FROM unnest(search.resource_ids) WITH ORDINALITY AS hit(id, ordinality)
        JOIN catalog.youtube_resources AS resource ON resource.id = hit.id AND resource.expires_at > now()
      ), '[]'::jsonb) AS resources
    FROM catalog.youtube_searches AS search
    WHERE search.cache_key = $1 AND search.expires_at > now()
  `, [key]);
  return rows[0];
}

async function storeSearch(db: Database, key: string, resources: Resource[]) {
  // Store the results and their canonical lookup records in one statement.
  await db.query(`
    WITH results AS (
      SELECT resource->>'id' AS id, resource, ordinality
      FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS hit(resource, ordinality)
    ), saved AS (
      INSERT INTO catalog.youtube_resources (id, resource, expires_at)
      SELECT id, resource, now() + $4::interval FROM results ORDER BY id
      ON CONFLICT (id) DO UPDATE SET resource = EXCLUDED.resource, expires_at = EXCLUDED.expires_at
    )
    INSERT INTO catalog.youtube_searches (cache_key, resource_ids, available, refresh_at, expires_at)
    VALUES ($1, ARRAY(SELECT id FROM results ORDER BY ordinality), true, now() + $3::interval, now() + $4::interval)
    ON CONFLICT (cache_key) DO UPDATE SET resource_ids = EXCLUDED.resource_ids, available = true,
      refresh_at = EXCLUDED.refresh_at, expires_at = EXCLUDED.expires_at
  `, [key, JSON.stringify(resources), refreshAfter, retainFor]);
}

async function storeFailure(db: Database, key: string) {
  await db.query(`
    INSERT INTO catalog.youtube_searches AS cached (cache_key, resource_ids, available, refresh_at, expires_at)
    VALUES ($1, ARRAY[]::text[], false, now() + $2::interval, now() + $2::interval)
    ON CONFLICT (cache_key) DO UPDATE SET available = false, refresh_at = EXCLUDED.refresh_at,
      resource_ids = CASE WHEN cached.expires_at > now() THEN cached.resource_ids ELSE EXCLUDED.resource_ids END,
      expires_at = CASE WHEN cached.expires_at > now() THEN cached.expires_at ELSE EXCLUDED.expires_at END
    WHERE cached.refresh_at <= now() OR cached.expires_at <= now()
  `, [key, retryAfter]);
}

export async function startCatalog(config: { port: number; db: Database; youtubeKey?: string; internalToken: string }) {
  const { port, db, internalToken } = config;
  const youtubeKey = config.youtubeKey?.trim();
  await initialize(db);
  await pruneProviderData(db);

  const pending = new Map<string, Promise<ProviderResult | undefined>>();

  async function lookupProvider(key: string, topic: string, level: string, language: string) {
    const cached = await readSearch(db, key);
    if (cached?.fresh || !youtubeKey) return cached;

    let resources: Resource[];
    try {
      resources = await searchYouTube(topic, level, language, youtubeKey);
    } catch {
      await storeFailure(db, key);
      return readSearch(db, key);
    }
    await storeSearch(db, key, resources);
    return { available: true, fresh: true, resources };
  }

  async function resourcesFor(params: URLSearchParams): Promise<SearchResult> {
    const input = (params.get('topic') ?? '').normalize('NFKC').replace(/[\p{Cc}\s]+/gu, ' ').trim();
    const topic = [...input].slice(0, 180).join('').trimEnd();
    if (!topic) return { resources: library, status: 'curated' };

    const level = levels.get((params.get('level') ?? '').trim().toLowerCase()) ?? '';
    const language = searchLanguage(params.get('language') ?? '');
    const entry = topicCatalog.get(searchWords(topic));
    const materialsPromise = entry?.materials ?? customMaterials(db, topic, (params.get('outcome') ?? '').slice(0, 1200), language, level, curatedMatches(topic, level)).catch(() => []);
    const queries = entry ? [entry.config.search] : searchPhrases(topic).slice(0,2);
    const videos = new Map<string, Resource>();
    let available = false;
    if (youtubeKey) for (const query of queries) {
      const key = JSON.stringify([query.toLowerCase(), level, language]);
      let search = pending.get(key);
      if (!search) {
        search = lookupProvider(key, query, level, language).catch(() => undefined).finally(() => pending.delete(key));
        pending.set(key, search);
      }
      const result = await search;
      available ||= !!result?.available;
      for (const resource of result?.resources ?? []) {
        if (entry ? entry.config.matches.test(resource.title) : relevant(query, resource.title)) videos.set(resource.id,resource);
      }
      if (!result?.available || videos.size) break;
    }
    const materials = await materialsPromise;
    const selected = [...videos.values()];
    const resources = [...materials, ...(selected.length ? selected : entry ? [entry.video] : [])];
    if (!youtubeKey) return {resources,status:'unavailable',reason:'missing_key'};
    return {resources,status:available?'available':'unavailable'};
  }

  async function resourceFor(id: string) {
    const curated = curatedById.get(id);
    if (curated) return curated;
    if (/^custom-[a-f0-9]{64}$/.test(id)) {
      const { rows } = await db.query<{resource: Resource}>('SELECT resource FROM catalog.discovered_resources WHERE id=$1', [id]);
      return rows[0]?.resource ?? null;
    }
    if (!/^youtube-(?:playlist|video)-[a-zA-Z0-9_-]{1,100}$/.test(id)) return null;
    try {
      const { rows } = await db.query<{ resource: Resource }>(`
        SELECT resource FROM catalog.youtube_resources WHERE id = $1 AND expires_at > now()
      `, [id]);
      return rows[0]?.resource ?? null;
    } catch {
      throw new HttpError(503, 'Catalog lookup is temporarily unavailable.');
    }
  }

  const server = await serve(port, async (req, url) => {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed.');
    switch (url.pathname) {
      case '/template': return { template: findTemplate(url.searchParams.get('goal') ?? '') };
      case '/resources': return resourcesFor(url.searchParams);
      case '/resource': return { resource: await resourceFor(url.searchParams.get('id') ?? '') };
      default: throw new HttpError(404, 'Catalog route not found.');
    }
  }, internalToken);

  const cleanup = setInterval(() => {
    void pruneProviderData(db).catch(() => console.warn('Catalog provider cache cleanup failed.'));
  }, cleanupInterval);
  cleanup.unref();
  server.once('close', () => clearInterval(cleanup));
  return server;
}
