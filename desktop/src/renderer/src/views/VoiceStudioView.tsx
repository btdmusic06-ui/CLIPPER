import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Loader2, Mic, Pause, Play, RefreshCw, Search } from 'lucide-react';
import * as api from '../lib/api';
import type { Capabilities, StudioVoice } from '../lib/types';

const PREVIEW_LINES: Record<string, string> = {
  en: 'Hi! This is how I sound reading your script.',
  es: '¡Hola! Así sueno leyendo tu guion.',
  fr: 'Bonjour ! Voici ma voix quand je lis ton texte.',
  de: 'Hallo! So klinge ich, wenn ich dein Skript lese.',
  it: 'Ciao! Ecco come suono mentre leggo il tuo testo.',
  pt: 'Olá! É assim que eu soo lendo o seu roteiro.',
  nl: 'Hoi! Zo klink ik als ik je tekst voorlees.',
  pl: 'Cześć! Tak brzmię, czytając twój tekst.',
  tr: 'Merhaba! Metnini okurken sesim böyle.',
  ru: 'Привет! Вот как я звучу, читая твой текст.',
  ar: 'مرحبًا! هكذا يبدو صوتي وأنا أقرأ نصك.',
  hi: 'नमस्ते! आपकी स्क्रिप्ट पढ़ते हुए मेरी आवाज़ ऐसी लगती है।',
  ja: 'こんにちは。台本を読むと、こんな声になります。',
  ko: '안녕하세요! 대본을 읽으면 이런 목소리예요.',
  zh: '你好！这就是我朗读你的脚本时的声音。',
  sw: 'Habari! Hivi ndivyo sauti yangu inavyosikika nikisoma maandishi yako.',
};

const STYLE_FILTERS = ['Narration', 'Conversational', 'Multilingual', 'Characters', 'Energetic', 'Accents'];

function previewLine(voice: StudioVoice, text: string): string {
  const typed = text.trim().split(/(?<=[.!?])\s+/)[0]?.slice(0, 160).trim();
  if (typed) return typed;
  return PREVIEW_LINES[voice.language_code] ?? PREVIEW_LINES.en ?? 'Hi! This is how I sound.';
}

function defaultLanguage(): string {
  const code = (typeof navigator !== 'undefined' ? navigator.language : 'en').split('-')[0]?.toLowerCase();
  return code || 'en';
}

