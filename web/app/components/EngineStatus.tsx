'use client';

import { useEffect, useState } from 'react';

type Caps = {
  ffmpeg?: { available?: boolean };
  faster_whisper?: { available?: boolean };
  pyannote?: { active?: boolean; fallback?: string | null };
  insightface?: { active?: boolean; fallback?: string | null };
  clipsai?: { active?: boolean; fallback?: string | null };
  features?: { url_import?: boolean; auto_transcription?: boolean };
};

export function EngineStatus() {
  const [caps, setCaps] = useState<Caps | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/capabilities', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<Caps>;
      })
      .then((body) => {
        if (!cancelled) setCaps(body);
      })
      .catch(() => {
        if (!cancelled) setError('Local engine is not reachable through this site');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return <p className="text-xs font-mono text-zinc-500">{error}. Start the FastAPI engine to see live capability probes.</p>;

  }
  if (!caps) {
    return <p className="text-xs font-mono text-zinc-500">Checking local engine capabilities…</p>;
  }

  const pills = [
    ['FFmpeg', Boolean(caps.ffmpeg?.available)],
    ['Whisper', Boolean(caps.faster_whisper?.available)],
    ['pyannote', Boolean(caps.pyannote?.active)],
    ['InsightFace', Boolean(caps.insightface?.active)],
    ['ClipsAI', Boolean(caps.clipsai?.active)],
  ] as const;

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {pills.map(([label, on]) => (
        <span key={label} className={`px-2.5 py-1 rounded-full border text-[11px] font-mono ${on ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10' : 'border-white/10 text-zinc-500 bg-white/[0.03]'}`}>
          {label}: {on ? 'active' : 'unavailable'}
        </span>
      ))}
    </div>
  );
}
