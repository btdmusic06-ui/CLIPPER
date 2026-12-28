import { useEffect, useMemo, useState } from 'react';
import { type FacelessOptions } from '../lib/types';

type Props = {
  options: FacelessOptions;
  enabled: boolean;
  style: string;
  color: string;
  ratio: '9:16' | '16:9' | '1:1';
  nativePreview: boolean;
  onStyle: (value: string) => void;
  onColor: (value: string) => void;
};

const labelFor = (id: string) => id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

export function FacelessCaptionPicker({ options, enabled, style, color, ratio, nativePreview, onStyle, onColor }: Props) {
  const groups = useMemo(() => {
    const byId = new Map((options.caption_style_details || []).map(item => [item.id, item]));
    const out = new Map<string, Array<{ id: string; label: string; description: string }>>();
    for (const id of options.caption_styles.filter(id => id !== 'none')) {
      const item = byId.get(id) || { id, label: labelFor(id), category: 'Caption styles', description: '' };
      if (!out.has(item.category)) out.set(item.category, []);
      out.get(item.category)!.push(item);
    }
    return out;
  }, [options.caption_styles, options.caption_style_details]);

  const localPreview = nativePreview && typeof window !== 'undefined' && window.location.protocol === 'app:' && window.location.host === 'clipper';
  const [sample, setSample] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { setSample(''); setStatus(''); }, [style, color, ratio, enabled]);
  const selected = options.caption_style_details?.find(item => item.id === style);
  const title = selected?.label || labelFor(style);
  const preview = () => {
    if (!localPreview) return;
    const query = new URLSearchParams({ style, color: color.toUpperCase(), ratio });
    const path = '/api/native/faceless-caption-preview?' + query.toString();
    if (sample === path) return;
    setStatus('Rendering local animated sample…');
    setSample(path);
  };

  return <section className="space-y-4" aria-label="Faceless caption styles">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
      <div className="space-y-3">
        <h3 className="text-xs font-medium text-zinc-200">Caption style</h3>
        {[...groups.entries()].map(([category, items]) => <fieldset key={category} className="space-y-1.5" disabled={!enabled}>
          <legend className="text-[11px] font-semibold text-zinc-400">{category}</legend>
          <div className="flex flex-wrap gap-2">
            {items.map(item => <button key={item.id} type="button" aria-pressed={style === item.id}
              title={item.description || item.label} onClick={() => onStyle(item.id)}
              className={'rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50 ' +
                (style===item.id ? 'border-violet-400/70 bg-violet-500/20 text-violet-100' :
                  'border-white/[0.08] bg-layer-2 text-zinc-300 hover:border-white/20')}>
              {item.label}
            </button>)}
          </div>
        </fieldset>)}
      </div>
      <div className="space-y-3">
        <fieldset disabled={!enabled} className="space-y-1.5">
          <legend className="block text-xs font-medium text-zinc-200">Accent color (where used)</legend>
          <div className="flex flex-wrap gap-2">
            {options.highlight_colors.map(c => <button key={c.id} type="button" aria-label={c.label}
              aria-pressed={color.toUpperCase() === c.id.toUpperCase()} title={c.label}
              onClick={() => onColor(c.id)}
              className={'rounded-lg border p-2 disabled:opacity-50 '+
                (color.toUpperCase() === c.id.toUpperCase() ? 'border-white/60 bg-white/10' : 'border-white/10 bg-layer-2')}>
              <span className="block h-4 w-4 rounded-full" style={{ backgroundColor: c.id }} />
            </button>)}
          </div>
        </fieldset>
        <div className="rounded-xl border border-white/10 bg-layer-2 p-3 space-y-3">
          <h4 className="text-xs font-medium text-zinc-100">{title}</h4>
          {selected?.description && <p className="fd-status">{selected.description}</p>}
          {enabled && localPreview && <button type="button" onClick={preview}
              className="rounded-lg border border-white/15 bg-layer-3 px-3 py-2 text-xs font-medium text-zinc-100 hover:border-white/35">
            Preview selected style
          </button>}
          {sample && enabled && <img key={sample} src={sample}
              alt={'Animated synthetic caption sample: '+title}
              className="mx-auto max-h-52 max-w-full rounded-lg"
              onLoad={() => setStatus('Sample uses the same local ASS render as your export.')}
              onError={() => { setSample(''); setStatus('Local preview unavailable. Check your local engine and try again.'); }} />}
          {status && <p role="status" className="fd-status">{status}</p>}
          <p className="fd-status">{localPreview ? 'Preview uses fixed sample words, your selected aspect ratio and accent; no footage or audio uploaded.' : 'Burn-in caption styles apply to local video renders.'}</p>
        </div>
      </div>
    </div>
  </section>;
}
