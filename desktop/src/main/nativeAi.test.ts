import { describe, expect, it } from 'vitest';
import { attachNativeAiHeader, nativeAiToken, NATIVE_AI_HEADER } from './nativeAi';

describe('trusted native AI nonce header routing', () => {
  const stickmanJob = '/api/native/stickman/jobs/' + 'a'.repeat(32);
  const paths = ['/api/native/faceless/soundtrack-jobs', '/api/native/faceless-caption-preview', '/api/native/gaming-projects',
    '/api/native/stickman/status', '/api/native/stickman/jobs', stickmanJob, stickmanJob+'/media',
    ...[1,2,3,4].map(i=>stickmanJob+'/keyframes/'+i)];
  it('uses the actual per-launch token on the exact native media paths, replacing renderer value', () => {
    for (const path of paths) {
      const headers = new Headers({ [NATIVE_AI_HEADER]: 'renderer-forgery' });
      expect(attachNativeAiHeader(headers, path, 'clipper')).toBe(true);
      expect(headers.get(NATIVE_AI_HEADER) === nativeAiToken).toBe(true);
      expect(/^[a-f0-9]{64}$/.test(nativeAiToken)).toBe(true);
    }
  });
  it('strips any supplied token on wrong origin host and near/nonprotected routes', () => {
    for (const host of ['other', 'clipper:1234', '127.0.0.1']) {
      for (const path of paths) {
        const headers = new Headers({ [NATIVE_AI_HEADER]: 'renderer-forgery' });
        expect(attachNativeAiHeader(headers, path, host)).toBe(true);
        expect(headers.has(NATIVE_AI_HEADER)).toBe(false);
      }
    }
    for (const path of [
      '/api/native/faceless', '/api/native/faceless/',
      ...paths.flatMap(p => [p+'/', p+'/other', p+'-extra']),
      '/api/faceless/jobs', '/api/faceless/options', '/api/native/ai-settings',
      '/api/native/cloud-ai-extra', '/api/social/accounts',
      '/api/native/stickman', '/api/native/stickman/batches', '/api/native/stickman/youtube',
      '/api/generator/shorts', stickmanJob+'/keyframes/0', stickmanJob+'/keyframes/5',
      stickmanJob+'/keyframes/1/regenerate', '/api/native/%73tickman/status',
    ]) {
      const headers = new Headers({ [NATIVE_AI_HEADER]: 'renderer-forgery' });
      expect(attachNativeAiHeader(headers, path, 'clipper')).toBe(false);
      expect(headers.has(NATIVE_AI_HEADER)).toBe(false);
    }
  });
  it('preserves the pre-existing BYOK subtree route behavior including Premium Video routes', () => {
    const jobId = 'b'.repeat(32);
    for (const path of [
      '/api/native/cloud-ai',
      '/api/native/cloud-ai/script-drafts',
      '/api/native/cloud-ai/google',
      '/api/native/cloud-ai/video/key',
      '/api/native/cloud-ai/video/estimate',
      '/api/native/cloud-ai/video/jobs',
      `/api/native/cloud-ai/video/jobs/${jobId}`,
      `/api/native/cloud-ai/video/jobs/${jobId}/cancel`,
      `/api/native/cloud-ai/video/jobs/${jobId}/media`,
      `/api/native/cloud-ai/video/jobs/${jobId}/open-in-editor`,
    ]) {
      const headers = new Headers({ [NATIVE_AI_HEADER]: 'forged' });
      expect(attachNativeAiHeader(headers, path, 'clipper')).toBe(true);
      expect(headers.get(NATIVE_AI_HEADER) === nativeAiToken).toBe(true);
      const badHost = new Headers({ [NATIVE_AI_HEADER]: 'forged' });
      expect(attachNativeAiHeader(badHost, path, '127.0.0.1')).toBe(true);
      expect(badHost.has(NATIVE_AI_HEADER)).toBe(false);
    }
  });
});
