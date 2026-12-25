import { useEffect, useState } from 'react';
import {
  Clapperboard,
  Film,
  Image as ImageIcon,
  Library,
  Music,
  Palette,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { CaptionStylePreview } from '../components/CaptionStylePreview';
import * as api from '../lib/api';
import { pickLocalFile } from '../lib/files';
import { CAPTION_PRESET_META } from '../lib/format';
import type { BrandKit, BrollAsset } from '../lib/types';

const SWATCHES = ['#ff5e1a', '#A855F7', '#F59E0B', '#38BDF8', '#F43F5E', '#FFFFFF'];

export function BrandKitView({
  initialSection = 'templates',
  onNotify,
}: {
  initialSection?: 'templates' | 'assets';
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [section, setSection] = useState<'templates' | 'assets'>(initialSection);
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [status, setStatus] = useState('Loading brand template…');
  const [saving, setSaving] = useState(false);
  const [brollLib, setBrollLib] = useState<BrollAsset[]>([]);
  const [brollTags, setBrollTags] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    void api
      .getBrandKit()
      .then((next) => {
        setKit(next);
        setStatus('Synced with your local workspace');
        void api.listBrollAssets().then(setBrollLib).catch(() => undefined);
      })
      .catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Could not load brand kit'));
  }, []);

  async function save() {
    if (!kit) return;
    setSaving(true);
    try {
      setKit(await api.saveBrandKit(kit));
      setStatus('Brand template saved');
      onNotify?.('Brand template saved.', 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Save failed';
      setStatus(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function upload(kind: 'logo' | 'intro' | 'outro' | 'music' | 'broll') {
    const file = await pickLocalFile(kind === 'logo' ? 'logo' : kind === 'music' ? 'audio' : 'media');
    if (!file) return;
    try {
      setKit(await api.uploadBrandAsset(kind, file));
      setStatus(`Uploaded ${kind}`);
      onNotify?.(`Uploaded ${kind} asset.`, 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Upload failed';
      setStatus(msg);
      onNotify?.(msg, 'error');
    }
  }

  if (!kit) {
    const isOffline = status === api.OFFLINE_MESSAGE;
    if (status.startsWith('Loading')) return <p className="text-sm text-zinc-400">{status}</p>;
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">{isOffline ? 'Local CLIPEX engine unavailable' : 'Brand Kit unavailable'}</p>
        <p className="text-xs text-amber-200/80 break-words">
          {isOffline
            ? 'Restart the local engine from the sidebar, then try again to customize Brand Templates and upload assets.'
            : status}
        </p>
      </div>
    );
  }

  const assetCards = [
    { kind: 'logo' as const, label: 'Brand Logo', desc: 'PNG / WebP overlay dragged on canvas', icon: ImageIcon },
    { kind: 'intro' as const, label: 'Intro Bumper', desc: 'Optional clip prepended on render', icon: Film },
    { kind: 'outro' as const, label: 'Outro Card', desc: 'Optional end-screen appended on render', icon: Film },
    { kind: 'music' as const, label: 'Music Bed', desc: 'Background track with speech ducking', icon: Music },
    { kind: 'broll' as const, label: 'Primary B-Roll', desc: 'Default cutaway overlay asset', icon: Clapperboard },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white">
            {section === 'templates' ? 'Brand Templates' : 'Asset Library'}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Lock consistent fonts, caption animations, colors, logos, and cutaway media across every clip.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-white/[0.08] bg-layer-1 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSection('templates')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 font-medium ${
                section === 'templates' ? 'bg-violet-500/20 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Palette className="h-3.5 w-3.5" /> Templates
            </button>
            <button
              type="button"
              onClick={() => setSection('assets')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 font-medium ${
                section === 'assets' ? 'bg-violet-500/20 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Library className="h-3.5 w-3.5" /> Asset Library
            </button>
          </div>
        </div>
      </div>

      {section === 'templates' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Sticky 9:16 Live Preview */}
          <div className="lg:col-span-4">
            <div className="lg:sticky lg:top-20 rounded-2xl border border-white/[0.08] bg-layer-1 p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-mono uppercase tracking-[0.14em] text-zinc-500">Live 9:16 Preview</span>
                <span className="font-mono text-orange-300">{kit.caption_style}</span>
              </div>
              <div data-true-color className="studio-stage-bg relative mx-auto aspect-[9/16] max-h-[460px] overflow-hidden rounded-2xl border border-white/12 shadow-2xl">
                <div className="absolute inset-0 bg-gradient-to-b from-violet-950/35 via-transparent to-black/85" />
                <div className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[9px] text-zinc-200">
                  {kit.name || 'Default template'}
                </div>
                {kit.assets.logo ? (
                  <img
                    src="/api/brand-kit/assets/logo"
                    alt="Brand logo"
                    className="absolute object-contain"
                    style={{
                      left: `${kit.logo_x * 100}%`,
                      top: `${kit.logo_y * 100}%`,
                      width: `${Math.max(12, kit.logo_scale * 100)}%`,
                    }}
                  />
                ) : null}
                <div
                  className={`absolute inset-x-3 flex justify-center ${
                    kit.position === 'top'
                      ? 'top-14'
                      : kit.position === 'middle'
                        ? 'top-1/2 -translate-y-1/2'
                        : 'bottom-12'
                  }`}
                >
                  <CaptionStylePreview
                    style={kit.caption_style}
                    accent={kit.accent}
                    highlight={kit.highlight}
                    weight={kit.weight}
                    fontSize={Math.max(14, Math.min(26, Math.round(kit.font_size / 3.4)))}
                    words={['YOUR', 'BRAND', 'LOOKS', 'SHARP']}
                    activeIndex={1}
                  />
                </div>
                {kit.watermark ? (
                  <span className="absolute bottom-3 left-3 rounded bg-black/65 px-2 py-0.5 font-mono text-[9px] text-zinc-200">
                    {kit.watermark}
                  </span>
                ) : null}
              </div>
              <p className="text-center font-mono text-[10px] text-zinc-500">{status}</p>
            </div>
          </div>

          {/* Controls */}
          <div className="lg:col-span-8 space-y-6">
            <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5 text-xs">
                  <span className="text-zinc-400">Template name</span>
                  <input
                    value={kit.name}
                    onChange={(e) => setKit({ ...kit, name: e.target.value })}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-white outline-none focus:border-violet-500/60"
                  />
                </label>
                <label className="block space-y-1.5 text-xs">
                  <span className="text-zinc-400">Watermark handle</span>
                  <input
                    value={kit.watermark}
                    onChange={(e) => setKit({ ...kit, watermark: e.target.value })}
                    placeholder="@yourchannel"
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-violet-500/60"
                  />
                </label>
              </div>

              <div className="space-y-2">
                <span className="text-xs text-zinc-400">Caption animation preset</span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {CAPTION_PRESET_META.map((preset) => {
                    const active = kit.caption_style === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setKit({ ...kit, caption_style: preset.id })}
                        className={`rounded-[20px] border p-2 text-left transition-colors ${
                          active
                            ? 'border-violet-400/70 bg-violet-500/15 shadow-[0_0_0_1px_rgba(139,92,246,0.3)]'
                            : 'border-white/[0.08] bg-black/45 hover:border-white/20'
                        }`}
                      >
                        <div data-true-color className="grid h-12 place-items-center overflow-hidden rounded-xl bg-black/80 px-1">
                          <CaptionStylePreview
                            style={preset.id}
                            accent={kit.highlight}
                            words={preset.sampleWords.slice(0, 2)}
                            activeIndex={1}
                            fontSize={11}
                            compact
                          />
                        </div>
                        <p className="mt-2 text-xs font-semibold text-white">{preset.name}</p>
                        <p className="truncate text-[10px] text-zinc-500">{preset.tagline}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
              <h3 className="text-sm font-semibold text-white">Typography &amp; Colors</h3>
              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <span className="text-zinc-400">Highlight color</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setKit({ ...kit, highlight: hex, accent: hex })}
                        data-swatch
                        style={{ backgroundColor: hex }}
                        className={`h-7 w-7 rounded-full border-2 ${
                          kit.highlight.toUpperCase() === hex ? 'border-white scale-110' : 'border-transparent'
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={kit.highlight}
                      onChange={(e) =>
                        setKit({ ...kit, highlight: e.target.value.toUpperCase(), accent: e.target.value.toUpperCase() })
                      }
                      className="h-7 w-9 cursor-pointer rounded border border-white/10 bg-transparent"
                    />
                  </div>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-zinc-400">Font family</span>
                  <input
                    value={kit.font}
                    onChange={(e) => setKit({ ...kit, font: e.target.value })}
                    className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-white outline-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="flex justify-between text-zinc-400">
                    <span>Font size</span>
                    <span className="font-mono text-white">{kit.font_size}px</span>
                  </span>
                  <input
                    type="range"
                    min={24}
                    max={120}
                    value={kit.font_size}
                    onChange={(e) => setKit({ ...kit, font_size: Number(e.target.value) })}
                    className="w-full"
                  />
                </label>

                <div className="space-y-1.5">
                  <span className="text-zinc-400">Caption placement</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(['top', 'middle', 'bottom'] as const).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        onClick={() => setKit({ ...kit, position: pos })}
                        className={`rounded-xl border py-2 capitalize ${
                          kit.position === pos
                            ? 'border-violet-400/60 bg-violet-500/20 text-white'
                            : 'border-white/10 bg-black/45 text-zinc-400'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-4">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={kit.music_duck}
                    onChange={(e) => setKit({ ...kit, music_duck: e.target.checked })}
                  />
                  Auto-duck background music under speech
                </label>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save()}
                  className="studio-cta inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-6 py-2.5 text-xs font-semibold text-white shadow-lg hover:opacity-95 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Brand Template'}
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Core Brand Assets */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {assetCards.map(({ kind, label, desc, icon: Icon }) => {
              const value = kit.assets[kind];
              return (
                <article
                  key={kind}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-layer-1 p-6"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="grid h-9 w-9 place-items-center rounded-xl border border-violet-500/25 bg-violet-500/10 text-violet-300">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                          value ? 'bg-orange-400/15 text-orange-200' : 'bg-white/[0.05] text-zinc-500'
                        }`}
                      >
                        {value ? 'Ready' : 'Empty'}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{label}</h3>
                      <p className="mt-0.5 text-xs text-zinc-500">{desc}</p>
                    </div>
                    {kind === 'logo' && value ? (
                      <div className="grid h-16 place-items-center rounded-xl border border-white/[0.08] bg-black/60 p-2">
                        <img src="/api/brand-kit/assets/logo" alt="" className="max-h-12 object-contain" />
                      </div>
                    ) : value ? (
                      <p className="truncate rounded-lg bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-zinc-300">
                        {value}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void upload(kind)}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
                    >
                      <Upload className="h-3.5 w-3.5" /> {value ? 'Replace' : 'Upload'}
                    </button>
                    {value ? (
                      <button
                        type="button"
                        onClick={() => void api.deleteBrandAsset(kind).then(setKit)}
                        className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Multi-Asset B-Roll Library */}
          <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-white">Multi-Asset B-Roll Library</h3>
                <p className="text-xs text-zinc-400">
                  Tag cutaway clips for automatic B-Roll suggestions and multi-range overlays.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  value={brollTags}
                  onChange={(e) => setBrollTags(e.target.value)}
                  placeholder="Tags (e.g. studio, typing, drone)"
                  className="rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const f = await pickLocalFile('video');
                    if (!f) return;
                    try {
                      await api.uploadBrollAsset(f, brollTags);
                      setBrollTags('');
                      setBrollLib(await api.listBrollAssets());
                      onNotify?.(`Added "${f.name}" to B-Roll library.`, 'success');
                    } catch (e) {
                      onNotify?.(e instanceof Error ? e.message : 'B-roll upload failed', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-500 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-400"
                >
                  <Upload className="h-3.5 w-3.5" /> Upload B-Roll
                </button>
              </div>
            </div>

            {brollLib.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 py-10 text-center text-xs text-zinc-500">
                No tagged B-Roll clips yet. Upload MP4 cutaways above.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {brollLib.map((asset) => (
                  <div
                    key={asset.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.08] bg-black/45 p-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <p className="truncate font-mono text-zinc-100">{asset.filename}</p>
                      {(() => {
                        const rawTags: unknown = asset.tags;
                        const tagList = Array.isArray(rawTags)
                          ? rawTags.map((t) => String(t).trim()).filter(Boolean)
                          : typeof rawTags === 'string'
                            ? rawTags.split(',').map((t) => t.trim()).filter(Boolean)
                            : [];
                        return tagList.length ? (
                          <div className="flex flex-wrap gap-1">
                            {tagList.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : null;
                      })()}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteBrollAsset(asset.id);
                        setBrollLib(await api.listBrollAssets());
                      }}
                      className="shrink-0 rounded-lg p-1 text-rose-400 hover:bg-rose-500/10"
                      aria-label="Delete B-roll asset"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
