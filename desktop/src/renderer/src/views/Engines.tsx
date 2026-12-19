import { engineLabel } from '../lib/format';
import type { Capabilities } from '../lib/types';

export function EnginesView({ caps, onRefresh }: { caps: Capabilities | null; onRefresh: () => Promise<void> }) {
  const engines = [
    ['FFmpeg', caps?.ffmpeg, 'Render, libass captions, audio filters'],
    ['Faster-Whisper', caps?.faster_whisper, 'Word-level transcription'],
    ['InsightFace', caps?.insightface, 'Face detection'],
    ['ONNX Runtime', caps?.onnxruntime, 'InsightFace runtime'],
    ['ClipsAI', caps?.clipsai, 'Optional clip boundaries'],
    ['PyAV', caps?.av, 'Media decode'],
    ['OpenCV', caps?.opencv, 'Haar fallback tracking'],
    ['yt-dlp', caps?.yt_dlp, 'URL import'],
    ['pyannote.audio', caps?.pyannote, 'Speaker diarization'],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">AI Engines</h2>
          <p className="text-sm text-zinc-500">Live values from GET /api/capabilities. Missing packages stay unavailable.</p>
        </div>
        <button type="button" onClick={() => void onRefresh()} className="rounded-full bg-white text-black px-4 py-2 text-sm font-semibold">Refresh</button>
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
        {engines.map(([name, flag, role]) => (
          <article key={name} className="rounded-2xl border border-white/[0.08] bg-[#141417] p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold">{name}</h3>
              <span className={`text-xs font-mono uppercase ${flag?.active || flag?.available ? 'text-lime-300' : 'text-zinc-500'}`}>{engineLabel(flag)}</span>
            </div>
            <p className="text-sm text-zinc-400 mt-1">{role}</p>
            <p className="text-xs font-mono text-zinc-500 mt-2">{flag?.version || 'no version reported'}</p>
            {flag?.reason ? <p className="text-xs text-amber-200 mt-2">{flag.reason}</p> : null}
            {flag?.fallback ? <p className="text-xs text-amber-200 mt-2">Fallback: {flag.fallback}</p> : null}
            {name === 'pyannote.audio' && caps && !caps.pyannote.hf_token ? <p className="text-xs text-amber-200 mt-2">HF_TOKEN is not set, so pyannote stays inactive.</p> : null}
            {name === 'FFmpeg' && caps ? <p className="text-xs text-zinc-500 mt-2">libass {caps.ffmpeg.libass ? 'yes' : 'no'} · NVENC {caps.nvenc.available ? 'yes' : 'no'} · GPU {caps.cuda.gpu_name || 'none reported'}</p> : null}
          </article>
        ))}
      </div>
    </div>
  );
}
