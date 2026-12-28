import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export type OfflineJob = {
  id: string;
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
  status: 'queued';
};

export type RelayReply = {
  status: number;
  body: Uint8Array;
  contentType: string;
};

export function isGeneratorRelayPath(pathname: string): boolean {
  return pathname === '/mcp' || pathname === '/api/generator' || pathname.startsWith('/api/generator/');
}

export function offlinePayload(queued: boolean, jobId?: string): { status: 'engine_offline'; queued: boolean; job_id?: string } {
  return jobId ? { status: 'engine_offline', queued, job_id: jobId } : { status: 'engine_offline', queued };
}

function forwardHeaders(headers: Headers): Headers {
  const next = new Headers();
  for (const name of ['authorization', 'cookie', 'content-type', 'origin', 'accept']) {
    const value = headers.get(name);
    if (value) next.set(name, value);
  }
  return next;
}

function keptHeaders(headers: Headers): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of ['authorization', 'cookie', 'content-type']) {
    const value = headers.get(name);
    if (value) kept[name] = value;
  }
  return kept;
}

export async function writeQueueFile(directory: string, job: OfflineJob): Promise<{ queued: boolean; job_id: string }> {
  await mkdir(directory, { recursive: true });
  const target = path.join(directory, `${job.id}.json`);
  const tmp = `${target}.tmp`;
  await writeFile(tmp, JSON.stringify(job, null, 2));
  await rename(tmp, target);
  return { queued: true, job_id: job.id };
}

export async function enqueueOffline(
  request: { method: string; path: string; body: unknown; headers: Headers },
  directory = process.env.CLIPPER_OFFLINE_QUEUE_DIR || '',
): Promise<{ queued: boolean; job_id: string }> {
  const job: OfflineJob = {
    id: randomBytes(16).toString('hex'),
    method: request.method,
    path: request.path,
    body: request.body,
    headers: keptHeaders(request.headers),
    status: 'queued',
  };
  if (!directory) return { queued: false, job_id: job.id };
  return writeQueueFile(directory, job);
}

function offlineReply(queued: boolean, jobId: string): RelayReply {
  const payload = offlinePayload(queued, jobId);
  return {
    status: 200,
    body: new TextEncoder().encode(JSON.stringify(payload)),
    contentType: 'application/json',
  };
}

/**
 * Proxy to the local engine. A dead upstream becomes JSON instead of a raw 502,
 * and the request is written to the offline queue when a queue directory is set.
 */
export async function relayOrQueue(options: {
  upstream: string;
  path: string;
  method: string;
  headers: Headers;
  body?: string;
  fetchImpl?: typeof fetch;
  enqueue?: (job: { method: string; path: string; body: unknown; headers: Headers }) => Promise<{ queued: boolean; job_id: string }>;
  healthTimeoutMs?: number;
  timeoutMs?: number;
}): Promise<RelayReply> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const enqueue = options.enqueue ?? ((job) => enqueueOffline(job));
  const parsedBody = options.body ? safeJson(options.body) : null;

  async function queueNow(): Promise<RelayReply> {
    const queued = await enqueue({
      method: options.method,
      path: options.path,
      body: parsedBody,
      headers: options.headers,
    });
    return offlineReply(queued.queued, queued.job_id);
  }

  const health = new AbortController();
  const healthTimer = setTimeout(() => health.abort(), options.healthTimeoutMs ?? 2500);
  try {
    const probe = await fetchImpl(options.upstream.replace(/\/$/, '') + '/health', {
      method: 'GET',
      cache: 'no-store',
      signal: health.signal,
    });
    if (probe.status === 502 || probe.status === 503 || !probe.ok) return await queueNow();
  } catch {
    return await queueNow();
  } finally {
    clearTimeout(healthTimer);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 120000);
  try {
    const response = await fetchImpl(options.upstream.replace(/\/$/, '') + options.path, {
      method: options.method,
      headers: forwardHeaders(options.headers),
      body: options.method === 'GET' || options.method === 'HEAD' ? undefined : options.body,
      cache: 'no-store',
      signal: controller.signal,
      redirect: 'manual',
    });
    if (response.status === 502 || response.status === 503) return await queueNow();
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      body: bytes,
      contentType: response.headers.get('content-type') || 'application/json',
    };
  } catch {
    return await queueNow();
  } finally {
    clearTimeout(timer);
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
