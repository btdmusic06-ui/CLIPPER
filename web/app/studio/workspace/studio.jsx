import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDraft } from './useDraft';
import { makeCaptions, inspectVideo, revisionAsset } from './project';
import { nativeParts, checkRevision, renderRevision, prepareLocalDownloadBlob } from './revision';
import * as api from '@studio/lib/api';
import {
  uid,
  templates,
  stock,
  clip,
  audioClip,
  overlay,
  title,
  clamp,
  time,
  length,
  finish,
  sequence,
  frameAt,
  lane,
  find,
  remove,
  update,
  split,
  trim,
  duration,
  addTemplate,
  applyTemplateStyle,
  mergeCaptions,
  filename,
  aspect,
  download,
  ratios,
  stickers,
  STICKER_BY_ID,
  CAPTION_STYLE_BY_ID,
  clearStickerThumbCache,
  local,
  phase,
} from './model';
import { Mixer, inspectFile, recordType, audioPeaks } from './media';
import { render, onReady, releaseScratch } from './engine';
import {
  normalizeResolutionId,
  normalizeFps,
  normalizeQuality,
  resolveExportDimensions,
  targetVideoBitrate,
  AUDIO_BITRATE_BPS,
  MAX_REVISION_UPLOAD_BYTES,
  selectExportMimeTypes,
  describeCodec,
  formatBytes,
} from './exportConfig';

