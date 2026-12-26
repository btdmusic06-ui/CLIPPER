import { useEffect, useState } from 'react';
import { RefreshCw, Download, CheckCircle2 } from 'lucide-react';
import type { UpdateStatus } from '@shared/ipc';

export function DesktopUpdatePanel() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const bridge = window.clipper;
  useEffect(() => {
    if (!bridge?.updateStatus) return;
    let active = true;
    let eventReceived = false;
    const stop = bridge.on('app:update-status', (next) => {
      eventReceived = true;
      if (active) { setFailed(false); setStatus(next); }
    });
    void bridge.updateStatus().then((next) => {
      if (active && !eventReceived) setStatus(next);
    }).catch(() => { if (active && !eventReceived) setFailed(true); });
    return () => { active = false; stop(); };
  }, [bridge]);
  if (!bridge?.updateStatus) return null;
  const phase = status?.phase ?? 'idle';
  const action = async (install: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      setStatus(await (install ? bridge.installUpdate() : bridge.checkForUpdates()));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const message = failed || phase === 'error' ? 'Update check failed. Try again.'
    : phase === 'checking' ? 'Checking for updates…'
    : phase === 'downloading' ? `Downloading ${status?.availableVersion ?? 'update'} · ${status?.percent ?? 0}%`
    : phase === 'ready' ? `Version ${status?.availableVersion ?? ''} is ready`
    : phase === 'current' ? 'You’re up to date'
    : phase === 'unavailable' ? (status?.unavailableReason || 'Updates are available in installed builds')
    : phase === 'installing' ? 'Restarting to install…' : 'Software updates';
  const pending = busy || !status || ['checking', 'downloading', 'installing', 'unavailable'].includes(phase);
  return (
    <div className="space-y-1 border-t border-white/[0.06] px-2.5 py-2 text-xs">
      <div className="flex items-center justify-between gap-2 font-semibold text-zinc-100">
        <span>Desktop updates</span>
        <span className="font-mono text-zinc-400">{status ? `v${status.currentVersion}` : '…'}</span>
      </div>
      <p className="text-[11px] text-zinc-400" role="status" aria-live="polite">{message}</p>
      {phase === 'downloading' && (
        <progress className="h-1 w-full accent-orange-400" max={100} value={status?.percent ?? 0} aria-label="Update download progress" />
      )}
      <button
        type="button"
        disabled={pending}
        className="flex w-full items-center gap-2 rounded-lg py-1.5 text-left text-xs text-zinc-200 hover:text-white disabled:opacity-50"
        onClick={() => void action(phase === 'ready')}
      >
        {phase === 'ready' ? <Download className="h-3.5 w-3.5" /> : phase === 'current' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
        {phase === 'ready' ? 'Restart & install' : 'Check for updates'}
      </button>
    </div>
  );
}
