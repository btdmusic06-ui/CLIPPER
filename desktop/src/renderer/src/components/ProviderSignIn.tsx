'use client';

import { useEffect, useState } from 'react';

const labels: Record<string, string> = {
  google: 'Google', github: 'GitHub', microsoft: 'Microsoft', discord: 'Discord',
};

export function providerLabel(name: string | null) {
  return name && Object.hasOwn(labels, name) ? labels[name] : null;
}

export function ProviderSignIn({ theme = 'dark' }: { theme?: 'dark' | 'light' } = {}) {
  const [providers, setProviders] = useState<string[]>([]);
  useEffect(() => {
    // Every domain of the hosted site offers providers; /gpu/providers lists the configured ones.
    // The desktop app (app:) and local dev (http:) have no gateway.
    if (location.protocol !== 'https:') return;
    const controller = new AbortController();
    fetch('/gpu/providers', { cache: 'no-store', signal: controller.signal })
      .then(r => r.ok ? r.json() : [])
      .then(names => { if (Array.isArray(names)) setProviders(names.filter(providerLabel)); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!providers.length) return null;
  const isLight = theme === 'light';
  return (
    <div className="space-y-2">
      <div className={isLight ? 'pb-1 text-center text-[11px] text-[#5f6874]' : 'pb-1 text-center text-[11px] text-[#a0a6ae]'}>
        or continue with
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {providers.map(name => (
          <a
            key={name}
            href={'/gpu/oauth/' + name}
            className={
              isLight
                ? 'flex-1 min-w-[96px] flex items-center justify-center rounded-full bg-[#f7f8fa] px-3 py-2 text-[12px] font-semibold text-[#14161a] shadow-[3px_3px_8px_rgba(160,166,178,0.5),-3px_-3px_8px_rgba(255,255,255,0.95)] hover:text-[#8c9eff] transition-colors'
                : 'flex-1 min-w-[96px] flex items-center justify-center rounded-full bg-[#30343c] px-3 py-2 text-[12px] font-semibold text-[#e6e8eb] shadow-[4px_4px_10px_rgba(5,6,9,0.75),-3px_-3px_8px_rgba(255,255,255,0.04)] hover:text-[#8c9eff] transition-colors'
            }
          >
            {labels[name]}
          </a>
        ))}
      </div>
    </div>
  );
}
