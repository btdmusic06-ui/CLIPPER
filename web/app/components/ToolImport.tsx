'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';

export function ToolImport({ tool, mode, label = 'Get clips' }: { tool?: string; mode?: string; label?: string }) {
  const router = useRouter();
  const [url, setUrl] = useState('');
  function go(event: FormEvent) {
    event.preventDefault();
    const p = new URLSearchParams();
    if (url.trim()) p.set('url', url.trim());
    if (tool) p.set('tool', tool);
    if (mode) p.set('mode', mode);
    const q = p.toString();
    router.push(q ? '/studio?' + q : '/studio');
  }
  return (
    <form onSubmit={go} className="mx-auto max-w-lg w-full rounded-full border border-white/[0.12] bg-[#141417] p-1.5 flex items-center gap-1.5">
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Drop a video link or open Studio to upload a file" className="flex-1 min-w-0 bg-transparent outline-none text-[13px] text-white placeholder:text-zinc-500 px-3" />
      <button type="submit" className="shrink-0 rounded-full bg-white text-black text-[13px] font-semibold px-4 py-1.5 hover:bg-zinc-200 cursor-pointer">{label}</button>
    </form>
  );
}
