import { jsonRequest } from './local-model.mjs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';

export type Database = {
  query<Row = any>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
};

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function body(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new HttpError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  if (size && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    throw new HttpError(415, 'Send request data as application/json.');
  }
  try {
    const raw = Buffer.concat(chunks).toString('utf8');
    const result = raw ? JSON.parse(raw) : {};
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result;
  } catch {
    throw new HttpError(400, 'Expected a JSON object.');
  }
}

function sameSecret(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function serve(
  port: number,
  handler: (req: IncomingMessage, url: URL, res: ServerResponse) => Promise<unknown>,
  internalToken?: string,
): Promise<Server> {
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      if (internalToken && !sameSecret(req.headers.authorization || '', `Bearer ${internalToken}`)) {
        throw new HttpError(401, 'Authentication required.');
      }
      if (!internalToken && req.method !== 'GET' && ['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site']))) {
        throw new HttpError(403, 'Cross-site request refused.');
      }
      const url = new URL(req.url || '/', 'http://localhost');
      const payload = await handler(req, url, res);
      if (res.writableEnded) return;
      res.end(JSON.stringify(payload ?? {}));
    } catch (error) {
      if (res.headersSent) {
        if (!res.destroyed) res.end(JSON.stringify({type:'error',message:error instanceof HttpError ? error.message:'The reply was interrupted. Please retry.'})+'\n');
        return;
      }
      const status = error instanceof HttpError ? error.status : 500;
      if (status >= 500 && !(error instanceof HttpError)) console.error('Request failed', error);
      res.statusCode = status;
      res.end(JSON.stringify({ error: { message: error instanceof HttpError ? error.message : 'Something went wrong.' } }));
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, process.env.HADES_BIND_HOST || '127.0.0.1', () => resolve(server));
  });
}

export async function internal<T = any>(base: string, route: string, token: string, payload?: object, signal?: AbortSignal): Promise<T> {
  if (route === '/plan' || route === '/coach') {
    try {
      const { status, data } = await jsonRequest(new URL(route, base), { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, signal: AbortSignal.any([AbortSignal.timeout(19 * 60_000), ...(signal ? [signal] : [])]) }, payload);
      if (status !== 200) throw new HttpError(status, data.error?.message || 'Model request failed.');
      return data;
    } catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(503, 'Model request interrupted. Please retry.'); }
  }
  let response: Response;
  try {
    response = await fetch(new URL(route, base), {
      method: payload ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(55_000),
    });
  } catch {
    throw new HttpError(503, 'A background service could not respond. Try again.');
  }
  const result = await response.json();
  if (!response.ok) throw new HttpError(response.status, result.error?.message || 'A background service failed.');
  return result;
}


