import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Captions,
  Clapperboard,
  Download,
  Film,
  ImagePlus,
  Music,
  Pause,
  Play,
  Scissors,
  Sparkles,
  Type,
  Wand2,
} from 'lucide-react';
import * as api from '../lib/api';
import { pickLocalFile } from '../lib/files';
import { formatDuration, formatTimecode, isHexColor, shortId, splitSegment } from '../lib/format';
import {
  DEFAULT_AUDIO,
  DEFAULT_BRAND,
  DEFAULT_REFRAME,
  type AudioOptions,
  type Brand,
  type BrandKit,
  type Capabilities,
  type Clip,
  type ProjectSummary,
  type Reframe,
  type Revision,
  type Segment,
  type Tracking,
} from '../lib/types';

type Tool = 'enhance' | 'caption' | 'text' | 'upload' | 'transitions' | 'hook' | 'broll' | 'music';

const TOOLS: Array<{ id: Tool; label: string; short: string; icon: typeof Sparkles }> = [
  { id: 'enhance', label: 'AI enhance', short: 'Enhance', icon: Wand2 },
  { id: 'caption', label: 'Caption', short: 'Caption', icon: Captions },
  { id: 'text', label: 'Text', short: 'Text', icon: Type },
  { id: 'upload', label: 'Upload', short: 'Upload', icon: ImagePlus },
  { id: 'transitions', label: 'Transitions', short: 'Fade', icon: Film },
  { id: 'hook', label: 'AI hook', short: 'Hook', icon: Sparkles },
  { id: 'broll', label: 'B-Roll', short: 'B-Roll', icon: Clapperboard },
  { id: 'music', label: 'Music', short: 'Music', icon: Music },
];

const STOP = new Set(['the', 'and', 'for', 'that', 'with', 'this', 'from', 'your', 'have', 'are', 'was']);

function hookTitle(clip: Clip): string {
  return clip.words.slice(0, 8).map((word) => word.text).join(' ').trim() || 'Untitled clip';
}

