import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDraft } from './useDraft';
import { makeCaptions, inspectVideo, revisionAsset, prepareRevisionRestore, allowedResolutionsFor } from './project';
import { storeRevisionDraft } from './drafts';
import { nativeParts, checkRevision, checkDirectExport, verifyDirectCapture, renderRevision, prepareLocalDownloadBlob } from './revision';
import * as api from '../lib/api';
import { makeFramingTake } from './framingTake.mjs';
import {
  uid,
  templates,
  stock,
  hasMissingBundledAudio, missingBundledAudioMessage, relinkRetiredAudio,
  clip,
  audioClip,
  overlay,
  backdrop,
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
  OVERLAY_BY_ID,
  TEXT_TEMPLATE_BY_ID,
  MASK_BY_ID,
  COLOR_GRADE_BY_ID,
  sfxWavFile,
  defaultGrade,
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
  selectExportMimeTypes,
  describeCodec,
} from './exportConfig';

function releaseCapture(ex) {
  clearTimeout(ex.releaseTimer);
  ex.releaseAudio?.();
  ex.stream?.getVideoTracks().forEach((track) => track.stop());
}
function stopCapture(ex) {
  ex.controller.abort();
  if (ex.rec && ex.rec.state !== 'inactive') {
    // Recorder stop is asynchronous. Let it flush final encoded data before
    // ending its video track; stopping track first can yield an empty clip.
    try { ex.rec.requestData(); } catch {}
    try { ex.rec.stop(); } catch {}
    ex.releaseTimer = setTimeout(() => releaseCapture(ex), 2000);
  } else releaseCapture(ex);
}
function recorderStarted(rec, signal) {
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timer);
      rec.removeEventListener('start', ready);
      rec.removeEventListener('error', fail);
      signal.removeEventListener('abort', canceled);
      error ? reject(error) : resolve();
    };
    const ready = () => finish();
    const fail = () => finish(Error('The browser could not start recording.'));
    const canceled = () => finish(Error('Recording canceled.'));
    const timer = setTimeout(() => finish(Error('The video recorder did not start. Retry with a supported browser.')), 8000);
    rec.addEventListener('start', ready, { once: true });
    rec.addEventListener('error', fail, { once: true });
    signal.addEventListener('abort', canceled, { once: true });
    if (signal.aborted) canceled();
  });
}
export function useStudioState(narrow, session, host) {
  const [project, setProject] = useState(session.project),
    [assets, setAssets] = useState(session.assets);
  const [timeNow, setTime] = useState(0),
    [playing, run] = useState(false),
    [muted, mute] = useState(false);
  const [selected, select] = useState(narrow ? null : session.project.clips[0]?.id),
    [tab, setTab] = useState(host.initialTool || 'Media'),
    [panel, setPanel] = useState('Video');
  const [phone, phoneMode] = useState(false),
    [drawer, sheet] = useState(null),
    [modal, dialog] = useState(session.requestedRevision ? { type: 'asset', id: 'revision-' + session.requestedRevision } : null),
    [message, notify] = useState(''),
    [view, setView] = useState('Fit');
  const [zoom, setZoom] = useState(1),
    [snap, setSnap] = useState(true),
    [focus, focusPlayer] = useState(false);
  const [peek, preview] = useState(null),
    [capturing, recording] = useState(null),
    [progress, tick] = useState(0);
  const [frameReady, setFrameReady] = useState(false), [previewAttempt, setPreviewAttempt] = useState(0);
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
    [restoringRevision, setRestoringRevision] = useState(false),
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
  const restoreController = useRef(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      restoreController.current?.abort();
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
  function retryPreview() {
    if (exporter.current || capturing) return;
    pause();
    for (const id of mix.current.players.keys()) mix.current.drop(id);
    setFrameReady(false);
    setPreviewAttempt(n => n + 1);
    refresh();
  }
  function togglePlay() {
    if (running.current) {
      pause();
      return;
    }
    if (document.hidden) return;
    if (!frameReady) return toast('Wait for a verified video frame or retry the preview.');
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
      if (mobile) sheet('library');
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
    if (['Effects', 'Filters', 'Transitions', 'Animations', 'Masks', 'Adjust'].includes(name) && chosen && sel?.kind !== 'video')
      choose(chosen.id, name === 'Adjust' ? 'Adjust' : 'Video');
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
    if (!a || a.missing) return;
    if (!a.duration) return toast('This media is still loading. Try again shortly.');
    const target = at ?? timeRef.current,
      when = Math.max(0, Math.min(target, total - 0.25));
    if (mode?.relink) {
      const old = find(proj.current, mode.relink);
      if (!old || !assets[old.asset]?.missing || proj.current.locked[lane(old)]) return toast('Select an unlocked missing audio clip.');
      const relink = relinkRetiredAudio(old, a);
      if (!relink) return toast('Choose owned audio at least ' + Number(old.span.toFixed(2)) + 's long, or trim this clip first.');
      patch(old.id, relink);
      choose(old.id, 'Basic', true, false);
      toast('Audio relinked from your file. Timing kept.');
      return;
    }
    if (mode?.replace) {
      const old = find(proj.current, mode.replace);
      if (!old || a.kind === 'audio') return toast('Select a picture or video to fill this slot');
      patch(old.id, { asset: a.id, in: 0, loop: a.kind === 'video' && a.duration < old.span });
      choose(old.id, old.group ? 'Template' : 'Video', !!old.group);
      toast('Replaced media and kept the timing');
      return;
    }
    if (a.kind === 'audio' || mode?.audio) {
      const bus = mode?.bus || (a.effectSound ? 'sound' : 'voice');
      const item = audioClip(a, when, bus);
      if (mode?.effectSound) { item.fadeIn = 0; item.fadeOut = 0; }
      addLayer(item, 'Basic', false);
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
    patch(target.id, { transition: name, transitionRecipe: null });
    choose(target.id, 'Transition', true, false);
    seek(finish(target) - Math.min(length(target) * 0.24, target.transLength / 2));
  }
  function applyAnimation(name, cat = 'In') {
    const target = sel && sel.kind !== 'audio' ? sel : chosen;
    if (!target) return toast('Select a clip or layer first');
    if (project.locked[lane(target)]) return toast('Unlock this track first');
    const field = cat === 'Out' ? 'exit' : cat === 'Combo' ? 'motion' : 'enter';
    patch(target.id, { [field]: name });
    choose(target.id, 'Animation', true, false);
    seek(cat === 'Out' ? Math.max(target.start, finish(target) - (target.animLength || 0.55)) : target.start + 0.05);
  }
  function addBackdrop(id, at = timeRef.current) {
    const preset = OVERLAY_BY_ID[id];
    if (!preset) return;
    const when = Math.max(0, Math.min(at, Math.max(0, total - 0.5)));
    addLayer(backdrop(preset, when, Math.min(4.8, Math.max(1.2, total - when || 4))), 'Video', false);
  }
  function applyMask(id) {
    if (!chosen) return toast('Select a clip first');
    if (project.locked.video) return toast('Unlock video first');
    const preset = MASK_BY_ID[id];
    patch(chosen.id, (prev) => ({
      grade: { ...(prev.grade || defaultGrade()), mask: id, maskSize: preset?.size || 76, feather: preset?.feather || 0 },
    }));
    choose(chosen.id, 'Adjust', true, false);
  }
  function applyGradePreset(id) {
    if (!chosen) return toast('Select a clip first');
    if (project.locked.video) return toast('Unlock video first');
    const preset = COLOR_GRADE_BY_ID[id];
    if (!preset) return;
    patch(chosen.id, (prev) => ({
      grade: { ...(prev.grade || defaultGrade()), ...preset.grade },
      filter: preset.filter || prev.filter,
      lookRecipe: null,
    }));
    choose(chosen.id, 'Adjust', true, false);
  }
  function addTextTemplate(id, at = timeRef.current) {
    const preset = TEXT_TEMPLATE_BY_ID[id];
    if (!preset) return;
    if (project.locked.text) return toast('Unlock titles first');
    const when = Math.max(0, Math.min(at, Math.max(0, total - 0.5)));
    const layers = preset.elements.map((el, i) => ({
      ...title(el.text, when, 3, el.style),
      x: el.x || 0,
      y: el.y || 0,
      size: el.size || 100,
      enter: el.enter || 'Fade',
      start: when + i * 0.04,
    }));
    updateProject((p) => ({ ...p, layers: [...p.layers, ...layers] }));
    choose(layers[0].id, 'Text', false);
  }
  async function addSoundFx(id, at = timeRef.current) {
    try {
      await importFiles([sfxWavFile(id)], { audio: true, bus: 'sound', effectSound: true }, true, at);
    } catch (e) {
      toast(e.message || 'Could not add that sound');
    }
  }
  function applyLook(name, category = 'Filters', target = chosen) {
    if (!target) return toast('Select a clip first');
    const fx = category === 'Effects';
    if (project.locked.video) return toast('Unlock video first');
    patch(target.id, fx ? { effect: name, overlayRecipe: null } : { filter: name, lookRecipe: null });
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
  const sourceFrameLock = useRef(false);
  const [framingPending, setFramingPending] = useState(false);
  async function saveFramingTake(c, mode, gaming = null) {
    if (sourceFrameLock.current) return false;
    sourceFrameLock.current = true;
    setFramingPending(true);
    try {
      const result = await makeFramingTake(api, session, c, mode, gaming);
      if (!active.current) return false;
      const asset = revisionAsset(session.pid, result);
      asset.sourceFraming = true;
      asset.name = (mode === 'gaming_split' ? 'Gaming Split' : mode === 'split' ? 'Two-person split' : 'Speaker focus') + ' · ' + asset.name;
      setAssets(old => ({...old, [asset.id]:asset}));
      dialog({type:'asset', id:asset.id});
      toast('Portrait revision saved. Your timeline is unchanged.');
      return true;
    } catch (e) {
      if (active.current) toast(e.message || 'Framing failed. Your timeline is unchanged.');
      return false;
    } finally {
      sourceFrameLock.current = false;
      if (active.current) setFramingPending(false);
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
        if (mode?.effectSound) a.effectSound = true;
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
        if (mode?.replace || mode?.relink) break;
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
  async function addDub(d) {
    if (!/^[a-f0-9]{32}$/.test(d.id)) return toast('Invalid dubbed clip.');
    const controller = new AbortController();
    try {
      const a = { id: 'dub-' + d.id, kind: 'video', custom: true, remote: true,
        name: 'Dubbed ' + d.target_language.toUpperCase(), src: api.dubDownloadUrl(session.pid, d.id) };
      Object.assign(a, await inspectVideo(a.src, controller.signal));
      if (!active.current) return;
      setAssets((prev) => ({ ...prev, [a.id]: a }));
      addMedia(a);
      dialog(null);
      toast('Dubbed source clip added to the timeline.');
    } catch (e) { if (active.current) toast(e.message || 'The dubbed clip is unavailable.'); }
  }
  async function restoreRevision(a, renderedOnly = false) {
    if (restoringRevision || !a.revision) return;
    pause();
    const before = proj.current;
    const controller = new AbortController();
    restoreController.current?.abort();
    restoreController.current = controller;
    setRestoringRevision(true);
    try {
      const restored = await prepareRevisionRestore(session, a, assets, registry.current, controller.signal);
      if (controller.signal.aborted || !active.current || before !== proj.current) return;
      if (restored.kind === 'rendered' && !renderedOnly &&
          !window.confirm('This revision’s original editing layers are not available in this device’s editor. Open its saved MP4 as one editable video clip? The original revision stays unchanged; its old captions and effects remain baked in.')) return;
      setAssets(restored.assets);
      updateProject(restored.project);
      seek(0);
      choose(mobile ? null : restored.project.clips[0].id, 'Video', false, false);
      draft.setRevision(a.revision);
      dialog(null);
      toast(restored.kind === 'layers' ? 'Saved editing layers restored. Undo to return.' : 'Rendered copy opened. Original revision unchanged.');
    } catch (e) {
      if (!controller.signal.aborted && active.current) toast(e.message || 'Revision could not be opened.');
    } finally { if (active.current) setRestoringRevision(false); }
  }
  async function verifyDirectSession(p, resId, fps) {
    const current = await api.getSession();
    if (!current.authenticated || !current.account?.creative_owner_id ||
        current.account.creative_owner_id !== session.account?.creative_owner_id)
      throw Error('Your Studio session changed. Sign in again before downloading.');
    const issue = checkDirectExport({ ...session, account: current.account }, p, resId, fps);
    if (issue) throw Error(issue);
  }
  async function deliverLocalDownload(p, blob, meta, notice) {
    await verifyDirectSession(p, meta.resId, meta.fps);
    const prepared = await prepareLocalDownloadBlob(blob, duration(p));
    await verifyDirectCapture(prepared.blob, duration(p), meta.dims, meta.fps);
    if (!active.current) return;
    await verifyDirectSession(p, meta.resId, meta.fps);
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
      if (meta?.mode === 'local') {
        if (!blob) throw Error('No recorded local video is available.');
        await deliverLocalDownload(
          p, blob, meta,
          'Downloaded the verified full-resolution file directly to your device.'
        );
        return;
      }
      // A server revision is always subject to server authorization, watermark,
      // storage, duration and media validation. Never convert a rejected server
      // request into an unauthorized local download.
      const { result, segmentAsset } = await renderRevision(session, p, resId, parts, blob, fps);
      if (!active.current) return;
      const a = revisionAsset(session.pid, { ...result, duration: duration(p) });
      setAssets((old) => ({ ...old, ...(segmentAsset ? { [segmentAsset.id]: segmentAsset } : {}), [a.id]: a }));
      let editableSaved = false;
      if (!session.blocked) {
        try {
          await storeRevisionDraft(session.key, result.revision, p, assets, session.clean);
          editableSaved = true;
        } catch { toast('MP4 saved. The separate editable revision could not be stored on this device.'); }
      }
      if (!active.current) return;
      draft.setRevision(result.revision);
      complete({ ...result, editableSaved });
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
      setExportError(e.message || 'Could not save your revision. The draft is unchanged.');
    } finally {
      releaseScratch();
      if (active.current) recording(null);
    }
  }
  async function startExport(optionsOrHeight) {
    if (capturing || exporter.current) return;
    if (!frameReady) return setExportError('Wait for a verified video frame or retry the preview before exporting.');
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
    if (hasMissingBundledAudio(p, assets)) return setExportError(missingBundledAudioMessage);

    if (mode === 'revision') {
      if (!session.features?.timeline_media) {
        const liveCaps = host.caps?.features?.timeline_media
          ? host.caps
          : await api.getCapabilities(false).catch(() => null);
        if (liveCaps?.features) {
          session.features = liveCaps.features;
          session.allowedResolutions = allowedResolutionsFor(liveCaps.features, session.account);
        }
      }
      const issue = checkRevision(session, p, resId, fps);
      if (issue) return setExportError(issue);
      if (native) return finishRevision(p, resId, fps, native, null, { resId, fps, dims, mode });
      if (Object.values(assets).filter(a => a.assetId).length >= 20)
        return setExportError('This project has reached its media asset limit. Use an existing clip or a fresh project.');
    } else {
      try { await verifyDirectSession(p, resId, fps); }
      catch (e) { return setExportError(e.message || 'Direct download is unavailable.'); }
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
      state.width = dims.width; state.height = dims.height; state.resId = resId;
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
      state.releaseAudio = mix.current.primeCapture();
      const stream = (state.stream = canvas.current.captureStream(fps));
      for (const audio of mix.current.capture.stream.getAudioTracks()) stream.addTrack(audio);

      const bitrate = targetVideoBitrate(resId, fps, quality);
      const chunks = [];
      let rec = null;
      let chosenMime = candidates[0];
      let lastErr = null, started = null;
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
          started = recorderStarted(attempt, signal);
          started.catch(() => {});
          attempt.start(250);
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
        releaseCapture(state);
        if (exporter.current === state) {
          endExport(false);
          setExportError('Recording ended early. Retry the export.');
          return;
        }
        if (!state.ready || !active.current) return;
        seek(state.previous);
        if (!chunks.length) {
          releaseScratch();
          recording(null);
          setExportError('Empty video. Retry in a supported browser.');
          return;
        }
        void finishRevision(p, resId, fps, null, new Blob(chunks, { type: chosenMime }), meta);
      };
      // A canvas stream may not start until a fresh frame is painted.
      // Keep presenting the genuine first timeline frame until the recorder
      // starts, before starting the output clock and audio. No synthetic frames.
      let warmupFrame;
      const captureTrack = stream.getVideoTracks()[0];
      const warmup = () => {
        if (signal.aborted) return;
        draw.current();
        captureTrack?.requestFrame?.();
        warmupFrame = requestAnimationFrame(warmup);
      };
      warmup();
      try { await started; }
      finally { cancelAnimationFrame(warmupFrame); }
      if (signal.aborted) return;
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
    if (save) {
      // Keep the capture dimensions/last frame stable until onstop has flushed.
      recording({ saving: true, width: ex.width, height: ex.height });
    } else {
      releaseScratch();
      recording(null);
      seek(ex.previous);
      toast('Export canceled');
    }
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
    saveFramingTake,
    framingPending,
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
    restoreRevision,
    restoringRevision,
    addDub,
    frameReady, retryPreview, previewAttempt,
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
    applyAnimation,
    addBackdrop,
    applyMask,
    applyGradePreset,
    addTextTemplate,
    addSoundFx,
    captions,
    merge,
    pickMedia,
    reset,
  };
}