export function VoiceStudioView({
  caps,
  offline,
  initialText = '',
  onNotify,
}: {
  caps: Capabilities | null;
  offline: boolean;
  initialText?: string;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const supported = caps?.features?.voice_studio === true;
  const [voices, setVoices] = useState<StudioVoice[]>([]);
  const [maxText, setMaxText] = useState(5000);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const [language, setLanguage] = useState(defaultLanguage);
  const [gender, setGender] = useState<'all' | 'female' | 'male'>('all');
  const [style, setStyle] = useState('');
  const [query, setQuery] = useState('');
  const [voiceId, setVoiceId] = useState('');
  const [text, setText] = useState(initialText);
  const [rate, setRate] = useState(0);
  const [pitch, setPitch] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ url: string; blob: Blob; voice: string } | null>(null);
  const [previewing, setPreviewing] = useState('');
  const [playing, setPlaying] = useState('');
  const previews = useRef(new Map<string, string>());
  const player = useRef<HTMLAudioElement | null>(null);

  async function load(refresh = false) {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api.listStudioVoices(refresh);
      setVoices(data.voices);
      setMaxText(data.max_text || 5000);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load the voices.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (supported && !offline) void load();
  }, [supported, offline]);

  useEffect(() => {
    const cache = previews.current;
    return () => {
      player.current?.pause();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  const languages = useMemo(() => {
    const byCode = new Map<string, string>();
    for (const voice of voices) {
      if (!byCode.has(voice.language_code)) byCode.set(voice.language_code, voice.language.replace(/\s*\(.*\)$/, ''));
    }
    return [...byCode.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [voices]);

  useEffect(() => {
    if (languages.length && !languages.some(([code]) => code === language)) setLanguage('en');
  }, [languages, language]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return voices.filter((voice) => {
      if (language !== 'all' && voice.language_code !== language) return false;
      if (gender !== 'all' && voice.gender !== gender) return false;
      if (style && !voice.styles.includes(style)) return false;
      if (q && !`${voice.name} ${voice.language} ${voice.personalities.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [voices, language, gender, style, query]);

  useEffect(() => {
    if (!filtered.length) return;
    if (!filtered.some((voice) => voice.id === voiceId)) {
      const preferred = filtered.find((voice) => voice.styles.includes('Multilingual')) || filtered[0]!;
      setVoiceId(preferred.id);
    }
  }, [filtered, voiceId]);

  const selected = voices.find((voice) => voice.id === voiceId) || null;

  function play(id: string, url: string) {
    player.current?.pause();
    const audio = new Audio(url);
    player.current = audio;
    setPlaying(id);
    audio.onended = () => setPlaying('');
    void audio.play().catch(() => setPlaying(''));
  }

  async function preview(voice: StudioVoice) {
    if (playing === voice.id) {
      player.current?.pause();
      setPlaying('');
      return;
    }
    const line = previewLine(voice, text);
    const key = `${voice.id}|${line}`;
    const cached = previews.current.get(key);
    if (cached) {
      play(voice.id, cached);
      return;
    }
    setPreviewing(voice.id);
    try {
      const blob = await api.speakText({ text: line, voice: voice.id, rate, pitch });
      const url = URL.createObjectURL(blob);
      previews.current.set(key, url);
      play(voice.id, url);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'The preview could not be made.', 'error');
    } finally {
      setPreviewing('');
    }
  }

  async function generate() {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const blob = await api.speakText({ text, voice: selected.id, rate, pitch });
      setResult({ url: URL.createObjectURL(blob), blob, voice: selected.name });
      onNotify('Voiceover ready.', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The voiceover could not be made.');
    } finally {
      setBusy(false);
    }
  }

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors ${
      active ? 'border-white/25 bg-white text-canvas' : 'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20 hover:text-white'
    }`;

  if (!supported || offline) {
    return (
      <div className="mx-auto max-w-3xl pb-10">
        <h2 className="text-2xl font-bold tracking-tight text-white">Voice Studio</h2>
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-layer-1 p-8 text-center">
          <Mic className="mx-auto h-8 w-8 text-zinc-500" />
          <p className="mt-3 text-sm font-medium text-white">
            {offline ? 'Voice Studio needs the video engine to be running.' : 'Voice Studio is not on this server yet.'}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {offline ? 'Restart the engine and try again.' : 'Use it in the CLIPEX desktop app, which brings its own engine.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Voice Studio</h2>
        <p className="mt-1 text-sm text-zinc-400">Type a script, pick a voice, and download the voiceover as an MP3.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
          <label className="block">
            <span className="text-xs font-medium text-zinc-300">Script</span>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value.slice(0, maxText))}
              rows={10}
              placeholder="Type or paste what you want read aloud…"
              className="mt-2 w-full resize-y rounded-xl border border-white/[0.09] bg-layer-3 p-3 text-[13.5px] leading-relaxed text-white placeholder:text-zinc-500 outline-none focus:border-white/25"
            />
            <span className="mt-1 block text-right font-mono text-[11px] text-zinc-500">
              {text.length.toLocaleString()} / {maxText.toLocaleString()}
            </span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs text-zinc-300">
              <span className="flex justify-between">
                <span className="font-medium">Speed</span>
                <span className="font-mono text-zinc-500">{rate > 0 ? `+${rate}` : rate}%</span>
              </span>
              <input type="range" min={-50} max={100} step={5} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="mt-2 w-full accent-sky-400" />
            </label>
            <label className="block text-xs text-zinc-300">
              <span className="flex justify-between">
                <span className="font-medium">Pitch</span>
                <span className="font-mono text-zinc-500">{pitch > 0 ? `+${pitch}` : pitch} Hz</span>
              </span>
              <input type="range" min={-50} max={50} step={5} value={pitch} onChange={(e) => setPitch(Number(e.target.value))} className="mt-2 w-full accent-sky-400" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy || !selected || !text.trim()}
              onClick={() => void generate()}
              className="studio-cta inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-[13px] font-semibold text-canvas transition-colors hover:bg-zinc-200 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
              {busy ? 'Making voiceover…' : 'Make voiceover'}
            </button>
            {selected ? (
              <span className="text-xs text-zinc-400">
                Voice: <span className="font-medium text-zinc-200">{selected.name}</span> · {selected.language}
              </span>
            ) : null}
          </div>
          {error ? <p className="text-xs text-rose-300">{error}</p> : null}

          {result ? (
            <div className="space-y-3 rounded-xl border border-white/[0.08] bg-layer-2 p-4">
              <p className="text-xs font-medium text-zinc-200">Voiceover · {result.voice}</p>
              <audio controls src={result.url} className="w-full" />
              <button
                type="button"
                onClick={() => api.downloadBlob(result.blob, `clipex-voiceover-${result.voice.toLowerCase().replace(/\s+/g, '-')}.mp3`)}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] bg-layer-3 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-white/25"
              >
                <Download className="h-3.5 w-3.5" /> Download MP3
              </button>
            </div>
          ) : null}
        </section>

        <section className="space-y-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Voices</h3>
            <span className="font-mono text-[11px] text-zinc-500">
              {filtered.length} of {voices.length}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              aria-label="Language"
              className="rounded-lg border border-white/[0.09] bg-layer-3 px-2.5 py-1.5 text-xs text-white outline-none focus:border-white/25"
            >
              <option value="all">All languages</option>
              {languages.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
            <label className="flex min-w-[140px] flex-1 items-center gap-2 rounded-lg border border-white/[0.09] bg-layer-3 px-2.5 py-1.5 focus-within:border-white/25">
              <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search voices"
                aria-label="Search voices"
                className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'female', 'male'] as const).map((value) => (
              <button key={value} type="button" onClick={() => setGender(value)} className={chip(gender === value)}>
                {value === 'all' ? 'Any voice' : value === 'female' ? 'Female' : 'Male'}
              </button>
            ))}
            {STYLE_FILTERS.filter((name) => voices.some((voice) => voice.styles.includes(name))).map((name) => (
              <button key={name} type="button" onClick={() => setStyle(style === name ? '' : name)} className={chip(style === name)}>
                {name}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="flex items-center gap-2 py-6 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading voices…
            </p>
          ) : loadError ? (
            <div className="space-y-2 py-4">
              <p className="text-xs text-rose-300">{loadError}</p>
              <button type="button" onClick={() => void load(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 hover:text-white">
                <RefreshCw className="h-3.5 w-3.5" /> Try again
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-6 text-xs text-zinc-400">No voices match these filters.</p>
          ) : (
            <ul className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
              {filtered.map((voice) => {
                const active = voice.id === voiceId;
                return (
                  <li key={voice.id}>
                    <div
                      className={`flex items-center gap-3 rounded-xl border px-3 py-2 transition-colors ${
                        active ? 'border-sky-400/50 bg-sky-500/10' : 'border-white/[0.06] bg-layer-2 hover:border-white/15'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void preview(voice)}
                        aria-label={`${playing === voice.id ? 'Stop' : 'Play'} a sample of ${voice.name}`}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/[0.1] bg-layer-3 text-zinc-100 hover:border-white/25"
                      >
                        {previewing === voice.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : playing === voice.id ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button type="button" onClick={() => setVoiceId(voice.id)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-[13px] font-medium text-white">{voice.name}</span>
                        <span className="block truncate text-[11px] text-zinc-400">
                          {voice.language}
                          {voice.personalities.length ? ` · ${voice.personalities.slice(0, 2).join(', ')}` : ''}
                        </span>
                      </button>
                      {active ? <span className="text-[11px] font-semibold text-sky-300">Selected</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-[11px] leading-relaxed text-zinc-500">
            Voices are Microsoft neural voices, so your text is sent to Microsoft's speech service to be read aloud.
          </p>
        </section>
      </div>
    </div>
  );
}
