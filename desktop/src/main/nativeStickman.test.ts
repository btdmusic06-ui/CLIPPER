import { describe, expect, it } from 'vitest';
import { isNativeStickmanPath } from './nativeAi';

describe('native Stickman exact nonce paths', () => {
  const job = '/api/native/stickman/jobs/' + 'a'.repeat(32);
  it('only authorizes the fixed routes and bounded keyframe indices', () => {
    for (const path of ['/api/native/stickman/status', '/api/native/stickman/jobs', job,
      job + '/media', ...[1,2,3,4].map(i => job + '/keyframes/' + i)]) {
      expect(isNativeStickmanPath(path)).toBe(true);
    }
    for (const path of ['/api/native/stickman', '/api/native/stickman/jobs/',
      '/api/native/stickman/batches', '/api/native/stickman/youtube', '/api/generator/shorts',
      job + '/keyframes/0', job + '/keyframes/5', job + '/keyframes/1/regenerate',
      job + '/media/extra', job + '/../../status', '/api/native/stickman/jobs/../status']) {
      expect(isNativeStickmanPath(path)).toBe(false);
    }
  });
});
