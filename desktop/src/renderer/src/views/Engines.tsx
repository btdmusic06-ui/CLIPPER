import { Activity, RefreshCw } from 'lucide-react';
import { engineLabel } from '../lib/format';
import type { Capabilities, EngineFlag } from '../lib/types';

export function EnginesView({ caps, onRefresh }: { caps: Capabilities | null; onRefresh: () => Promise<void> }) {
  const videoGenFlag: EngineFlag | undefined = caps?.video_gen
    ? {
        available: caps.video_gen.ready,
        active: caps.video_gen.ready,
        version: caps.video_gen.diffusers_version || caps.video_gen.model_name,
        reason: caps.video_gen.reason || undefined,
      }
    : undefined;
  const engines = [
    ['FFmpeg', caps?.ffmpeg, 'Hardware render, libass captions, audio cleanup'],
    ['Faster-Whisper', caps?.faster_whisper, 'Word-level speech transcription (CPU or supported GPU)'],
    ['InsightFace', caps?.insightface, 'Active speaker face detection'],
    ['ONNX Runtime', caps?.onnxruntime, 'Accelerated vision inference runtime'],
    ['PyAV', caps?.av, 'Direct media decode & frame access'],
    ['OpenCV', caps?.opencv, 'Haar fallback face tracking'],
    ['LTX-Video 2B (AI Gen)', videoGenFlag, 'Local image/video/live-transition generation'],
    ['yt-dlp', caps?.yt_dlp, 'Legacy media extractor (not used for direct file imports)'],
    ['pyannote.audio', caps?.pyannote, 'Multi-speaker diarization'],
  ] as const;

  const readyCount = engines.filter(([, flag]) => flag?.active || flag?.available).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Activity className="h-5 w-5 text-violet-400" /> Local AI Engines
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Live hardware and model status on this machine — {readyCount}/{engines.length} engines ready.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Status
        </button>
      </div>

      {/* Hardware Summary Banner */}
      <div className="studio-hero-glow grid gap-4 rounded-2xl border border-white/[0.08] p-4 sm:grid-cols-3 text-xs">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">GPU Acceleration</p>
          <p className="mt-1 font-semibold text-white">{caps?.cuda.gpu_name || 'CPU mode'}</p>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Hardware Encoder</p>
          <p className="mt-1 font-mono text-orange-300">
            {caps?.nvenc.available ? 'h264_nvenc (Active)' : 'libx264 (CPU fallback)'}
          </p>
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">Caption Renderer</p>
          <p className="mt-1 font-mono text-white">
            {caps?.ffmpeg.libass ? 'libass enabled' : 'libass unavailable'}
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {engines.map(([name, flag, role]) => {
          const isReady = Boolean(flag?.active || flag?.available);
          return (
            <article
              key={name}
              className="rounded-2xl border border-white/[0.08] bg-layer-1 p-4 space-y-2 transition-colors hover:border-white/18"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">{name}</h3>
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${
                    isReady
                      ? 'border-orange-400/35 bg-orange-400/12 text-orange-200'
                      : 'border-white/10 bg-white/[0.04] text-zinc-400'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${isReady ? 'bg-orange-400' : 'bg-zinc-500'}`} />
                  {engineLabel(flag)}
                </span>
              </div>
              <p className="text-xs text-zinc-400">{role}</p>
              <p className="font-mono text-[11px] text-zinc-500">{flag?.version || 'no version reported'}</p>
              {flag?.reason ? <p className="text-[11px] text-amber-200">{flag.reason}</p> : null}
              {flag?.fallback ? <p className="text-[11px] text-amber-200">Fallback: {flag.fallback}</p> : null}
              {name === 'pyannote.audio' && caps && !caps.pyannote.hf_token ? (
                <p className="text-[11px] text-amber-200">{caps.features?.speaker_diarization ? 'Local neural diarization (SpeechBrain ECAPA) is active. Set HF_TOKEN optionally for pyannote.' : 'Set HF_TOKEN to enable multi-speaker diarization.'}</p>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
