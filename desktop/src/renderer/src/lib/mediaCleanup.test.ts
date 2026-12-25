import { expect, it, vi } from 'vitest';
import { releaseVideoElement } from './mediaCleanup';

it('releases the browser resource while preserving the original file and is safe to repeat', () => {
  let src = true;
  const video = {
    pause: vi.fn(),
    hasAttribute: vi.fn(() => src),
    removeAttribute: vi.fn(() => { src = false; }),
    load: vi.fn(),
  };
  releaseVideoElement(video);
  releaseVideoElement(video);
  expect(video.pause).toHaveBeenCalledTimes(2);
  expect(video.removeAttribute).toHaveBeenCalledExactlyOnceWith('src');
  expect(video.load).toHaveBeenCalledTimes(1);
});
