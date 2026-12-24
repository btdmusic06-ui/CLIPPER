import { useEffect, useState } from 'react';
import { ArrowRight, Film, Sparkles, X } from 'lucide-react';
import { CAPTION_PRESET_META, type CaptionStyleId } from '../lib/format';
import { CaptionStylePreview } from './CaptionStylePreview';

export interface PreviewModalItem {
  id: string;
  title: string;
  video: string;
  poster: string;
  summary: string;
  clips?: number;
  score?: number;
  captionPreset?: CaptionStyleId;
  ctaLabel: string;
}

export function DemoPreviewModal({
  item,
  onClose,
  onAction,
}: {
  item: PreviewModalItem | null;
  onClose: () => void;
  onAction: () => void;
}) {
  const [activePreset, setActivePreset] = useState<CaptionStyleId>('karaoke');

  useEffect(() => {
    if (item?.captionPreset) {
      setActivePreset(item.captionPreset);
    } else {
      setActivePreset('karaoke');
    }
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  const currentMeta = CAPTION_PRESET_META.find((p) => p.id === activePreset) ?? CAPTION_PRESET_META[0]!;

  return (
    <div
      className="studio-overlay fixed inset-0 z-50 grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      <div
        className="studio-dialog relative w-full max-w-3xl overflow-hidden rounded-2xl border border-white/12 bg-[#141418] shadow-[0_24px_80px_rgba(4,7,24,0.32)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {item.score ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-400/15 px-2.5 py-0.5 font-semibold text-orange-400">
                  <Sparkles className="h-3 w-3" /> Score {item.score}
                </span>
              ) : null}
              {item.clips ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-zinc-300">
                  <Film className="h-3 w-3" /> {item.clips} clips
                </span>
              ) : null}
              <span className="text-zinc-500">Preview</span>
            </div>
            <h3 className="mt-1.5 truncate text-lg font-bold text-white">{item.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#232328] text-zinc-300 hover:bg-[#2f2f36] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative aspect-video w-full bg-black">
          <video
            key={item.video}
            src={item.video}
            poster={item.poster}
            controls
            autoPlay
            playsInline
            className="h-full w-full object-contain"
          />
          {item.captionPreset ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-4">
              <div className="rounded-xl bg-black/45 px-4 py-1.5 backdrop-blur-sm">
                <CaptionStylePreview
                  style={activePreset}
                  accent={currentMeta.defaultAccent}
                  words={currentMeta.sampleWords.slice(0, 3)}
                  activeIndex={1}
                  fontSize={16}
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-4 p-6">
          <p className="text-sm text-zinc-300 leading-relaxed">{item.summary}</p>

          {item.captionPreset ? (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-zinc-500">Try caption style</p>
              <div className="flex flex-wrap gap-2">
                {CAPTION_PRESET_META.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setActivePreset(preset.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      activePreset === preset.id
                        ? 'border-white/40 bg-white text-[#10121a]'
                        : 'border-white/[0.08] bg-[#1e1e23] text-zinc-300 hover:bg-[#27272e]'
                    }`}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.07] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 bg-[#232328] px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-[#2e2e35]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onAction();
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#10121a] hover:bg-zinc-200"
            >
              <span>{item.ctaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
