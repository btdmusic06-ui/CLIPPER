import { afterEach, expect, it, vi } from 'vitest';
import { getCapabilities } from './api';

afterEach(() => vi.unstubAllGlobals());

it('supports the hosted GPU response without assuming local engines are installed', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ features: { ai_video_gen: true } }));
  const caps = await getCapabilities();
  expect(caps.features.ai_video_gen).toBe(true);
  expect(caps.faster_whisper.available).toBeFalsy();
  expect(caps.ffmpeg.available).toBeFalsy();
  expect(caps.nvenc.available).toBe(false);
  expect(caps.cuda.gpu_name).toBeUndefined();
  expect(caps.pyannote.hf_token).toBeFalsy();
  expect(caps.features.auto_transcription).toBe(false);
});

it('preserves local engine details and supported features on refresh', async () => {
  const local = {
    ffmpeg: { available: true, libass: true },
    faster_whisper: { available: true },
    cuda: { available: true, gpu_name: 'RTX 5070' },
    nvenc: { available: true },
    features: { auto_transcription: true, resolutions: ['720p', '1080p'] },
  };
  vi.stubGlobal('fetch', async () => Response.json(local));
  expect(await getCapabilities(true)).toMatchObject(local);
});
