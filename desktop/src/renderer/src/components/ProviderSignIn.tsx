'use client';

import { useEffect, useState } from 'react';

const labels: Record<string, string> = {
  google: 'Google', github: 'GitHub', microsoft: 'Microsoft', discord: 'Discord',
};

export function providerLabel(name: string | null) {
  return name && Object.hasOwn(labels, name) ? labels[name] : null;
}

export function ProviderSignIn() {
  const [providers, setProviders] = useState<string[]>([]);
  useEffect(() => {
    if (location.hostname !== 'clipper-wheat.vercel.app') return;
    const controller = new AbortController();
    fetch('/gpu/providers', { cache: 'no-store', signal: controller.signal })
      .then(r => r.ok ? r.json() : [])
      .then(names => { if (Array.isArray(names)) setProviders(names.filter(providerLabel)); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!providers.length) return null;
  return (
    <div className="mt-5 space-y-2">
      {providers.map(name => (
        <a key={name} href={'/gpu/oauth/' + name}
          className="flex items-center justify-center rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10">
          Continue with {labels[name]}
        </a>
      ))}
      <div className="pt-2 text-center text-xs text-zinc-400">or sign in with email</div>
    </div>
  );
}
