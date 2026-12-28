import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DraftConflict, storeDraft } from './drafts';
import { inspectVideo } from './project';
import { audioPeaks } from './media';

export function useDraft({ session, project, assets, setAssets, savedPresets, favorites, toast, pause }) {
  const [revision, setRevision] = useState(session.revision);
  const [saveState, status] = useState(
    session.blocked ? 'Session only' : session.restored ? 'Draft restored' : 'Local draft',
  );
  const last = useRef(),
    timer = useRef(),
    chain = useRef(Promise.resolve()),
    active = useRef(true);
  const pending = useRef(false),
    serial = useRef(0),
    generation = useRef(session.generation);
  const fingerprint = useMemo(
    () =>
      JSON.stringify([
        project,
        savedPresets,
        favorites,
        revision,
        Object.keys(assets).filter((id) => assets[id].blob),
      ]),
    [project, savedPresets, favorites, revision, assets],
  );
  if (last.current === undefined) last.current = fingerprint;
  function save(explicit = false) {
    clearTimeout(timer.current);
    if (session.blocked) {
      if (explicit) toast('Local storage is unavailable. Export before leaving.');
      return Promise.resolve(false);
    }
    const token = ++serial.current;
    status('Saving…');
    const write = async () => {
      try {
        generation.current = await storeDraft(
          session.key,
          project,
          assets,
          { clean: session.clean, presets: savedPresets, favorites, revision },
          generation.current,
        );
        last.current = fingerprint;
        if (active.current && token === serial.current) {
          status('Saved locally');
          pending.current = false;
          if (explicit) toast('Draft saved on this device');
        }
        return true;
      } catch (error) {
        if (active.current && token === serial.current) {
          status('Unsaved');
          toast(
            error instanceof DraftConflict
              ? error.message
              : 'Could not save locally. Check available storage or export before leaving.',
          );
        }
        return false;
      }
    };
    chain.current = chain.current.then(write, write);
    return chain.current;
  }
  useLayoutEffect(() => {
    if (last.current === fingerprint && !pending.current) return;
    // An earlier save may finish during this edit's debounce window.
    // Invalidate it immediately so it cannot clear the new unsaved flag.
    serial.current++;
    pending.current = true;
    if (session.blocked) return;
    status('Saving…');
    timer.current = setTimeout(() => save(), 550);
    const flush = () => {
      if (document.hidden && pending.current) void save();
    };
    document.addEventListener('visibilitychange', flush);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [fingerprint]);
  useEffect(() => {
    active.current = true;
    const warn = (e) => {
      if (pending.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      active.current = false;
      clearTimeout(timer.current);
      window.removeEventListener('beforeunload', warn);
    };
  }, []);
  async function leave(callback) {
    pause();
    if (pending.current) {
      const writing = save(),
        token = serial.current;
      const saved = await writing;
      if (!active.current || token !== serial.current) return;
      if (!saved && !window.confirm('This draft could not be saved. Leave without saving your latest changes?'))
        return;
    }
    callback();
  }
  // Sample only the active clip first. Keep network activity bounded for large media bins.
  useEffect(() => {
    const controller = new AbortController(),
      { signal } = controller;
    const fill = async () => {
      const videos = Object.values(session.assets).filter((a) => a.remote && a.kind === 'video');
      for (const asset of videos) {
        if (signal.aborted) return;
        try {
          const data = await inspectVideo(
            asset.src,
            signal,
            asset.id === 'source' ? Math.min(16, Math.max(4, Math.ceil(asset.duration * 1.6))) : 1,
          );
          if (!signal.aborted)
            setAssets((prev) => prev[asset.id]?.src !== asset.src ? prev : ({
              ...prev,
              [asset.id]: {
                ...asset,
                ...data,
                duration: asset.duration || data.duration,
                thumb: asset.thumb || data.thumb,
              },
            }));
        } catch {}
      }
      for (const a of Object.values(session.assets).filter(
        (a) => a.remote && a.kind === 'audio' && a.bytes <= 36000000,
      )) {
        if (signal.aborted) return;
        try {
          const response = await fetch(a.src, { signal });
          if (!response.ok) continue;
          const peaks = await audioPeaks(await response.blob());
          if (peaks && !signal.aborted) setAssets((prev) => ({ ...prev, [a.id]: { ...a, peaks } }));
        } catch {}
      }
    };
    // Let the player decode its first frame before competing for seek/decoder work.
    const timer = setTimeout(() => void fill(), 500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, []);
  return { saveState, save, leave, revision, setRevision };
}
