import { useEffect, useState } from 'react';
import * as api from '../lib/api';
import { pickLocalFile } from '../lib/files';
import type { BrandKit, BrollAsset } from '../lib/types';

export function BrandKitView() {
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [status, setStatus] = useState('Loading brand kit…');
  const [brollLib, setBrollLib] = useState<BrollAsset[]>([]);
  const [brollTags, setBrollTags] = useState('');

  useEffect(() => {
    void api.getBrandKit().then((next) => {
      setKit(next);
      setStatus('Brand kit loaded from the local engine');
      void api.listBrollAssets().then(setBrollLib).catch(() => undefined);
    }).catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Could not load brand kit'));
  }, []);

  async function save() {
    if (!kit) return;
    try {
      setKit(await api.saveBrandKit(kit));
      setStatus('Brand kit saved');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Save failed');
    }
  }

  async function upload(kind: 'logo' | 'intro' | 'outro' | 'music' | 'broll') {
    const file = await pickLocalFile(kind === 'logo' ? 'logo' : kind === 'music' ? 'audio' : 'media');
    if (!file) return;
    try {
      setKit(await api.uploadBrandAsset(kind, file));
      setStatus(`${kind} uploaded`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Upload failed');
    }
  }

  if (!kit) {
    const isOffline = status === api.OFFLINE_MESSAGE;
    if (status.startsWith('Loading')) return <p className="text-zinc-400">{status}</p>;
    return (
      <div className="max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">{isOffline ? 'Local CLIPPER backend offline' : 'Brand Kit unavailable'}</p>
        <p className="text-xs text-amber-200/80 break-words">{isOffline ? 'Start the local engine with python -m clipper.serve on port 8000 to load and edit your Brand Kit and B-roll library.' : status}</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h2 className="text-2xl font-bold">Brand Kit</h2>
        <p className="text-sm text-zinc-500">Saved templates persist in the local CLIPPER data directory and can be applied in the editor.</p>
      </div>
      <p className="text-xs text-zinc-500">{status}</p>
      <div className="grid md:grid-cols-2 gap-4">
        <label className="text-sm space-y-1"><span>Template name</span><input className="w-full rounded-xl bg-[#141417] border border-white/[0.08] px-3 py-2" value={kit.name} onChange={(e) => setKit({ ...kit, name: e.target.value })} /></label>
        <label className="text-sm space-y-1"><span>Caption preset</span>
          <select className="w-full rounded-xl bg-[#141417] border border-white/[0.08] px-3 py-2" value={kit.caption_style} onChange={(e) => setKit({ ...kit, caption_style: e.target.value as BrandKit['caption_style'] })}>
            <option value="karaoke">Karaoke</option>
            <option value="clean">Clean</option>
            <option value="bold">Bold</option><option value="pop">Pop</option><option value="bounce">Bounce</option><option value="box-highlight">Box highlight</option>
          </select>
        </label>
        <label className="text-sm space-y-1"><span>Primary color</span><input type="color" value={kit.accent} onChange={(e) => setKit({ ...kit, accent: e.target.value.toUpperCase() })} /></label>
        <label className="text-sm space-y-1"><span>Highlight color</span><input type="color" value={kit.highlight} onChange={(e) => setKit({ ...kit, highlight: e.target.value.toUpperCase() })} /></label>
        <label className="text-sm space-y-1"><span>Font</span><input className="w-full rounded-xl bg-[#141417] border border-white/[0.08] px-3 py-2" value={kit.font} onChange={(e) => setKit({ ...kit, font: e.target.value })} /></label>
        <label className="text-sm space-y-1"><span>Font size {kit.font_size}</span><input className="w-full" type="range" min={24} max={120} value={kit.font_size} onChange={(e) => setKit({ ...kit, font_size: Number(e.target.value) })} /></label>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {(['logo', 'intro', 'outro', 'music', 'broll'] as const).map((kind) => (
          <article key={kind} className="rounded-2xl border border-white/[0.08] bg-[#141417] p-4 space-y-2">
            <p className="font-semibold capitalize">{kind}</p>
            <p className="text-xs text-zinc-500">{kit.assets[kind] || 'No file uploaded'}</p>
            {kind === 'logo' && kit.assets.logo ? <img src="/api/brand-kit/assets/logo" alt="" className="h-10 object-contain" /> : null}
            <div className="flex gap-2">
              <button type="button" className="rounded-full bg-white text-black px-3 py-1.5 text-xs font-semibold" onClick={() => void upload(kind)}>Upload</button>
              {kit.assets[kind] ? <button type="button" className="rounded-full border border-white/10 px-3 py-1.5 text-xs" onClick={() => void api.deleteBrandAsset(kind).then(setKit)}>Remove</button> : null}
            </div>
          </article>
        ))}
      </div>
      <button type="button" className="rounded-full bg-white text-black px-5 py-2.5 font-semibold" onClick={() => void save()}>Save brand kit</button>
      <section className="rounded-2xl border border-white/[0.08] bg-[#141417] p-5 space-y-3 mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-white">Multi-Asset B-Roll Library (/api/brand-kit/broll)</h3>
            <p className="text-xs text-zinc-500">Upload tagged B-roll clips for multi-range broll_ranges and automatic suggestions.</p>
          </div>
          <div className="flex gap-2">
            <input value={brollTags} onChange={(e) => setBrollTags(e.target.value)} placeholder="tags (comma-separated)" className="rounded-xl bg-black border border-white/10 px-3 py-1.5 text-xs text-white" />
            <button type="button" className="rounded-full bg-white text-black px-3.5 py-1.5 text-xs font-semibold" onClick={async () => { const f = await pickLocalFile('video'); if (!f) return; try { await api.uploadBrollAsset(f, brollTags); setBrollTags(''); setBrollLib(await api.listBrollAssets()); setStatus('B-roll asset added'); } catch (e) { setStatus(e instanceof Error ? e.message : 'B-roll upload failed'); } }}>Upload B-Roll</button>
          </div>
        </div>
        <div className="divide-y divide-white/[0.06] text-xs">
          {brollLib.length === 0 ? <p className="text-zinc-500 py-1">No library B-roll assets uploaded yet.</p> : brollLib.map((a) => (
            <div key={a.id} className="py-2 flex items-center justify-between gap-2">
              <span className="font-mono text-zinc-200">{a.filename} {a.tags?.length ? '· ' + a.tags.join(', ') : ''}</span>
              <button type="button" className="text-rose-400 hover:text-rose-300" onClick={async () => { await api.deleteBrollAsset(a.id); setBrollLib(await api.listBrollAssets()); }}>Delete</button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
