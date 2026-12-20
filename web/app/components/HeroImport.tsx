'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Plus } from 'lucide-react';
import { stashPendingFile } from '@studio/lib/pending';
import { isVideoFile } from '@studio/lib/files';
import { studioHref } from '../lib/studioHref';

export function HeroImport({
  compact = false,
  align = 'center',
}: {
  compact?: boolean;
  align?: 'center' | 'left';
}) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  function go(autoEdit: boolean) {
    router.push(studioHref({ url: value, autoEdit }));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!isVideoFile(file)) {
      setError('Choose an MP4, MOV, MKV, or WebM file');
      return;
    }
    await stashPendingFile(file);
    router.push(studioHref({ autoEdit: false }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    go(false);
  }

  return (
    <div className={compact ? '' : align === 'left' ? 'mt-7 max-w-xl' : 'mt-6 mx-auto max-w-xl'}>
      <div
        className={`flex flex-col sm:flex-row items-center gap-2.5 ${
          align === 'left' ? 'sm:justify-start' : 'justify-center'
        }`}
      >
        <form
          onSubmit={onSubmit}
          className="w-full sm:flex-1 rounded-full border border-white/[0.12] bg-[#141417]/90 backdrop-blur-xl p-1.5 flex items-center gap-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
        >
          <label
            className="w-8 h-8 shrink-0 rounded-full border border-white/10 grid place-items-center text-zinc-300 hover:bg-white/10 cursor-pointer transition-colors"
            title="Upload a local video file"
          >
            <Plus className="w-3.5 h-3.5" />
            <input
              className="sr-only"
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.mkv,.webm"
              onChange={(event) => void onFile(event.target.files?.[0])}
            />
          </label>
          <input
            className="flex-1 min-w-0 bg-transparent outline-none text-[13px] text-white placeholder:text-zinc-500 px-2"
            placeholder="Drop a video link or upload a file"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <button
            className="shrink-0 rounded-full bg-white text-black text-[13px] font-semibold px-4 py-1.5 hover:bg-zinc-200 transition-colors cursor-pointer"
            type="submit"
          >
            Get clips
          </button>
        </form>
        {!compact && (
          <div className="hidden sm:flex items-center gap-2.5 shrink-0">
            <span className="text-xs text-zinc-500">or</span>
            <button
              type="button"
              onClick={() => go(true)}
              className="rounded-full border border-white/[0.16] bg-[#111113] text-white text-[13px] font-medium px-4 py-2 hover:bg-white/10 transition-colors cursor-pointer"
            >
              Auto-edit
            </button>
          </div>
        )}
      </div>
      {error ? <p className="mt-2 text-xs text-rose-400 text-center">{error}</p> : null}
    </div>
  );
}
