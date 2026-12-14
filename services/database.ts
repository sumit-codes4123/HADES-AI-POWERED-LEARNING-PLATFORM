import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import type { Database } from './support.ts';

export type Store = Database & {
  transaction<T>(work: (db: Database) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

export function connect(url: string | undefined, localPath?: string): Store {
  if (!url) {
    const db = new PGlite(localPath);
    return {
      query: (sql, params) => db.query(sql, params),
      transaction: (work) => db.transaction(work),
      close: () => db.close(),
    };
  }
  const pool = new pg.Pool({ connectionString: url, max: 8 });
  return {
    query: (sql, params) => pool.query(sql, params),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function initializeCore(db: Database) {
  const statements = [
    'CREATE SCHEMA IF NOT EXISTS core',
    `CREATE TABLE IF NOT EXISTS core.learners (
      id uuid PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL,
      profile jsonb NOT NULL, revision bigint NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS core.auth_identities (
      provider_uid text PRIMARY KEY, learner_id uuid NOT NULL REFERENCES core.learners(id)
    )`,
    `CREATE TABLE IF NOT EXISTS core.sessions (
      token_hash text PRIMARY KEY, learner_id uuid NOT NULL REFERENCES core.learners(id),
      expires_at timestamptz NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS core.goals (
      id uuid PRIMARY KEY, learner_id uuid NOT NULL REFERENCES core.learners(id),
      data jsonb NOT NULL, active boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    'CREATE UNIQUE INDEX IF NOT EXISTS one_active_goal ON core.goals(learner_id) WHERE active',
    `CREATE TABLE IF NOT EXISTS core.plans (
      id uuid PRIMARY KEY, goal_id uuid NOT NULL REFERENCES core.goals(id),
      version int NOT NULL, data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(goal_id, version)
    )`,
    `CREATE TABLE IF NOT EXISTS core.node_progress (
      goal_id uuid NOT NULL REFERENCES core.goals(id), node_id text NOT NULL,
      status text NOT NULL CHECK (status IN ('pending','learning','done','skip')),
      PRIMARY KEY(goal_id, node_id)
    )`,
    `CREATE TABLE IF NOT EXISTS core.resource_progress (
      learner_id uuid NOT NULL REFERENCES core.learners(id), resource_id text NOT NULL,
      progress int NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
      saved boolean NOT NULL DEFAULT false, PRIMARY KEY(learner_id, resource_id)
    )`,
    `CREATE TABLE IF NOT EXISTS core.jobs (
      id uuid PRIMARY KEY, learner_id uuid NOT NULL REFERENCES core.learners(id),
      payload jsonb NOT NULL, status text NOT NULL DEFAULT 'queued', error text,
      attempts int NOT NULL DEFAULT 0, lease_until timestamptz, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    'ALTER TABLE core.resource_progress ADD COLUMN IF NOT EXISTS metadata jsonb',
    `CREATE UNIQUE INDEX IF NOT EXISTS one_pending_job ON core.jobs(learner_id)
      WHERE status IN ('queued','running')`,
    `CREATE TABLE IF NOT EXISTS core.events (
      id uuid PRIMARY KEY, learner_id uuid NOT NULL REFERENCES core.learners(id), type text NOT NULL,
      title text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS core.study_sessions (
      id uuid PRIMARY KEY, learner_id uuid NOT NULL REFERENCES core.learners(id),
      minutes int NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS core.messages (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, learner_id uuid NOT NULL REFERENCES core.learners(id),
      goal_id uuid REFERENCES core.goals(id), sender text NOT NULL CHECK (sender IN ('user','assistant')),
      content text NOT NULL, resource_ids jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS core.adaptation_seen (
      learner_id uuid NOT NULL REFERENCES core.learners(id), plan_id uuid NOT NULL REFERENCES core.plans(id),
      PRIMARY KEY(learner_id, plan_id)
    )`,
    'CREATE INDEX IF NOT EXISTS learner_events ON core.events(learner_id, created_at DESC)',
    'CREATE INDEX IF NOT EXISTS learner_messages ON core.messages(learner_id, goal_id, id DESC)',
  ];
  for (const statement of statements) await db.query(statement);
}