function stopCapture(ex) {
  ex.controller.abort();
  if (ex.rec && ex.rec.state !== 'inactive') ex.rec.stop();
  ex.stream?.getVideoTracks().forEach((t) => t.stop());
}
export function useStudioState(narrow, session, host) {
  const [project, setProject] = useState(session.project),
    [assets, setAssets] = useState(session.assets);
  const [timeNow, setTime] = useState(0),
    [playing, run] = useState(false),
    [muted, mute] = useState(false);
  const [selected, select] = useState(narrow ? null : session.project.clips[0]?.id),
    [tab, setTab] = useState('Media'),
    [panel, setPanel] = useState('Video');
  const [phone, phoneMode] = useState(false),
    [drawer, sheet] = useState(null),
    [modal, dialog] = useState(null),
    [message, notify] = useState(''),
    [view, setView] = useState('Fit');
  const [zoom, setZoom] = useState(1),
    [snap, setSnap] = useState(true),
    [focus, focusPlayer] = useState(false);
  const [peek, preview] = useState(null),
    [capturing, recording] = useState(null),
    [progress, tick] = useState(0);
  const [frameReady, setFrameReady] = useState(false);
  const [savedPresets, setPresets] = useState(session.presets),
    [favorites, setFavorites] = useState(session.favorites);
  const [picker, setPicker] = useState(null),
    [drop, dragging] = useState(null);
  const mobile = narrow || phone;
  const proj = useRef(project),
    timeRef = useRef(timeNow),
    raf = useRef(0),
    start = useRef(0),
    running = useRef(false),
    timer = useRef(),
    draw = useRef(() => {}),
    icons = useRef({});
  const history = useRef({ past: [], future: [], last: null, stamp: 0 }),
    filePicker = useRef(),
    fileTarget = useRef(),
    root = useRef(),
    canvas = useRef(),
    exporter = useRef(null);
  const refs = useRef({}),
    registry = useRef(session.urls),
    mix = useRef(null),
    [revision, redraw] = useState(0);
  const toast = useCallback((s) => {
    notify(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => notify(''), 2850);
  }, []);
  if (!mix.current) mix.current = new Mixer(() => draw.current(), toast);
  const seq = useMemo(() => sequence(project), [project]);
  const total = duration(project),
    current = frameAt(seq, timeNow),
    sel = find(project, selected);
  const chosen = sel?.kind === 'video' ? sel : current;
  const refresh = () => redraw((x) => x + 1);
  const draft = useDraft({ session, project, assets, setAssets, savedPresets, favorites, toast, pause });
  const [busyCaptions, captionBusy] = useState(false),
    [exportError, setExportError] = useState(''),
    [completed, complete] = useState(null),
    [localExport, setLocalExport] = useState(null);
  const localExportUrlRef = useRef('');
  const clearLocalExport = useCallback(() => {
    if (localExportUrlRef.current) {
      URL.revokeObjectURL(localExportUrlRef.current);
      localExportUrlRef.current = '';
    }
    setLocalExport(null);
  }, []);
  const native = useMemo(() => nativeParts(session, project, assets), [project, assets]);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      running.current = false;
      const ex = exporter.current;
      if (ex) {
        exporter.current = null;
        stopCapture(ex);
      }
      if (localExportUrlRef.current) {
        URL.revokeObjectURL(localExportUrlRef.current);
        localExportUrlRef.current = '';
      }
      releaseScratch();
      clearStickerThumbCache();
    };
  }, []);
  const updateProject = useCallback((fn, tag = '', config = {}) => {
    const old = proj.current,
      next = typeof fn === 'function' ? fn(old) : fn;
    if (!next || old === next) return;
    const hist = history.current;
    if (!config.silent) {
      if (!tag || hist.last !== tag || Date.now() - hist.stamp > 700) {
        hist.past.push(old);
        if (hist.past.length > 90) hist.past.shift();
      }
      hist.last = tag;
      hist.stamp = Date.now();
      hist.future = [];
    }
    proj.current = next;
    setProject(next);
    if (timeRef.current > duration(next)) {
      timeRef.current = Math.max(0, duration(next) - 0.001);
      setTime(timeRef.current);
    }
  }, []);
  const patch = (id, change, tag = '') => {
    const item = find(proj.current, id);
    if (!item) return;
    if (proj.current.locked[lane(item)]) return toast('Unlock this track first');
    updateProject(
      (p) => update(p, id, typeof change === 'function' ? change(find(p, id)) : change),
      tag ? id + tag : '',
    );
  };
  const transfer = (back) => {
    pause();
    const h = history.current,
      from = back ? h.past : h.future,
      to = back ? h.future : h.past;
    if (!from.length) return;
    h.last = null;
    to.push(proj.current);
    const prev = from.pop();
    updateProject(prev, '', { silent: true });
    if (!find(prev, selected)) {
      select(null);
      setPanel('Details');
    }
    preview(null);
    setPicker(null);
    sheet(null);
  };
  function undo() {
    transfer(true);
  }
  function redo() {
    transfer(false);
  }
  function pause() {
    running.current = false;
    cancelAnimationFrame(raf.current);
    mix.current.pause();
    run(false);
  }
  const seek = useCallback((t, stop = true) => {
    if (stop) pause();
    const n = clamp(t, 0, duration(proj.current));
    timeRef.current = n;
    setTime(n);
    if (running.current) start.current = performance.now() - n * 1000;
    if (!running.current) refresh();
  }, []);
  function togglePlay() {
    if (running.current) {
      pause();
      return;
    }
    if (document.hidden) return;
    if (!duration(proj.current)) return toast('Add a clip to play the timeline');
    preview(null);
    try {
      mix.current.prime();
    } catch {
      return toast('Playback requires Web Audio in this browser.');
    }
    if (timeRef.current >= duration(proj.current) - 0.035) seek(0);
    running.current = true;
    start.current = performance.now() - timeRef.current * 1000;
    run(true);
    let last = 0,
      stamped = 0;
    const loop = (stamp) => {
      if (!running.current) return;
      if (document.hidden) {
        if (exporter.current) endExport(false);
        else pause();
        return;
      }
      let max = duration(proj.current),
        t = clamp((stamp - start.current) / 1000, 0, max);
      if (t >= max) {
        timeRef.current = max;
        setTime(max);
        pause();
        if (exporter.current) endExport(true);
        else draw.current();
        return;
      }
      const targetInterval = exporter.current?.fps >= 60 ? 12 : exporter.current?.fps === 24 ? 36 : 25;
      if (stamp - last > targetInterval) {
        last = stamp;
        timeRef.current = t;
        draw.current();
        if (stamp - stamped > 47) {
          stamped = stamp;
          setTime(t);
          if (exporter.current) tick(t / max);
        }
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  }
  draw.current = () => {
    if (!canvas.current) return;
    const ex = exporter.current,
      p = ex?.project || proj.current,
      t = Math.min(timeRef.current, Math.max(0, duration(p) - 0.0001));
    let visual = p;
    if (peek && !ex && !running.current && peek.id) visual = update(p, peek.id, peek.change);
    try {
      if (ex && p !== proj.current) throw Error('The project changed. Start the export again.');
      mix.current.sync(visual, assets, t, running.current, muted || !!ex, !!ex?.rec);
      const ready = render(canvas.current, visual, assets, t, mix.current.players, icons.current);
      if (!running.current) setFrameReady(ready);
      return ready;
    } catch (error) {
      if (ex) {
        endExport(false);
        setExportError(error.message || 'The timeline could not be recorded.');
      } else {
        pause();
        setFrameReady(false);
        toast('The frame could not be displayed. Check the media file.');
      }
      return false;
    }
  };
  useLayoutEffect(() => {
    if (!running.current) draw.current();
  }, [project, assets, timeNow, peek, revision, playing, muted, capturing, mobile, focus]);
  useEffect(() => {
    const reload = () => draw.current();
    onReady(reload);
    document.fonts.ready.then(reload);
    document.fonts
      .load('850 120px Archivo')
      .then(reload)
      .catch(() => {});
    const leave = () => {
      if (exporter.current) {
        endExport(false);
        toast('Export stopped when the editor lost focus');
      }
      pause();
    };
    const visibility = () => {
      if (document.hidden) leave();
    };
    window.addEventListener('blur', leave);
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      onReady(() => {});
      window.removeEventListener('blur', leave);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', visibility);
      cancelAnimationFrame(raf.current);
      mix.current.dispose();
      mix.current = new Mixer(reload, toast);
      clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    const original = document.title;
    document.title = 'CLIPEX · ' + project.name;
    return () => {
      document.title = original;
    };
  }, [project.name]);
  useEffect(() => {
    sheet(null);
    setZoom(1);
    if (mobile) {
      select(null);
      setPanel('Details');
    } else if (!selected) {
      select(frameAt(seq, timeRef.current)?.id);
      setPanel('Video');
    }
  }, [mobile]);
  const choose = (id, mode, open = false, jump = true) => {
    preview(null);
    setPicker(null);
    const item = find(proj.current, id);
    if (!item) {
      select(null);
      setPanel('Details');
      sheet(null);
      return;
    }
    if (jump && (timeRef.current < item.start || timeRef.current >= finish(item)))
      seek(item.start + length(item) / 2);
    select(id);
    setPanel(
      mode ||
        {
          video: 'Video',
          audio: 'Basic',
          text: 'Text',
          caption: 'Captions',
          overlay: 'Video',
          sticker: 'Sticker',
        }[item.kind],
    );
    if (mobile) sheet(open ? 'inspector' : null);
  };
  function chooseTab(name) {
    preview(null);
    setTab(name);
    setPicker(null);
    if (name === 'Adjust') {
      if (chosen) choose(chosen.id, 'Adjust');
      if (mobile) sheet('inspector');
      return;
    }
    if (name === 'Captions') {
      const first = project.layers.filter((a) => a.kind === 'caption').sort((a, b) => a.start - b.start);
      if (first.length)
        choose(
          (first.find((a) => a.start <= timeNow && finish(a) >= timeNow) || first[0]).id,
          'Captions',
          false,
          false,
        );
    }
    if (['Effects', 'Filters', 'Transitions'].includes(name) && chosen && sel?.kind !== 'video')
      choose(chosen.id, 'Video');
    if (mobile) sheet('library');
  }
  function openPanel(name) {
    if (!sel && current) {
      select(current.id);
    }
    setPanel(name);
    if (mobile) sheet('inspector');
  }
  function performSplit(id = selected, t = timeNow) {
    const selectedItem = find(project, id);
    const target =
      selectedItem && t >= selectedItem.start && t <= finish(selectedItem) ? selectedItem : frameAt(seq, t);
    if (!target) return;
    const result = split(project, target.id, t);
    if (!result)
      return toast(
        project.locked[lane(target)] ? 'Unlock this track first' : 'Move the playhead inside the selected clip',
      );
    pause();
    updateProject(result.project);
    choose(result.id, undefined, false, false);
  }
  function cutFrom(side) {
    const c = sel || current;
    if (c && timeNow > c.start + 0.2 && timeNow < finish(c) - 0.2) {
      updateProject(trim(project, c, side, timeNow - (side === 'left' ? c.start : finish(c))));
      if (c.kind === 'video' && side === 'left') seek(c.start);
    } else toast('Place the playhead inside the clip');
  }
  function discard(id = selected) {
    const c = find(proj.current, id);
    if (!c || project.locked[lane(c)]) return toast('Select an unlocked clip');
    pause();
    if (panel === 'Transition' && c.kind === 'video') {
      patch(id, { transition: 'None' });
      choose(id, 'Video');
      return;
    }
    const next = remove(proj.current, id);
    updateProject(next);
    choose(null);
    seek(Math.min(timeNow, Math.max(0, duration(next) - 0.03)));
  }
  function duplicate() {
    if (!sel || project.locked[lane(sel)]) return;
    const copy = { ...sel, id: uid(), start: finish(sel) };
    if (sel.kind === 'video') {
      const clips = [...project.clips];
      clips.splice(sel.index + 1, 0, copy);
      updateProject({ ...project, clips });
    } else {
      if (copy.start >= total) copy.start = Math.max(0, total - length(copy));
      if (sel.kind === 'audio') copy.bus = sel.bus === 'sound' ? 'music' : 'sound';
      if (['text', 'sticker', 'overlay', 'caption'].includes(sel.kind)) copy.y = clamp(copy.y - 12, -42, 42);
      updateProject({ ...project, layers: [...project.layers, copy] });
    }
    choose(copy.id);
  }
  function addLayer(item, mode, open = true) {
    if (project.locked[lane(item)]) return toast('Unlock this track first');
    updateProject((p) => ({ ...p, layers: [...p.layers, item] }));
    choose(item.id, mode, open);
  }
  function addTitle(style = 'Classic', text = 'Add text', at = timeRef.current) {
    const t = title(text, Math.max(0, Math.min(at, total - 0.5)), 3, style);
    if (style === 'Cinematic') t.sub = 'YOUR STORY';
    addLayer(t, 'Text');
  }
  function addSticker(icon, at = timeRef.current) {
    const vec = STICKER_BY_ID[icon];
    addLayer(
      {
        ...title(vec ? vec.name : icon, Math.max(0, Math.min(at, total - 0.5))),
        kind: 'sticker',
        icon,
        color: vec?.color || vec?.bg || '#ffdb65',
        customColor: false,
      },
      'Sticker',
    );
  }
  function applyCaptionStyle(styleId, animId) {
    const preset = CAPTION_STYLE_BY_ID[styleId];
    const nextAnim = animId || preset?.defaultAnim || project.captions?.animation || 'Word Pop';
    const hasCaptions = project.layers.some((l) => l.kind === 'caption');
    if (project.locked.caption) return toast('Unlock captions first');
    updateProject((p) => ({
      ...p,
      captions: { ...p.captions, style: styleId, animation: nextAnim },
      layers: p.layers.map((l) =>
        l.kind === 'caption'
          ? {
              ...l,
              style: styleId,
              captionAnim: nextAnim,
              color: preset?.color || l.color,
              colorCustom: false,
              accentColor: preset?.accentColor || l.accentColor,
            }
          : l,
      ),
    }));
    toast(hasCaptions ? 'Caption style: ' + styleId : 'Default caption style set to ' + styleId);
  }
  function addMedia(a, at, mode) {
    if (!a) return;
    if (!a.duration) return toast('This media is still loading. Try again shortly.');
    const target = at ?? timeRef.current,
      when = Math.max(0, Math.min(target, total - 0.25));
    if (mode?.replace) {
      const old = find(proj.current, mode.replace);
      if (!old || a.kind === 'audio') return toast('Select a picture or video to fill this slot');
      patch(old.id, { asset: a.id, in: 0, loop: a.kind === 'video' && a.duration < old.span });
      choose(old.id, old.group ? 'Template' : 'Video', !!old.group);
      toast('Replaced media and kept the timing');
      return;
    }
    if (a.kind === 'audio' || mode?.audio) {
      const bus = mode?.bus || (a.id === 'rain' ? 'sound' : a.id === 'music' ? 'music' : 'voice');
      addLayer(audioClip(a, when, bus), 'Basic', false);
      return;
    }
    if (mode?.overlay) {
      addLayer(overlay(a, when, Math.min(a.duration, 4.8)), 'Video', false);
      return;
    }
    if (proj.current.locked.video) return toast('Unlock the video track first');
    const item = clip(a),
      atIndex = at == null ? -1 : sequence(proj.current).findIndex((c) => target < c.start + length(c) / 2);
    updateProject((p) => {
      const clips = [...p.clips];
      clips.splice(atIndex < 0 ? clips.length : atIndex, 0, item);
      return { ...p, clips };
    });
    choose(item.id, 'Video', false);
    seek(find(proj.current, item.id).start + 0.02);
  }
  function putTemplate(name, at = duration(proj.current), mode = 'style') {
    const tpl = templates.find((t) => t.name === name);
    if (!tpl) return;
    if (mode === 'style' && proj.current.clips.length > 0) {
      if (project.locked.video || project.locked.text) return toast('Unlock video and titles first');
      const result = applyTemplateStyle(proj.current, tpl);
      pause();
      updateProject(result.project);
      seek(0.2);
      choose(result.id, 'Text', false, false);
      dialog(null);
      toast(tpl.name + ' applied to your clips · Undo anytime');
      return;
    }
    if (project.locked.video || project.locked.music || project.locked.text)
      return toast('Unlock video, titles and music first');
    const result = addTemplate(proj.current, tpl, at);
    pause();
    updateProject(result.project);
    seek(result.start + 0.6);
    choose(result.id, 'Template', true, false);
    dialog(null);
    toast(tpl.name + ' added · ' + tpl.items.length + ' editable slots');
  }
  function applyTransition(name, id) {
    let target = id ? seq.find((c) => c.id === id) : chosen;
    if (seq.length < 2) return toast('Add a second clip to place a transition');
    if (!target || target.index === seq.length - 1) target = seq.at(-2);
    if (project.locked.video) return toast('Unlock video first');
    patch(target.id, { transition: name });
    choose(target.id, 'Transition', true, false);
    seek(finish(target) - Math.min(length(target) * 0.24, target.transLength / 2));
  }
  function applyLook(name, category = 'Filters', target = chosen) {
    if (!target) return toast('Select a clip first');
    const fx = category === 'Effects';
    if (project.locked.video) return toast('Unlock video first');
    patch(target.id, fx ? { effect: name } : { filter: name });
    choose(target.id, fx ? 'Effect' : 'Adjust', true);
    preview(null);
  }
  function keyframe(clear = false) {
    if (!chosen) return;
    const u = phase(chosen.points, local(chosen, timeNow)),
      frames = chosen.frames || [];
    const near = frames.find((f) => Math.abs(f.t - u) < 0.012);
    const { x, y, scale, rotate } = chosen;
    const next = clear
      ? []
      : near
        ? frames.filter((f) => f !== near)
        : [...frames, { t: u, x, y, scale, rotate }].sort((a, b) => a.t - b.t);
    patch(chosen.id, { frames: next });
  }
  function transform(c, change, tag = 'position') {
    patch(
      c.id,
      (prev) => {
        if (!prev.frames?.length) return change;
        const u = phase(prev.points, local(prev, timeRef.current));
        const { x, y, scale, rotate } = prev;
        const frames = [
          ...prev.frames.filter((k) => Math.abs(k.t - u) > 0.012),
          { x, y, scale, rotate, t: u, ...change },
        ].sort((a, b) => a.t - b.t);
        return { ...change, frames };
      },
      tag,
    );
  }
  async function captions() {
    if (project.locked.caption || busyCaptions) return toast('Unlock captions before generating');
    const before = proj.current;
    captionBusy(true);
    try {
      const p = await makeCaptions(before, session);
      if (!active.current) return;
      if (before !== proj.current)
        return toast('The edit changed. Generate captions again to keep timing aligned.');
      updateProject(p);
      const rows = p.layers.filter((c) => c.kind === 'caption');
      choose(rows[0].id, 'Captions', true, false);
      seek(rows[0].start + 0.01);
      toast(rows.length + ' caption lines added');
    } catch (error) {
      toast(error.message || 'Cannot generate these captions.');
    } finally {
      captionBusy(false);
    }
  }
  function manualCaption() {
    const at = Math.min(timeRef.current, Math.max(0, total - 0.25));
    const capStyle = project.captions?.style || 'Subtitle Classic';
    const capAnim = project.captions?.animation || CAPTION_STYLE_BY_ID[capStyle]?.defaultAnim || 'None';
    addLayer(
      {
        ...title('Caption', at, Math.min(2.5, total - at), capStyle),
        kind: 'caption',
        captionAnim: capAnim,
        size: 87,
        y: 35,
      },
      'Captions',
    );
  }
  function merge(id) {
    if (project.locked.caption) return toast('Unlock captions first');
    updateProject((p) => mergeCaptions(p, id));
  }
  function pickMedia(target) {
    setPicker(target);
    setTab('Media');
    if (mobile) sheet('library');
  }
  function askFiles(mode) {
    pause();
    fileTarget.current = mode || picker;
    if (filePicker.current) {
      filePicker.current.accept = mode?.audio
        ? 'audio/*'
        : mode?.replace || picker?.replace || mode?.overlay || picker?.overlay
          ? 'image/*,video/*'
          : 'image/*,video/*,audio/*';
      filePicker.current.click();
    }
  }
  async function importFiles(files, mode = fileTarget.current, auto = false, at) {
    if (!files?.length) return;
    const selectedFiles = Array.from(files);
    fileTarget.current = null;
    let ok = 0,
      bad = 0;
    for (const f of selectedFiles) {
      try {
        const a = await inspectFile(f);
        if (!active.current) {
          URL.revokeObjectURL(a.src);
          return;
        }
        a.blob = f;
        registry.current.add(a.src);
        setAssets((old) => ({ ...old, [a.id]: a }));
        if (a.kind === 'audio')
          audioPeaks(f)
            .then((peaks) => {
              if (peaks) setAssets((old) => ({ ...old, [a.id]: { ...a, peaks } }));
            })
            .catch(() => {});
        if (auto || mode || !proj.current.clips.length || mobile) addMedia(a, at, mode);
        ok++;
        if (mode?.replace) break;
      } catch {
        bad++;
      }
    }
    if (!mode && !auto && !mobile) {
      setTab('Media');
      setPicker(null);
    }
    if (bad || (!mode && !auto))
      toast(
        (ok ? ok + ' file' + (ok > 1 ? 's' : '') + ' imported locally' : '') +
          (bad ? (ok ? ' · ' : '') + bad + ' unsupported file' + (bad > 1 ? 's' : '') : ''),
      );
  }
  function reset() {
    pause();
    updateProject(session.initial);
    seek(0);
    choose(mobile ? null : session.initial.clips[0].id, 'Video', false, false);
    setZoom(1);
    setTab('Media');
    dialog(null);
    sheet(null);
    toast('Source restored. Undo to return to the last edit.');
  }
  async function deliverLocalDownload(p, blob, meta, notice) {
    const prepared = await prepareLocalDownloadBlob(blob, duration(p));
    if (!active.current) return;
    const outName = filename(p.name) + '-' + meta.resId + '-' + meta.fps + 'fps.' + prepared.ext;
    clearLocalExport();
    const url = URL.createObjectURL(prepared.blob);
    localExportUrlRef.current = url;
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    a.click();
    setLocalExport({
      url,
      filename: outName,
      size: prepared.blob.size,
      dims: meta.dims,
      fps: meta.fps,
      resId: meta.resId,
      codecLabel: meta.codecLabel,
      notice,
    });
  }
  async function finishRevision(p, resId, fps, parts, blob, meta) {
    recording({ saving: true });
    tick(1);
    try {
      // If user chose local-only download, or recording exceeds the 200 MB backend upload limit,
      // or duration > 120s, or media bin is full, deliver the full-res file locally without failing.
      const assetCount = Object.values(assets).filter((a) => a.assetId).length;
      if (meta?.mode === 'local' && blob) {
        await deliverLocalDownload(
          p,
          blob,
          meta,
          'Downloaded full-resolution ' +
            meta.dims.width +
            '×' +
            meta.dims.height +
            ' (' +
            fps +
            ' fps) directly to your device.',
        );
        return;
      }
      if (!parts && blob && blob.size > MAX_REVISION_UPLOAD_BYTES) {
        await deliverLocalDownload(
          p,
          blob,
          meta,
          'Your ' +
            meta.resId.toUpperCase() +
            ' export (' +
            formatBytes(blob.size) +
            ') exceeds the 200 MB cloud revision limit, so it was downloaded directly to your device at full resolution.',
        );
        return;
      }
      if (!parts && blob && (duration(p) > 120 || assetCount >= 20 || !session.features.timeline_media)) {
        await deliverLocalDownload(
          p,
          blob,
          meta,
          'Downloaded at full ' +
            meta.dims.width +
            '×' +
            meta.dims.height +
            ' resolution locally (project revision limit reached or unavailable).',
        );
        return;
      }
      const { result, segmentAsset } = await renderRevision(session, p, resId, parts, blob, fps);
      if (!active.current) return;
      const a = revisionAsset(session.pid, { ...result, duration: duration(p) });
      setAssets((old) => ({ ...old, ...(segmentAsset ? { [segmentAsset.id]: segmentAsset } : {}), [a.id]: a }));
      draft.setRevision(result.revision);
      complete(result);
      const controller = new AbortController();
      inspectVideo(a.src, controller.signal)
        .then((data) => {
          if (active.current) setAssets((old) => ({ ...old, [a.id]: { ...a, ...data } }));
        })
        .catch(() => {});
      try {
        const out = await api.downloadUrlAsBlob(result.download);
        if (active.current) download(out, filename(p.name) + '.mp4');
      } catch {
        toast('Saved. Use Download MP4 to try downloading again.');
      }
    } catch (e) {
      if (!active.current) return;
      // Graceful non-destructive fallback: never lose a finished local 2K/4K capture if revision upload fails.
      if (!parts && blob && blob.size > 0 && meta) {
        try {
          await deliverLocalDownload(
            p,
            blob,
            meta,
            'Downloaded full-resolution ' +
              meta.dims.width +
              '×' +
              meta.dims.height +
              ' locally. Cloud revision upload was skipped: ' +
              (e.message || 'upload limit reached.'),
          );
          return;
        } catch {
          // fall through to standard error display
        }
      }
      setExportError(e.message || 'Could not save your revision. The draft is unchanged.');
    } finally {
      releaseScratch();
      if (active.current) recording(null);
    }
  }
  async function startExport(optionsOrHeight) {
    if (capturing || exporter.current) return;
    const opts =
      typeof optionsOrHeight === 'object' && optionsOrHeight !== null
        ? optionsOrHeight
        : { resolution: optionsOrHeight, fps: 30, quality: 'high', mode: 'revision' };
    const p = proj.current;
    const resId = normalizeResolutionId(opts.resolution) || '1080p';
    const fps = normalizeFps(opts.fps);
    const quality = normalizeQuality(opts.quality);
    const mode = opts.mode === 'local' ? 'local' : 'revision';
    const dims = resolveExportDimensions(p.ratio, resId);
    if (!dims) return setExportError('Choose a supported aspect ratio and export resolution.');

    clearLocalExport();
    complete(null);
    setExportError('');

    if (mode === 'revision') {
      const issue = checkRevision(session, p, resId, fps);
      if (issue) {
        // Allow local fallback if only duration/timeline_media blocks revision, otherwise surface plan/validation error.
        if (!/plan|aspect ratio|resolution|frame rate/i.test(issue) && duration(p) >= 0.5) {
          // continue as local-capable capture; finishRevision will deliver locally
        } else {
          setExportError(issue);
          return;
        }
      }
      if (native) return finishRevision(p, resId, fps, native, null, { resId, fps, dims, mode });
    }

    const candidates = selectExportMimeTypes(resId);
    if (!candidates.length || !canvas.current?.captureStream)
      return setExportError('This browser does not support video recording for ' + resId.toUpperCase() + '.');
    if (document.hidden) return setExportError('Keep this tab visible while recording.');

    pause();
    const state = {
      controller: new AbortController(),
      previous: timeRef.current,
      project: p,
      ready: false,
      fps,
    };
    const { signal } = state.controller;
    exporter.current = state;
    try {
      mix.current.prime();
      recording({ width: dims.width, height: dims.height, fps, resId, quality, mode });
      tick(0);
      seek(0);
      await document.fonts.ready;
      if (signal.aborted) return;
      await mix.current.prepare(p, assets, signal);
      if (signal.aborted) return;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (signal.aborted) return;
      if (document.hidden || !draw.current())
        throw Error('Keep this tab visible and wait for the first frame to load.');
      const stream = (state.stream = canvas.current.captureStream(fps));
      for (const audio of mix.current.capture.stream.getAudioTracks()) stream.addTrack(audio);

      const bitrate = targetVideoBitrate(resId, fps, quality);
      const chunks = [];
      let rec = null;
      let chosenMime = candidates[0];
      let lastErr = null;
      // Probe candidate encoders with graceful fallback if a high-profile codec fails at 2K/4K.
      for (const mime of candidates) {
        try {
          const attempt = new MediaRecorder(stream, {
            mimeType: mime,
            videoBitsPerSecond: bitrate,
            audioBitsPerSecond: AUDIO_BITRATE_BPS,
          });
          attempt.ondataavailable = (ev) => {
            if (ev.data.size) chunks.push(ev.data);
          };
          attempt.start(500);
          rec = attempt;
          chosenMime = attempt.mimeType || mime;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!rec) {
        throw Error(
          'Your browser could not initialize a ' +
            resId.toUpperCase() +
            ' encoder (' +
            (lastErr?.message || 'codec unsupported') +
            '). Try lowering resolution or switching to 30 fps.',
        );
      }

      const meta = { resId, fps, quality, dims, mode, codecLabel: describeCodec(chosenMime) };
      state.rec = rec;
      rec.onerror = () => {
        if (!active.current || (exporter.current !== state && !state.ready)) return;
        state.ready = false;
        if (exporter.current === state) endExport(false);
        releaseScratch();
        recording(null);
        setExportError(
          'The browser encoder failed at ' +
            dims.width +
            '×' +
            dims.height +
            '. Try Balanced quality, 30 fps, or 1440p/1080p.',
        );
      };
      rec.onstop = () => {
        if (exporter.current === state) {
          endExport(false);
          setExportError('Recording ended early. Retry the export.');
          return;
        }
        if (!state.ready || !active.current) return;
        if (!chunks.length) {
          releaseScratch();
          recording(null);
          setExportError('Empty video. Retry in a supported browser.');
          return;
        }
        void finishRevision(p, resId, fps, null, new Blob(chunks, { type: chosenMime }), meta);
      };
      togglePlay();
    } catch (err) {
      if (signal.aborted) return;
      endExport(false);
      setExportError(err.message || 'The browser could not capture this timeline.');
    }
  }
  function endExport(save) {
    const ex = exporter.current;
    if (!ex) return;
    ex.ready = save;
    pause();
    exporter.current = null;
    stopCapture(ex);
    if (save) recording({ saving: true });
    else {
      releaseScratch();
      recording(null);
    }
    seek(ex.previous);
    if (!save) toast('Export canceled');
  }
  function showModal(name) {
    pause();
    setExportError('');
    complete(null);
    clearLocalExport();
    dialog(name);
  }
  function setMobile(value) {
    phoneMode(value);
    sheet(null);
    setView('Fit');
    focusPlayer(false);
  }
  function maybeToggleKey(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.defaultPrevented || capturing) return;
    if (e.key === 'Escape') {
      if (modal) return;
      if (drawer) sheet(null);
      else if (focus) focusPlayer(false);
      else if (picker) setPicker(null);
      else choose(null);
      return;
    }
    if (modal || e.composedPath()[0]?.closest?.('input,textarea,select,[contenteditable=true]')) return;
    const mod = e.ctrlKey || e.metaKey,
      key = e.key.toLowerCase();
    const bind = (test, f) => {
      if (!test) return false;
      e.preventDefault();
      f();
      return true;
    };
    if (mod) {
      if (
        bind(key === 's', () => draft.save(true)) ||
        bind(key === 'z', e.shiftKey ? redo : undo) ||
        bind(key === 'y', redo) ||
        bind(key === 'b', () => performSplit()) ||
        bind(key === 'd', duplicate) ||
        bind(key === 'e', () => showModal('export'))
      )
        return;
      return;
    }
    if (
      bind(e.code === 'Space', togglePlay) ||
      bind(key === 'arrowleft', () => seek(timeRef.current - (e.shiftKey ? 1 : 1 / 30))) ||
      bind(key === 'arrowright', () => seek(timeRef.current + (e.shiftKey ? 1 : 1 / 30))) ||
      bind(key === 'home', () => seek(0)) ||
      bind(key === 'end', () => seek(total))
    )
      return;
    if (
      bind(key === 'delete' || key === 'backspace', () => discard()) ||
      bind(key === 's', () => performSplit()) ||
      bind(key === 'm', () => marker()) ||
      bind(key === '?', () => showModal('shortcuts')) ||
      bind(key === 'f', () => focusPlayer(!focus))
    )
      return;
    bind(key === '=' || key === '+', () => setZoom((z) => Math.min(z + 0.5, 8)));
    bind(key === '-', () => setZoom((z) => Math.max(z - 0.5, 1)));
  }
  function marker() {
    const t = timeRef.current,
      close = project.markers.find((m) => Math.abs(m - t) < 0.1);
    updateProject((p) => ({
      ...p,
      markers: close === undefined ? [...p.markers, t] : p.markers.filter((m) => m !== close),
    }));
  }
  useEffect(() => {
    document.addEventListener('keydown', maybeToggleKey);
    return () => document.removeEventListener('keydown', maybeToggleKey);
  });
  return {
    session,
    host,
    ...draft,
    manualCaption,
    busyCaptions,
    exportError,
    completed,
    localExport,
    clearLocalExport,
    native,
    project,
    assets,
    seq,
    selected,
    sel,
    chosen,
    current,
    total,
    timeNow,
    timeRef,
    playing,
    muted,
    mute,
    select,
    choose,
    panel,
    setPanel,
    openPanel,
    tab,
    chooseTab,
    peek,
    preview,
    setTab,
    phone,
    mobile,
    narrow,
    setMobile,
    drawer,
    sheet,
    modal,
    dialog,
    showModal,
    message,
    toast,
    zoom,
    setZoom,
    snap,
    setSnap,
    view,
    setView,
    focus,
    focusPlayer,
    capturing,
    progress,
    startExport,
    endExport,
    frameReady,
    undo,
    redo,
    canUndo: !!history.current.past.length,
    canRedo: !!history.current.future.length,
    savedPresets,
    setPresets,
    favorites,
    setFavorites,
    picker,
    setPicker,
    drop,
    dragging,
    refs,
    root,
    canvas,
    icons,
    filePicker,
    askFiles,
    importFiles,
    pause,
    togglePlay,
    seek,
    refresh,
    updateProject,
    patch,
    keyframe,
    transform,
    marker,
    performSplit,
    cutFrom,
    discard,
    duplicate,
    addTitle,
    addSticker,
    applyCaptionStyle,
    addMedia,
    addLayer,
    putTemplate,
    applyTransition,
    applyLook,
    captions,
    merge,
    pickMedia,
    reset,
  };
}
