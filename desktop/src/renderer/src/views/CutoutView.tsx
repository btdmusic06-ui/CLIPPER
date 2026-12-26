import { useEffect, useRef, useState } from 'react';
import { Download, Eraser, ImageIcon, Loader2, RefreshCw, Upload } from 'lucide-react';
import * as api from '../lib/api';
import type { Capabilities, CutoutStatus } from '../lib/types';

const ACCEPT = 'image/png,image/jpeg,image/webp';
const CHECKER = 'repeating-conic-gradient(#d4d4d8 0% 25%, #f4f4f5 0% 50%) 50% / 20px 20px';

export function CutoutView({
  caps,
  offline,
  hostedGpu = false,
  website = false,
  onNotify,
}: {
  caps: Capabilities | null;
  offline: boolean;
  /** The website reaches the CLIPEX PC through a gateway that takes uploads up to 4 MB. */
  hostedGpu?: boolean;
  /** Opened on the website, so the work happens on the CLIPEX PC, not the visitor's computer. */
  website?: boolean;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const supported = caps?.features?.background_removal === true;
  const maxBytes = hostedGpu ? 4_000_000 : 20 * 1024 * 1024;
  const maxLabel = hostedGpu ? '4 MB' : '20 MB';
  const where = website || hostedGpu ? 'the CLIPEX PC' : 'this computer';
  const [status, setStatus] = useState<CutoutStatus | null>(null);
  const [statusError, setStatusError] = useState('');
  const [source, setSource] = useState<{ file: File; url: string } | null>(null);
  const [cut, setCut] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  async function refresh() {
    try {
      setStatus(await api.getCutoutStatus());
      setStatusError('');
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not check the background removal model.');
    }
  }

  useEffect(() => {
    if (supported && !offline) void refresh();
  }, [supported, offline]);

  useEffect(() => {
    if (!status?.downloading) return;
    const timer = window.setInterval(() => void refresh(), 1500);
    return () => window.clearInterval(timer);
  }, [status?.downloading]);

  useEffect(() => () => {
    if (source) URL.revokeObjectURL(source.url);
  }, [source]);

  useEffect(() => () => {
    if (cut) URL.revokeObjectURL(cut.url);
  }, [cut]);

  async function startDownload() {
    try {
      setStatus(await api.prepareCutout());
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'The download could not start.');
    }
  }

  async function process(file: File) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setError('Use a JPG, PNG or WebP photo.');
      return;
    }
    if (file.size > maxBytes) {
      setError(`Photos must be ${maxLabel} or smaller${hostedGpu ? ' on the website' : ''}.`);
      return;
    }
    setSource({ file, url: URL.createObjectURL(file) });
    setCut(null);
    setError('');
    setBusy(true);
    try {
      const blob = await api.removeBackground(file);
      setCut({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The background could not be removed.');
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!cut || !source) return;
    const base = source.file.name.replace(/\.[^.]+$/, '') || 'photo';
    api.downloadBlob(cut.blob, `${base}-cutout.png`);
    onNotify('Cut-out saved as a PNG.', 'success');
  }

  if (!supported || offline) {
    return (
      <div className="mx-auto max-w-3xl pb-10">
        <h2 className="text-2xl font-bold tracking-tight text-white">Remove background</h2>
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-layer-1 p-8 text-center">
          <Eraser className="mx-auto h-8 w-8 text-zinc-500" />
          <p className="mt-3 text-sm font-medium text-white">
            {offline ? 'Background removal needs the video engine to be running.' : 'Background removal is not on this server yet.'}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {offline ? 'Restart the engine and try again.' : 'Use it in the CLIPEX desktop app, which runs it on your own computer.'}
          </p>
        </div>
      </div>
    );
  }

  const ready = status?.ready === true;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">Remove background</h2>
        <p className="mt-1 text-sm text-zinc-400">Cut the subject out of a photo and save it as a transparent PNG. It runs on {where}.</p>
      </div>

      {statusError ? (
        <div className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {statusError}
          <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-1 font-medium text-white">
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </button>
        </div>
      ) : null}

      {status && !ready ? (
        <section className="rounded-2xl border border-white/[0.08] bg-layer-1 p-6">
          <h3 className="text-sm font-semibold text-white">One-time setup</h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            {hostedGpu
              ? 'Background removal is not set up on the CLIPEX PC yet. The owner can set it up from the desktop app.'
              : `Background removal uses the IS-Net model (Apache-2.0 licence). CLIPEX downloads it once, about ${status.size_mb} MB, and keeps it on ${where}.`}
          </p>
          {hostedGpu ? null : status.downloading ? (
            <div className="mt-4 space-y-2">
              <div className="h-2 overflow-hidden rounded-full bg-layer-3">
                <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${Math.round(status.progress * 100)}%` }} />
              </div>
              <p className="font-mono text-[11px] text-zinc-400">Downloading… {Math.round(status.progress * 100)}%</p>
            </div>
          ) : (
            <>
              {status.error ? <p className="mt-3 text-xs text-rose-300">{status.error}</p> : null}
              <button
                type="button"
                onClick={() => void startDownload()}
                className="studio-cta mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-[13px] font-semibold text-canvas hover:bg-zinc-200"
              >
                <Download className="h-4 w-4" /> {status.error ? 'Try the download again' : `Download model (${status.size_mb} MB)`}
              </button>
            </>
          )}
        </section>
      ) : null}

      {ready ? (
        <>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) void process(picked);
            }}
          />
          {!source ? (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                const dropped = event.dataTransfer.files[0];
                if (dropped) void process(dropped);
              }}
              className={`flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed p-12 text-center transition-colors ${
                dragOver ? 'border-white/40 bg-layer-2' : 'border-white/[0.14] bg-layer-1 hover:border-white/25'
              }`}
            >
              <Upload className="h-7 w-7 text-sky-300" />
              <span className="text-sm font-medium text-white">Choose a photo or drop it here</span>
              <span className="text-xs text-zinc-400">JPG, PNG or WebP, up to {maxLabel}</span>
            </button>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <figure className="space-y-2">
                  <figcaption className="text-xs font-medium text-zinc-400">Original</figcaption>
                  <div className="grid aspect-square place-items-center overflow-hidden rounded-2xl border border-white/[0.08] bg-layer-2">
                    <img src={source.url} alt="Original photo" className="max-h-full max-w-full object-contain" />
                  </div>
                </figure>
                <figure className="space-y-2">
                  <figcaption className="text-xs font-medium text-zinc-400">Background removed</figcaption>
                  <div
                    data-true-color
                    className="grid aspect-square place-items-center overflow-hidden rounded-2xl border border-white/[0.08]"
                    style={{ background: CHECKER }}
                  >
                    {cut ? (
                      <img src={cut.url} alt="Photo with the background removed" className="max-h-full max-w-full object-contain" />
                    ) : busy ? (
                      <span className="flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-xs text-white">
                        <Loader2 className="h-4 w-4 animate-spin" /> Removing background…
                      </span>
                    ) : (
                      <ImageIcon className="h-8 w-8 text-zinc-400" />
                    )}
                  </div>
                </figure>
              </div>
              {error ? <p className="text-xs text-rose-300">{error}</p> : null}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={!cut}
                  onClick={download}
                  className="studio-cta inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-[13px] font-semibold text-canvas hover:bg-zinc-200 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" /> Download PNG
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-layer-2 px-4 py-2 text-[13px] font-medium text-zinc-100 hover:border-white/25 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" /> Another photo
                </button>
              </div>
            </div>
          )}
          {!source && error ? <p className="text-xs text-rose-300">{error}</p> : null}
        </>
      ) : null}
    </div>
  );
}
