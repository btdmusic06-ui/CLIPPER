import { z } from 'zod';
import type {
  Account,
  BrandKit,
  Capabilities,
  Clip,
  ProjectSummary,
  PublishingPlan,
  Revision,
  SessionState,
  Tracking,
} from './types';

const accountSchema = z.object({
  email: z.string(),
  plan: z.string(),
  used: z.number(),
  allowance: z.number(),
  remaining: z.number(),
});

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === 'string') return body.detail;
    return JSON.stringify(body.detail ?? body);
  } catch {
    return response.statusText || `HTTP ${response.status}`;
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { credentials: 'include', ...options });
  if (!response.ok) {
    throw new ApiError(response.status, await parseError(response));
  }
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

export async function jsonRequest<T>(path: string, method: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export async function getHealth(): Promise<Record<string, unknown>> {
  return request('/health');
}

export async function getCapabilities(refresh = false): Promise<Capabilities> {
  return request(`/api/capabilities${refresh ? '?refresh=1' : ''}`);
}

export async function getSession(): Promise<SessionState> {
  return request('/auth/session');
}

export async function login(email: string, password: string): Promise<Account> {
  const account = await jsonRequest<unknown>('/auth/login', 'POST', { email, password });
  return accountSchema.parse(account);
}

export async function register(email: string, password: string): Promise<Account> {
  const account = await jsonRequest<unknown>('/auth/register', 'POST', { email, password });
  return accountSchema.parse(account);
}

export async function logout(): Promise<void> {
  await request('/auth/logout', { method: 'POST' });
}

export async function listProjects(): Promise<ProjectSummary[]> {
  return request('/projects');
}

export async function getProject(id: string): Promise<ProjectSummary> {
  return request(`/projects/${id}`);
}

export async function getClips(id: string): Promise<Clip[]> {
  return request(`/projects/${id}/clips`);
}

export async function getTranscript(id: string): Promise<{ words: Clip['words']; meta?: Record<string, unknown> }> {
  return request(`/projects/${id}/transcript`);
}

export async function getTracking(id: string, index: number, ratio: string): Promise<Tracking> {
  return request(`/projects/${id}/clips/${index}/tracking?ratio=${encodeURIComponent(ratio)}`);
}

export async function getRevisions(id: string): Promise<Revision[]> {
  return request(`/projects/${id}/revisions`);
}

export async function uploadProject(form: FormData): Promise<{ id: string; status: string; billed_minutes: number }> {
  return request('/projects', { method: 'POST', body: form });
}

export async function importUrl(payload: {
  url: string;
  query?: string;
  language?: string | null;
  target_length?: string;
  auto_edit?: boolean;
}): Promise<{ id: string; status: string; billed_minutes: number }> {
  return jsonRequest('/projects/import-url', 'POST', payload);
}

export async function saveEdit(projectId: string, index: number, body: unknown, timeline: boolean): Promise<{ revision: string; download: string }> {
  const path = timeline
    ? `/projects/${projectId}/clips/${index}/timeline`
    : `/projects/${projectId}/clips/${index}/edits`;
  return jsonRequest(path, 'POST', body);
}

export async function exportZip(projectId: string, clips: number[]): Promise<Blob> {
  const response = await fetch(`/projects/${projectId}/export-zip`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clips, prefer_latest_revision: true }),
  });
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  return response.blob();
}

export async function exportXml(projectId: string, index: number, body?: { segments?: Array<{ start: number; end: number }>; ratio?: string; fps?: number }): Promise<Blob> {
  const response = await fetch(`/projects/${projectId}/clips/${index}/export-xml`, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new ApiError(response.status, await parseError(response));
  return response.blob();
}

export async function listPublishing(): Promise<PublishingPlan[]> {
  return request('/publishing');
}

export async function createPlan(projectId: string, index: number, body: unknown): Promise<{ id: string; status: string }> {
  return jsonRequest(`/projects/${projectId}/clips/${index}/publishing`, 'POST', body);
}

export async function cancelPlan(id: string): Promise<void> {
  await request(`/publishing/${id}`, { method: 'DELETE' });
}

export async function socialCopy(projectId: string, index: number): Promise<{ caption: string; hashtags: string[] }> {
  return request(`/projects/${projectId}/clips/${index}/social-copy`);
}

export async function getBrandKit(): Promise<BrandKit> {
  return request('/api/brand-kit');
}

export async function saveBrandKit(payload: Partial<BrandKit>): Promise<BrandKit> {
  return jsonRequest('/api/brand-kit', 'PUT', payload);
}

export async function uploadBrandAsset(kind: string, file: File): Promise<BrandKit> {
  const form = new FormData();
  form.set('file', file);
  return request(`/api/brand-kit/assets/${kind}`, { method: 'POST', body: form });
}

export async function deleteBrandAsset(kind: string): Promise<BrandKit> {
  return request(`/api/brand-kit/assets/${kind}`, { method: 'DELETE' });
}

export function mediaUrl(path: string): string {
  return path;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