export function Editor({
  projectId,
  caps,
  onBack,
}: {
  projectId: string;
  caps: Capabilities | null;
  onBack: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [clipIndex, setClipIndex] = useState(1);
  const [ratio, setRatio] = useState('9:16');
  const [layout, setLayout] = useState<'Fill' | 'Split' | 'Fit'>('Fill');
  const [trackOn, setTrackOn] = useState(true);
  const [brand, setBrand] = useState<Brand>(DEFAULT_BRAND);
  const [reframe, setReframe] = useState<Reframe>(DEFAULT_REFRAME);
  const [audio, setAudio] = useState<AudioOptions>(DEFAULT_AUDIO);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [wordEdits, setWordEdits] = useState<string[] | null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [preview, setPreview] = useState('');
  const [status, setStatus] = useState('Loading project…');
  const [tool, setTool] = useState<Tool>('caption');
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [frames, setFrames] = useState<string[]>([]);
  const [editWord, setEditWord] = useState<{ index: number; text: string } | null>(null);
  const [transition, setTransition] = useState<'cut' | 'fade' | 'zoom'>('cut');
  const [useIntro, setUseIntro] = useState(false);
  const [useOutro, setUseOutro] = useState(false);
  const [brollOn, setBrollOn] = useState(false);
  const [brollStart, setBrollStart] = useState(0);
  const [brollEnd, setBrollEnd] = useState(2);
  const [social, setSocial] = useState<{ caption: string; hashtags: string[] } | null>(null);
  const [resolution, setResolution] = useState<'720p' | '1080p' | '1440p' | '4k'>('1080p');
  const [planPlatform, setPlanPlatform] = useState('youtube');
  const [planWhen, setPlanWhen] = useState('');
  const dragLogo = useRef<{ ox: number; oy: number; sx: number; sy: number; mode: 'move' | 'resize' } | null>(null);

  const clip = clips[clipIndex - 1];
  const words = useMemo(() => {
    if (!clip) return [];
    return clip.words.map((word, index) => ({ ...word, text: wordEdits?.[index] ?? word.text }));
  }, [clip, wordEdits]);

  const load = useCallback(async () => {
    const info = await api.getProject(projectId);
    setProject(info);
    setKit(await api.getBrandKit().catch(() => null));
    if (info.status !== 'complete') {
      setStatus(info.error || `Project is ${info.status}`);
      return;
    }
    const [nextClips, nextRevs] = await Promise.all([api.getClips(projectId), api.getRevisions(projectId)]);
    setClips(nextClips);
    setRevisions(nextRevs);
    const first = nextClips[0];
    if (first) {
      setClipIndex(1);
      setSegments([{ start: first.start, end: first.end }]);
      setPreview(`/projects/${projectId}/clips/1/download`);
      setStatus('Loaded original clip');
    }
  }, [projectId]);

  useEffect(() => {
    void load().catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Could not load project'));
  }, [load]);

  useEffect(() => {
    if (!kit) return;
    setBrand((prev) => ({
      ...prev,
      style: kit.caption_style,
      accent: kit.accent,
      highlight: kit.highlight,
      font_size: kit.font_size,
      weight: kit.weight,
      position: kit.position,
      watermark: kit.watermark,
      watermark_logo: kit.watermark_logo,
      custom_logo: kit.custom_logo && Boolean(kit.assets.logo),
      logo_x: kit.logo_x,
      logo_y: kit.logo_y,
      logo_scale: kit.logo_scale,
    }));
    setAudio((prev) => ({ ...prev, music_volume: kit.music_volume, music_duck: kit.music_duck }));
  }, [kit]);

  useEffect(() => {
    if (!clip) return;
    setSegments([{ start: clip.start, end: clip.end }]);
    setWordEdits(null);
    setPreview(`/projects/${projectId}/clips/${clipIndex}/download`);
    setBrand((prev) => ({ ...prev, hook_text: prev.hook_text || hookTitle(clip) }));
    void api.getTracking(projectId, clipIndex, ratio).then(setTracking).catch(() => setTracking(null));
    void api.socialCopy(projectId, clipIndex).then(setSocial).catch(() => setSocial(null));
  }, [clip, clipIndex, projectId, ratio]);

  useEffect(() => {
    const mode = layout === 'Split' ? 'split' : layout === 'Fit' ? 'fit' : trackOn ? 'auto' : 'manual';
    setReframe((prev) => ({ ...prev, mode }));
  }, [layout, trackOn]);

  useEffect(() => {
    if (!preview) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(preview, { credentials: 'include' });
        const buffer = await response.arrayBuffer();
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(buffer.slice(0));
        const data = decoded.getChannelData(0);
        const buckets = 180;
        const size = Math.max(1, Math.floor(data.length / buckets));
        const next: number[] = [];
        for (let i = 0; i < buckets; i += 1) {
          let peak = 0;
          for (let j = 0; j < size; j += 1) peak = Math.max(peak, Math.abs(data[i * size + j] || 0));
          next.push(peak);
        }
        if (!cancelled) setPeaks(next);
        await ctx.close();
      } catch {
        if (!cancelled) setPeaks([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [preview]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !preview) return;
    const capture = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 80;
      canvas.height = 46;
      const ctx = canvas.getContext('2d');
      if (!ctx || !video.duration) return;
      const shots: string[] = [];
      const count = 12;
      for (let i = 0; i < count; i += 1) {
        video.currentTime = (video.duration * i) / count;
        await new Promise((resolve) => {
          const done = () => {
            video.removeEventListener('seeked', done);
            resolve(null);
          };
          video.addEventListener('seeked', done);
        });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        shots.push(canvas.toDataURL('image/jpeg', 0.6));
      }
      setFrames(shots);
      video.currentTime = 0;
    };
    const onMeta = () => {
      setDuration(video.duration || 0);
      void capture();
    };
    video.addEventListener('loadedmetadata', onMeta);
    return () => video.removeEventListener('loadedmetadata', onMeta);
  }, [preview]);

  const activeWord = words.find((word) => current + (clip?.start ?? 0) >= word.start && current + (clip?.start ?? 0) <= word.end);

  async function saveRevision() {
    if (!clip) return;
    if (!isHexColor(brand.accent) || !isHexColor(brand.highlight)) {
      setStatus('Colors must be 6-digit hex values');
      return;
    }
    const body: Record<string, unknown> = {
      ratio,
      resolution,
      brand,
      reframe,
      audio,
      transition,
      use_intro: useIntro,
      use_outro: useOutro,
      broll_asset: brollOn ? (kit?.assets.broll || 'broll') : '',
      broll_start: brollStart,
      broll_end: brollEnd,
      ...(wordEdits ? { words: wordEdits } : {}),
    };
    const timeline = segments.length > 1;
    if (timeline) body.segments = segments;
    else {
      body.start = segments[0]?.start ?? clip.start;
      body.end = segments[0]?.end ?? clip.end;
    }
    setStatus('Rendering revision…');
    try {
      const result = await api.saveEdit(projectId, clipIndex, body, timeline);
      setPreview(result.download);
      setRevisions(await api.getRevisions(projectId));
      setStatus(`Saved revision ${shortId(result.revision)}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Render failed');
    }
  }

  async function uploadAsset(kind: 'logo' | 'intro' | 'outro' | 'music' | 'broll') {
    const file = await pickLocalFile(kind === 'logo' ? 'logo' : kind === 'music' ? 'audio' : 'media');
    if (!file) return;
    try {
      setKit(await api.uploadBrandAsset(kind, file));
      setStatus(`${kind} uploaded to the brand kit`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Upload failed');
    }
  }

  function applyWord(everywhere: boolean) {
    if (!clip || !editWord) return;
    const next = (wordEdits ?? clip.words.map((word) => word.text)).slice();
    const original = clip.words[editWord.index]?.text;
    if (everywhere && original) {
      for (let i = 0; i < next.length; i += 1) {
        if (clip.words[i]?.text === original) next[i] = editWord.text;
      }
    } else {
      next[editWord.index] = editWord.text;
    }
    setWordEdits(next);
    setEditWord(null);
  }

  if (!project) return <p className="text-zinc-400">{status}</p>;
  if (project.status !== 'complete') {
    return (
      <div className="space-y-3">
        <button type="button" onClick={onBack} className="text-sm text-zinc-400">Back to projects</button>
        <p>{status}</p>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-5.25rem)] flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button type="button" onClick={onBack} className="text-sm text-zinc-400">Projects</button>
          <div className="flex gap-2 overflow-x-auto">
            {clips.map((item, index) => {
              const n = index + 1;
              return (
                <button key={n} type="button" onClick={() => setClipIndex(n)} className={`shrink-0 rounded-xl border px-3 py-2 text-left ${clipIndex === n ? 'border-white bg-white/10' : 'border-white/[0.08] bg-[#141417]'}`}>
                  <p className="text-xs font-mono text-zinc-400">#{n} · {item.score ?? '—'}</p>
                  <p className="text-sm max-w-[180px] truncate">{hookTitle(item)}</p>
                  <p className="text-[11px] text-zinc-500">{formatDuration(item.start, item.end)}</p>
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void saveRevision()} className="rounded-full bg-white text-black px-4 py-2 text-sm font-semibold">Save revision</button>
          <a className="rounded-full border border-white/15 px-3 py-2 text-sm" href={preview} download>MP4</a>
          <button type="button" className="rounded-full border border-white/15 px-3 py-2 text-sm" onClick={() => void api.exportZip(projectId, clips.map((_, i) => i + 1)).then((blob) => api.downloadBlob(blob, `clipper-${shortId(projectId)}.zip`))}>ZIP</button>
          <button type="button" className="rounded-full border border-white/15 px-3 py-2 text-sm" onClick={() => void api.exportXml(projectId, clipIndex, { segments, ratio, fps: 30 }).then((blob) => api.downloadBlob(blob, `clipper-${shortId(projectId)}-clip-${clipIndex}.xml`))}>XML</button>
        </div>
      </div>
      <p className="text-xs text-zinc-500">{status}{tracking ? ` · ${tracking.detector || 'tracking'} ${tracking.tracking_confidence ?? ''}` : ''}</p>

      <div className="flex-1 min-h-0 grid grid-cols-[280px_minmax(0,1fr)_280px] gap-3">
        <aside className="rounded-2xl border border-white/[0.08] bg-[#141417] p-3 overflow-auto">
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500 mb-3">Transcript</p>
          <div className="flex flex-wrap gap-1.5 relative">
            {words.map((word, index) => {
              const keyword = word.text.replace(/[^A-Za-z]/g, '').length >= 5 && !STOP.has(word.text.toLowerCase());
              const active = activeWord === word || (activeWord && activeWord.start === word.start);
              return (
                <button
                  key={`${word.start}-${index}`}
                  type="button"
                  className={`rounded-md px-1.5 py-0.5 text-sm ${active ? 'bg-white text-black' : keyword ? 'text-lime-300' : 'text-zinc-200'} hover:bg-white/10`}
                  onClick={() => {
                    if (videoRef.current && clip) videoRef.current.currentTime = Math.max(0, word.start - clip.start);
                  }}
                  onDoubleClick={() => setEditWord({ index, text: word.text })}
                >
                  {word.text}
                </button>
              );
            })}
          </div>
          {editWord ? (
            <div className="mt-3 rounded-xl border border-white/10 bg-black p-3 space-y-2">
              <input className="w-full rounded-lg bg-[#141417] border border-white/10 px-2 py-1.5 text-sm" value={editWord.text} onChange={(e) => setEditWord({ ...editWord, text: e.target.value })} />
              <div className="flex gap-2">
                <button type="button" className="rounded-full bg-white text-black px-3 py-1 text-xs font-semibold" onClick={() => applyWord(false)}>Correct</button>
                <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-xs" onClick={() => applyWord(true)}>Correct everywhere</button>
                <button type="button" className="text-xs text-zinc-400" onClick={() => setEditWord(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-zinc-500">Click a word to seek. Double-click to correct captions, then save a revision.</p>
          )}
        </aside>

        <section className="min-w-0 flex flex-col gap-3">
          <div className="flex items-center justify-center gap-2">
            {(['9:16', '1:1', '16:9'] as const).map((item) => (
              <button key={item} type="button" onClick={() => setRatio(item)} className={`rounded-full px-3 py-1 text-xs ${ratio === item ? 'bg-white text-black' : 'border border-white/10'}`}>{item}</button>
            ))}
            <select className="rounded-full bg-[#141417] border border-white/10 px-3 py-1 text-xs" value={layout} onChange={(e) => setLayout(e.target.value as typeof layout)}>
              <option>Fill</option>
              <option>Split</option>
              <option>Fit</option>
            </select>
            <button type="button" onClick={() => setTrackOn((value) => !value)} className={`rounded-full px-3 py-1 text-xs ${trackOn ? 'bg-lime-400 text-black' : 'border border-white/10'}`}>
              Track: {trackOn ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="glow-card flex-1 min-h-0 rounded-[28px] border border-white/[0.08] grid place-items-center p-4">
            <div
              ref={stageRef}
              className="relative bg-black rounded-2xl overflow-hidden"
              style={{ aspectRatio: ratio.replace(':', ' / '), height: '100%', maxHeight: '100%', width: 'auto', maxWidth: '100%' }}
              onMouseMove={(event) => {
                if (!dragLogo.current || !stageRef.current) return;
                const rect = stageRef.current.getBoundingClientRect();
                const dx = (event.clientX - dragLogo.current.sx) / rect.width;
                const dy = (event.clientY - dragLogo.current.sy) / rect.height;
                if (dragLogo.current.mode === 'move') {
                  setBrand((prev) => ({
                    ...prev,
                    custom_logo: true,
                    logo_x: Math.min(1, Math.max(0, dragLogo.current!.ox + dx)),
                    logo_y: Math.min(1, Math.max(0, dragLogo.current!.oy + dy)),
                  }));
                } else {
                  setBrand((prev) => ({ ...prev, custom_logo: true, logo_scale: Math.min(0.5, Math.max(0.05, dragLogo.current!.ox + dx)) }));
                }
              }}
              onMouseUp={() => { dragLogo.current = null; }}
              onMouseLeave={() => { dragLogo.current = null; }}
            >
              {preview ? (
                <video
                  ref={videoRef}
                  key={preview}
                  src={preview}
                  className="w-full h-full object-contain bg-black"
                  onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                />
              ) : null}
              <div className={`absolute left-3 right-3 text-center font-extrabold leading-tight ${brand.position === 'top' ? 'top-8' : brand.position === 'middle' ? 'top-1/2 -translate-y-1/2' : 'bottom-10'}`} style={{ fontSize: Math.max(16, brand.font_size / 3) }}>
                {words.filter((word) => Math.abs((word.start - (clip?.start ?? 0)) - current) < 1.2).slice(0, 8).map((word, index) => (
                  <span key={`${word.start}-${index}`} style={{ color: activeWord?.start === word.start ? brand.highlight : '#fff' }}>{word.text} </span>
                ))}
              </div>
              {brand.hook_text ? (
                <div className={`absolute left-3 right-3 text-center font-black ${brand.hook_position === 'bottom' ? 'bottom-24' : brand.hook_position === 'middle' ? 'top-1/3' : 'top-4'}`}>{brand.hook_text}</div>
              ) : null}
              {(brand.custom_logo && kit?.assets.logo) || brand.watermark_logo ? (
                <img
                  src={brand.custom_logo && kit?.assets.logo ? '/api/brand-kit/assets/logo' : '/brand/clipper-lockup.png'}
                  alt=""
                  className="absolute cursor-move"
                  style={{ left: `${brand.logo_x * 100}%`, top: `${brand.logo_y * 100}%`, width: `${brand.logo_scale * 100}%` }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    dragLogo.current = { ox: brand.logo_x, oy: brand.logo_y, sx: event.clientX, sy: event.clientY, mode: 'move' };
                  }}
                />
              ) : null}
              {brand.custom_logo && kit?.assets.logo ? (
                <button
                  type="button"
                  className="absolute w-3 h-3 bg-white rounded-sm"
                  style={{ left: `calc(${brand.logo_x * 100}% + ${brand.logo_scale * 100}% - 6px)`, top: `calc(${brand.logo_y * 100}% + 8%)` }}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    dragLogo.current = { ox: brand.logo_scale, oy: brand.logo_y, sx: event.clientX, sy: event.clientY, mode: 'resize' };
                  }}
                />
              ) : null}
            </div>
          </div>
        </section>

        <aside className="flex gap-2 min-h-0">
          <div className="w-16 shrink-0 rounded-2xl border border-white/[0.08] bg-[#141417] py-2 flex flex-col items-center gap-1">
            {TOOLS.map((item) => {
              const Icon = item.icon;
              return (
                <button key={item.id} type="button" title={item.label} onClick={() => setTool(item.id)} className={`w-12 rounded-xl py-2 text-[10px] ${tool === item.id ? 'bg-white text-black' : 'text-zinc-400 hover:bg-white/5'}`}>
                  <Icon className="w-4 h-4 mx-auto mb-1" />
                  {item.short}
                </button>
              );
            })}
          </div>
          <div className="flex-1 rounded-2xl border border-white/[0.08] bg-[#141417] p-3 overflow-auto text-sm space-y-3">
            {tool === 'enhance' && (
              <>
                <p className="font-semibold">AI enhance</p>
                <label className="flex items-center gap-2"><input type="checkbox" checked={audio.denoise} onChange={(e) => setAudio({ ...audio, denoise: e.target.checked })} disabled={!caps?.ffmpeg.afftdn} /> Speech denoise</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={audio.loudnorm} onChange={(e) => setAudio({ ...audio, loudnorm: e.target.checked })} disabled={!caps?.ffmpeg.loudnorm} /> Loudness -14 LUFS</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={audio.remove_silence} onChange={(e) => setAudio({ ...audio, remove_silence: e.target.checked })} /> Remove silence</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={audio.remove_fillers} onChange={(e) => setAudio({ ...audio, remove_fillers: e.target.checked })} /> Remove filler words</label>
                <p className="text-xs text-zinc-500">{caps?.features.audio_cleanup ? 'These options are applied by FFmpeg on the next revision.' : 'Some FFmpeg audio filters are unavailable on this machine.'}</p>
              </>
            )}
            {tool === 'caption' && (
              <>
                <div className="flex items-center justify-between"><p className="font-semibold">Caption</p><span className="flex gap-2 text-[11px] font-mono"><a href={api.captionsSrtUrl(projectId, clipIndex)} download className="text-lime-300 hover:underline">SRT</a><a href={api.captionsVttUrl(projectId, clipIndex)} download className="text-lime-300 hover:underline">VTT</a></span></div>
                <select className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" value={brand.style} onChange={(e) => setBrand({ ...brand, style: e.target.value as Brand['style'] })}>
                  <option value="karaoke">Karaoke</option>
                  <option value="clean">Clean</option>
                  <option value="bold">Bold</option>
                  <option value="pop">Pop</option>
                  <option value="bounce">Bounce</option>
                  <option value="box-highlight">Box highlight</option>
                </select>
                <label className="block text-xs">Highlight <input type="color" value={brand.highlight} onChange={(e) => setBrand({ ...brand, highlight: e.target.value.toUpperCase(), accent: e.target.value.toUpperCase() })} /></label>
                <label className="block text-xs">Size {brand.font_size}<input className="w-full" type="range" min={24} max={120} value={brand.font_size} onChange={(e) => setBrand({ ...brand, font_size: Number(e.target.value) })} /></label>
                <select className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" value={brand.position} onChange={(e) => setBrand({ ...brand, position: e.target.value as Brand['position'] })}>
                  <option value="bottom">Bottom</option>
                  <option value="middle">Middle</option>
                  <option value="top">Top</option>
                </select>
                <select className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" value={brand.weight} onChange={(e) => setBrand({ ...brand, weight: e.target.value as Brand['weight'] })}>
                  <option value="bold">Bold</option>
                  <option value="regular">Regular</option>
                </select>
              </>
            )}
            {tool === 'text' && (
              <>
                <p className="font-semibold">Hook title</p>
                <input className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" value={brand.hook_text} onChange={(e) => setBrand({ ...brand, hook_text: e.target.value })} />
                <select className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" value={brand.hook_position} onChange={(e) => setBrand({ ...brand, hook_position: e.target.value as Brand['hook_position'] })}>
                  <option value="top">Top</option>
                  <option value="middle">Middle</option>
                  <option value="bottom">Bottom</option>
                </select>
                <input className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" placeholder="Watermark text" value={brand.watermark} onChange={(e) => setBrand({ ...brand, watermark: e.target.value })} />
              </>
            )}
            {tool === 'upload' && (
              <>
                <p className="font-semibold">Upload</p>
                <button type="button" className="w-full rounded-lg border border-white/10 py-2" onClick={() => void uploadAsset('logo')}>Upload brand logo PNG</button>
                <button type="button" className="w-full rounded-lg border border-white/10 py-2" onClick={() => void uploadAsset('intro')}>Upload intro clip</button>
                <button type="button" className="w-full rounded-lg border border-white/10 py-2" onClick={() => void uploadAsset('outro')}>Upload outro clip</button>
                <label className="flex items-center gap-2"><input type="checkbox" checked={brand.custom_logo} onChange={(e) => setBrand({ ...brand, custom_logo: e.target.checked })} disabled={!kit?.assets.logo} /> Use uploaded logo</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={brand.watermark_logo} onChange={(e) => setBrand({ ...brand, watermark_logo: e.target.checked })} /> Official CLIPPER mark</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={useIntro} onChange={(e) => setUseIntro(e.target.checked)} disabled={!kit?.assets.intro} /> Attach intro</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={useOutro} onChange={(e) => setUseOutro(e.target.checked)} disabled={!kit?.assets.outro} /> Attach outro</label>
                <p className="text-xs text-zinc-500">Logo: {kit?.assets.logo || 'none uploaded'} · Intro: {kit?.assets.intro || 'none'} · Outro: {kit?.assets.outro || 'none'}</p>
              </>
            )}
            {tool === 'transitions' && (
              <>
                <p className="font-semibold">Transitions</p>
                {(['cut', 'fade', 'zoom'] as const).map((item) => (
                  <button key={item} type="button" onClick={() => setTransition(item)} className={`w-full rounded-lg py-2 capitalize ${transition === item ? 'bg-white text-black' : 'border border-white/10'}`}>{item}</button>
                ))}
                <p className="text-xs text-zinc-500">Fade and zoom apply when the timeline has more than one segment. Split the clip first.</p>
              </>
            )}
            {tool === 'hook' && (
              <>
                <p className="font-semibold">AI hook</p>
                <p className="text-xs text-zinc-400">Score {clip?.score ?? '—'} · {clip?.scoring_mode || 'CLIPPER scoring'}</p>
                <p className="text-sm">{hookTitle(clip!)}</p>
                <p className="text-xs text-zinc-300 whitespace-pre-wrap">{social ? `${social.caption} ${social.hashtags.join(' ')}` : 'Social copy loads from /social-copy.'}</p>
                <button type="button" className="w-full rounded-lg bg-white text-black py-2 font-semibold" onClick={() => social && setBrand({ ...brand, hook_text: hookTitle(clip!) })}>Use hook title</button>
              </>
            )}
            {tool === 'broll' && (
              <>
                <p className="font-semibold">B-Roll</p>
                {kit?.assets.broll ? (
                  <>
                    <p className="text-xs text-zinc-400">Uploaded asset: {kit.assets.broll}</p>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={brollOn} onChange={(e) => setBrollOn(e.target.checked)} /> Insert B-roll overlay</label>
                    <label className="block text-xs">Start {brollStart.toFixed(1)}s<input className="w-full" type="range" min={0} max={Math.max(1, duration)} step={0.1} value={brollStart} onChange={(e) => setBrollStart(Number(e.target.value))} /></label>
                    <label className="block text-xs">End {brollEnd.toFixed(1)}s<input className="w-full" type="range" min={0} max={Math.max(1, duration)} step={0.1} value={brollEnd} onChange={(e) => setBrollEnd(Number(e.target.value))} /></label>
                  </>
                ) : (
                  <p className="text-xs text-amber-200">No B-roll asset uploaded yet. Upload a cutaway clip to insert it on the next revision.</p>
                )}
                <button type="button" className="w-full rounded-lg border border-white/10 py-2" onClick={() => void uploadAsset('broll')}>Upload B-roll</button>
              </>
            )}
            {tool === 'music' && (
              <>
                <p className="font-semibold">Music</p>
                {kit?.assets.music ? <p className="text-xs text-zinc-400">Uploaded: {kit.assets.music}</p> : <p className="text-xs text-amber-200">No music uploaded yet.</p>}
                <button type="button" className="w-full rounded-lg border border-white/10 py-2" onClick={() => void uploadAsset('music')}>Upload music</button>
                <label className="flex items-center gap-2"><input type="checkbox" checked={audio.music} onChange={(e) => setAudio({ ...audio, music: e.target.checked })} disabled={!kit?.assets.music} /> Mix into export</label>
                <label className="block text-xs">Volume {audio.music_volume.toFixed(2)}<input className="w-full" type="range" min={0} max={1} step={0.01} value={audio.music_volume} onChange={(e) => setAudio({ ...audio, music_volume: Number(e.target.value) })} /></label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={audio.music_duck} onChange={(e) => setAudio({ ...audio, music_duck: e.target.checked })} /> Duck under speech</label>
              </>
            )}
            <div className="border-t border-white/10 pt-3 space-y-2">
              <p className="text-xs text-zinc-500">Export settings</p>
              <select className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" value={resolution} onChange={(e) => setResolution(e.target.value as typeof resolution)}>
                <option value="720p">720p</option>
                <option value="1080p">1080p</option>
                <option value="1440p">1440p</option>
                <option value="4k">4K</option>
              </select>
              <select className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" value={planPlatform} onChange={(e) => setPlanPlatform(e.target.value)}>
                <option value="youtube">YouTube Shorts</option>
                <option value="tiktok">TikTok</option>
                <option value="instagram">Instagram Reels</option>
                <option value="linkedin">LinkedIn</option>
                <option value="x">X</option>
                <option value="facebook">Facebook</option>
              </select>
              <input className="w-full rounded-lg bg-black border border-white/10 px-2 py-1.5" type="datetime-local" value={planWhen} onChange={(e) => setPlanWhen(e.target.value)} />
              <button type="button" className="w-full rounded-lg border border-white/10 py-1.5" onClick={() => {
                if (!planWhen) { setStatus('Choose a future schedule time'); return; }
                void api.createPlan(projectId, clipIndex, { platform: planPlatform, caption: social?.caption || hookTitle(clip!), scheduled_at: new Date(planWhen).toISOString() })
                  .then(() => setStatus('Publishing plan saved locally'))
                  .catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Plan failed'));
              }}>Schedule clip</button>
              {revisions[0] ? <p className="text-[11px] text-zinc-500">Latest revision {shortId(revisions[0].revision)}</p> : null}
            </div>
          </div>
        </aside>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#141417]">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-white/[0.06]">
          <button type="button" className="text-xs text-zinc-400" onClick={() => setTimelineOpen((value) => !value)}>{timelineOpen ? 'Hide timeline' : 'Show timeline'}</button>
          {timelineOpen ? (
            <>
              <button type="button" className="rounded-lg border border-white/10 px-2 py-1 text-xs flex items-center gap-1" onClick={() => {
                const playhead = (clip?.start ?? 0) + (videoRef.current?.currentTime ?? 0);
                const next = splitSegment(segments, playhead);
                if (!next) setStatus('Move the playhead at least 0.50s inside a segment to split.');
                else setSegments(next);
              }}><Scissors className="w-3 h-3" /> Split</button>
              <button type="button" className="rounded-lg border border-white/10 px-2 py-1 text-xs" disabled={segments.length < 2} onClick={() => setSegments((prev) => prev.slice(0, -1))}>Delete</button>
              <button type="button" className="rounded-lg border border-white/10 px-2 py-1 text-xs" onClick={() => setAudio((prev) => ({ ...prev, mute: !prev.mute }))}>{audio.mute ? 'Unmute' : 'Mute'}</button>
              <button type="button" className="w-8 h-8 rounded-full bg-white text-black grid place-items-center" onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                if (video.paused) void video.play();
                else video.pause();
              }}>{playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</button>
              <span className="font-mono text-xs text-zinc-300">{formatTimecode(current)} / {formatTimecode(duration)}</span>
              <input className="ml-auto w-32" type="range" min={1} max={4} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
              <Download className="w-3.5 h-3.5 text-zinc-500" />
            </>
          ) : null}
        </div>
        {timelineOpen ? (
          <div className="p-3 overflow-x-auto">
            <div className="relative" style={{ width: `${zoom * 100}%`, minWidth: '100%' }}>
              <div className="flex justify-between text-[10px] font-mono text-zinc-500 mb-1">
                {Array.from({ length: 9 }, (_, i) => <span key={i}>{formatTimecode((duration * i) / 8)}</span>)}
              </div>
              <div className="flex h-12 rounded-lg overflow-hidden border border-white/10">
                {(frames.length ? frames : Array.from({ length: 12 }, () => '')).map((src, index) => (
                  <div key={index} className="flex-1 bg-black relative">
                    {src ? <img src={src} alt="" className="w-full h-full object-cover" /> : null}
                    <span className="absolute bottom-0.5 left-0.5 text-[9px] bg-black/60 px-1 rounded">{layout}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 h-10 flex items-end gap-px">
                {(peaks.length ? peaks : Array.from({ length: 80 }, () => 0)).map((peak, index) => (
                  <div key={index} className="flex-1 bg-lime-400/70" style={{ height: `${Math.max(8, peak * 100)}%` }} />
                ))}
              </div>
              {!peaks.length ? <p className="text-[11px] text-zinc-500 mt-1">No decoded audio peaks for this preview. Silent sources stay empty.</p> : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
