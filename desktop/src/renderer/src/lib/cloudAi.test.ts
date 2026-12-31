import { describe, expect, it, vi } from 'vitest';
import {
  cloudAiApi,
  estimateHiggsfieldCostLocal,
  isSubscriptionOrOAuthToken,
  suggestProvider,
  validateHiggsfieldKeyFormat,
  type HiggsfieldModel,
} from './cloudAi';

describe('AI Connections client validation and cost estimation', () => {
  it('rejects ChatGPT, Codex, Claude subscription login tokens and OAuth tokens', () => {
    for (const token of [
      'sk-ant-oat01-fictional-sub-token',
      'sk-ant-ort01-fictional-refresh-token',
      'sk-ant-sid01-fictional-session',
      'sess-fictional-chatgpt-session',
      'chatgpt-fictional-login-token',
      'codex-oauth-fictional-token',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123',
      'ya29.fictional-oauth-token',
      'Bearer sk-proj-fictional',
      'https://api.openai.com/v1/responses',
      'sessionKey=sk-ant-sid01-cookie',
    ]) {
      expect(isSubscriptionOrOAuthToken(token)).toBe(true);
    }
    expect(isSubscriptionOrOAuthToken('sk-ant-api03-fictional-api-key')).toBe(false);
    expect(isSubscriptionOrOAuthToken('sk-proj-fictional-openai-api-key')).toBe(false);
    expect(isSubscriptionOrOAuthToken('AIzaFictionalGeminiApiKey1234')).toBe(false);
  });

  it('validates Higgsfield KEY_ID:KEY_SECRET format and rejects text keys or login tokens', () => {
    expect(validateHiggsfieldKeyFormat('hf_synth_id_990011:synth_secret_val_aabbcc')).toBeNull();
    expect(validateHiggsfieldKeyFormat('sk-proj-fictional-openai-key')).not.toBeNull();
    expect(validateHiggsfieldKeyFormat('sk-ant-oat01-fictional-sub')).not.toBeNull();
    expect(validateHiggsfieldKeyFormat('eyJabc.def.ghi')).not.toBeNull();
    expect(validateHiggsfieldKeyFormat('no_colon_here_1234567890')).not.toBeNull();
    expect(validateHiggsfieldKeyFormat('short:secret_12345678')).not.toBeNull();
    expect(suggestProvider('hf_synth_id_990011:synth_secret_val_aabbcc')).toBe('');
  });

  it('computes accurate local cost estimates for documented Higgsfield models', () => {
    const kling: HiggsfieldModel = {
      id: 'kling-video/v4.0/text-to-video',
      label: 'Kling 4.0 (Text to Video)',
      family: 'Kling',
      mode: 'text_to_video',
      requires_media_upload: false,
      resolutions: ['720p', '1080p'],
      default_resolution: '720p',
      aspect_ratios: ['9:16', '16:9', '1:1'],
      default_aspect_ratio: '9:16',
      durations: [3, 5, 10],
      default_duration: 5,
      rates_per_sec_usd: { '720p': 0.1257, '1080p': 0.1879 },
      default_estimated_cost_usd: 0.6285,
      pricing_source: 'Published regular Higgsfield API rate',
    };
    expect(estimateHiggsfieldCostLocal(kling, 5, '720p')).toBe(0.6285);
    expect(estimateHiggsfieldCostLocal(kling, 10, '1080p')).toBe(1.879);
  });

  it('calls native BYOK endpoints with explicit consent and cost cap via mock fetch', async () => {
    const seen: Array<{ url: string; method?: string; body?: unknown }> = [];
    const fakeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), method: init?.method, body: init?.body });
      return new Response(JSON.stringify({ id: 'job123', status: 'queued' }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fakeFetch);
    try {
      const created = await cloudAiApi.createVideoJob({
        owner_scope: 'scope-abc',
        model_id: 'alibaba/happy-wan/text-to-video',
        prompt: 'A quiet paper boat on water',
        duration_s: 5,
        resolution: '720p',
        aspect_ratio: '9:16',
        consent: true,
        max_estimated_cost_usd: 0.5,
      });
      expect(created.status).toBe('queued');
      expect(seen).toHaveLength(1);
      expect(seen[0]!.url).toBe('/api/native/cloud-ai/video/jobs');
      expect(seen[0]!.method).toBe('POST');
      const parsed = JSON.parse(String(seen[0]!.body));
      expect(parsed.consent).toBe(true);
      expect(parsed.max_estimated_cost_usd).toBe(0.5);
      expect(parsed.owner_scope).toBe('scope-abc');
      expect(cloudAiApi.videoMediaUrl('job123')).toBe('/api/native/cloud-ai/video/jobs/job123/media');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
