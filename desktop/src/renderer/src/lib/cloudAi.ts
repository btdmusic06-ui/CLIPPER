import { jsonRequest, request } from './api';
import type { ScriptDraft } from './types';

export type CloudProviderId = 'gemini' | 'claude' | 'openai' | 'grok' | 'groq';
export type CloudProvider = { id: CloudProviderId; label: string; configured: boolean; model: string; host: string };
export type CloudStatus = { available: boolean; owner_scope: string; max_output_tokens: number; providers: CloudProvider[] };
export type StoryOptions = { style: string; tone: string; language: string; mode: 'generate' | 'rewrite'; scene_count: number };

const BASE = '/api/native/cloud-ai';
export const cloudAiApi = {
  status: () => request<CloudStatus>(BASE),
  save: (provider: CloudProviderId, model: string, key: string, owner_scope: string) =>
    jsonRequest<CloudStatus>(BASE, 'PUT', { provider, model, key, owner_scope }),
  remove: (provider: CloudProviderId, owner_scope: string) =>
    jsonRequest<CloudStatus>(BASE + '/' + encodeURIComponent(provider), 'DELETE', { owner_scope }),
  start: (choice: CloudProvider, description: string, seconds: number, options: StoryOptions, owner_scope: string) =>
    jsonRequest<ScriptDraft>(BASE + '/script-drafts', 'POST', {
      provider: choice.id, model: choice.model, consent: true, description, seconds, owner_scope, ...options,
    }),
  get: (id: string) => request<ScriptDraft>(BASE + '/script-drafts/' + encodeURIComponent(id)),
};

export function suggestProvider(key: string): CloudProviderId | '' {
  const hints: Array<[string, CloudProviderId]> = [
    ['AIza','gemini'], ['sk-ant-','claude'], ['sk-proj-','openai'],
    ['sk-svcacct-','openai'], ['xai-','grok'], ['gsk_','groq'],
  ];
  return hints.find(([prefix]) => key.startsWith(prefix))?.[1] || '';
}
