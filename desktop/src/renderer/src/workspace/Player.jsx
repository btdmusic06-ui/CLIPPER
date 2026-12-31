import React, { useEffect, useRef, useState } from 'react';
import { Button, Icon, Range, Select, Modal, useSize, useStudio, readDrag, pointerDrag } from './ui';
import {
  aspect,
  clamp,
  finish,
  time,
  ratios,
  templates,
  filename,
  lane,
  stock,
  subtitles,
  download,
  stickers,
} from './model';
import { canDirectExport } from './revision';
import { recordType } from './media';
import {
  EXPORT_RESOLUTIONS,
  EXPORT_FPS_OPTIONS,
  EXPORT_QUALITIES,
  resolveExportDimensions,
  targetVideoBitrate,
  estimateExportBytes,
  formatBytes,
  getExportWarning,
  describeCodec,
  probeEncoderCapability,
} from './exportConfig';
import { createPortal } from 'react-dom';
import { SocialPublishModal } from '../components/SocialPublishModal';
import * as api from '../lib/api';
import { placement } from './engine';
export function Player() {
  const s = useStudio(),
    {
      canvas,
      icons,
      assets,
      project,
      sel,
      chosen,
      current,
      total,
      timeNow,
      playing,
      togglePlay,
      seek,
      view,
      setView,
      muted,
      mute,
      mobile,
      focus,
      focusPlayer,
      showModal,
      choose,
      updateProject,
      capturing,
      peek,
      pickMedia,
      addMedia,
      putTemplate,
    } = s;
  const [previewDelayed, setPreviewDelayed] = useState(false);
  useEffect(() => {
    setPreviewDelayed(false);
    if (s.frameReady || !total || playing || capturing) return;
    const timer = setTimeout(() => setPreviewDelayed(true), 8000);
    return () => clearTimeout(timer);
  }, [s.frameReady, s.previewAttempt, total, current?.id, playing, capturing]);
  const sprite = useRef(null),
    screen = useRef(null),
    box = useSize(screen),
    touch = useRef(new Map()),
    initial = useRef(null);
  const ratio = aspect(project.ratio),
    h = Math.max(1, Math.min(box.h - 2, (box.w - 2) / ratio)),
    w = h * ratio,
    mult = view === 'Fit' ? 1 : parseFloat(view) / 100;
  const height = capturing?.height || Math.round((ratio >= 1 ? 720 : 720 / ratio) / 2) * 2,
    width = capturing?.width || Math.round((height * ratio) / 2) * 2;
  useEffect(() => {
    for (const [i, n] of stickers.entries()) {
      const img = new Image();
      img.onload = s.refresh;
      const node = sprite.current.children[i];
      if (!node) continue;
      const svg = new XMLSerializer().serializeToString(node);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      icons.current[n] = img;
    }
  }, []);
  const start = (e) => {
    if (e.button !== 0 || capturing) return;
    if (playing) s.pause();
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100 - 50,
      y = ((e.clientY - r.top) / r.height) * 100 - 50;
    const hit =
      [...project.layers].reverse().find((a) => {
        if (a.kind === 'audio' || project.hidden[lane(a)] || timeNow < a.start || timeNow >= finish(a))
          return false;
        const wide =
          a.kind === 'sticker'
            ? 10
            : a.kind === 'overlay' || a.kind === 'backdrop'
              ? (a.kind === 'backdrop' ? 50 : a.scale / 2)
              : Math.min(44, Math.max(14, a.text?.length * (a.style === 'Cinematic' ? 5.8 : 2.4)));
        const high =
          a.kind === 'sticker' ? 12 : a.kind === 'overlay' || a.kind === 'backdrop' ? (a.kind === 'backdrop' ? 50 : a.scale / 2) : a.style === 'Cinematic' ? 15 : 7;
        return Math.abs(x - a.x) < wide && Math.abs(y - a.y) < high;
      }) || current;
    if (!hit || project.locked[lane(hit)]) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touch.current.size === 1) {
      initial.current = { r, x: e.clientX, y: e.clientY, item: hit, old: s.selected };
      if (hit.id !== s.selected) choose(hit.id, undefined, false, false);
    } else if (touch.current.size === 2 && initial.current) {
      const [a, b] = [...touch.current.values()];
      initial.current.d = Math.hypot(a.x - b.x, a.y - b.y);
      initial.current.radians = Math.atan2(a.y - b.y, a.x - b.x);
    }
  };
  const move = (e) => {
    if (!touch.current.has(e.pointerId) || !initial.current) return;
    touch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { r, x, y, item, d, radians } = initial.current;
    if (touch.current.size === 2 && d) {
      const [a, b] = [...touch.current.values()],
        m = Math.hypot(a.x - b.x, a.y - b.y) / d,
        ang = ((Math.atan2(a.y - b.y, a.x - b.x) - radians) * 180) / Math.PI;
      s.transform(
        item,
        {
          scale: clamp(Math.round(item.scale * m), 10, 300),
          rotate: Math.round(((item.rotate + ang + 540) % 360) - 180),
        },
        'pinch',
      );
    } else if (!d) {
      const dx = e.clientX - x,
        dy = e.clientY - y;
      if (Math.hypot(dx, dy) > 3)
        s.transform(item, {
          x: clamp(Math.round(item.x + (dx * 100) / r.width), -100, 100),
          y: clamp(Math.round(item.y + (dy * 100) / r.height), -100, 100),
        });
    }
  };
  const end = (e) => {
    touch.current.delete(e.pointerId);
    if (!touch.current.size) initial.current = null;
  };
  const drop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const d = readDrag(e);
    if (e.dataTransfer.files.length) {
      s.importFiles(e.dataTransfer.files, null, true, timeNow);
      return;
    }
    if (!d) return;
    if (d.kind === 'media')
      addMedia(assets[d.value], timeNow, s.picker || (current ? { replace: current.id } : null));
    else if (d.kind === 'text') s.addTitle(d.value);
    else if (d.kind === 'sticker') s.addSticker(d.value);
    else if (d.kind === 'template') putTemplate(d.value, timeNow);
    else if (['Filters', 'Effects'].includes(d.kind)) s.applyLook(d.value, d.kind);
    else if (d.kind === 'Transitions') s.applyTransition(d.value);
  };
  const showFrame =
    sel &&
    sel.kind !== 'audio' &&
    !playing &&
    !capturing &&
    timeNow >= sel.start &&
    timeNow < finish(sel) &&
    !project.hidden[lane(sel)] &&
    !focus;
  const label = showFrame && ['text', 'caption', 'sticker', 'overlay'].includes(sel.kind);
  const transform = label ? placement(sel, timeNow) : null;
  const switchRatio = () => showModal('ratio');
  return (
    <section className="panel player" aria-label="Player">
      <div hidden ref={sprite}>
        {stickers.map((n, i) => (
          <Icon
            key={n}
            name={n}
            size={180}
            color={['#feda6a', '#86cbff', '#fa7480', '#9f9fff', '#31decf', '#fbb678'][i % 6]}
            strokeWidth={2}
          />
        ))}
      </div>
      {!mobile && (
        <header className="player-head">
          <h2>Player</h2>
          <div className="grow" />
          <Select
            label="Viewer zoom"
            hideLabel
            className="player-zoom"
            value={view}
            options={['Fit', '50%', '75%', '100%', '125%', '150%', '200%']}
            set={setView}
          />
          <Button icon="Scan" label="Reset view" size={16} onClick={() => setView('Fit')} />
        </header>
      )}
      <div
        className="stage"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) choose(null);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={drop}
        ref={screen}
      >
        <div
          className={'screen ' + (showFrame && !label ? 'has-picture' : '')}
          style={{ width: w * mult, height: h * mult }}
        >
          <canvas
            aria-label="Video preview"
            ref={canvas}
            width={width}
            height={height}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onDoubleClick={() => {
              if (sel) choose(sel.id, undefined, true);
            }}
          />
          {transform && (
            <div
              className="layer-frame"
              style={{
                left: 50 + transform.x + '%',
                top: 50 + transform.y + '%',
                width:
                  (sel.kind === 'sticker'
                    ? 20
                    : sel.kind === 'overlay'
                      ? sel.scale
                      : sel.style === 'Cinematic'
                        ? 62
                        : Math.min(93, Math.max(16, sel.text.length * 4))) + '%',
                height:
                  (sel.kind === 'sticker'
                    ? 25
                    : sel.kind === 'overlay'
                      ? sel.scale
                      : sel.style === 'Cinematic'
                        ? 32
                        : 15) + '%',
                transform: 'translate(-50%,-50%) rotate(' + transform.rotate + 'deg)',
              }}
            >
              <button
                type="button"
                aria-label="Resize layer"
                onPointerDown={(e) =>
                  pointerDrag(e, (dx, dy) =>
                    s.transform(
                      sel,
                      { scale: clamp(sel.scale + Math.round((dx / w) * 200 + (dy / h) * 100), 10, 300) },
                      'resize',
                    ),
                  )
                }
              >
                <Icon name="MoveDiagonal2" size={11} />
              </button>
            </div>
          )}
          {!total && (
            <Button icon="Plus" className="empty-frame" onClick={() => s.askFiles()}>
              Import media
            </Button>
          )}
        </div>
        {!s.frameReady && !playing && !capturing && !!total ? (
          <div role="status" className="preview-tag">
            {previewDelayed ? 'Preview unavailable. ' : 'Preparing video frame. '}
            {previewDelayed && <><Button label="Retry video preview" onClick={s.retryPreview}>Retry</Button><Button onClick={() => s.leave(s.host.onBack)}>{s.host.backLabel || 'Back to clips'}</Button></>}
          </div>
        ) : (
          peek && <span className="preview-tag">{peek.change.filter || peek.change.effect}</span>
        )}
      </div>
      <div className="transport">
        {mobile ? (
          <Button
            icon={focus ? 'Minimize2' : 'Maximize2'}
            label="Expand preview"
            onClick={() => focusPlayer(!focus)}
          />
        ) : (
          <div className="timer">
            <b>{time(timeNow)}</b>
            <span>/</span>
            {time(total)}
          </div>
        )}
        <div className="controls">
          {!mobile && (
            <Button icon="StepBack" label="Previous frame" size={15} onClick={() => seek(timeNow - 1 / 30)} />
          )}
          <Button
            label={playing ? 'Pause' : 'Play'}
            icon={playing ? 'Pause' : 'Play'}
            size={19}
            filled
            onClick={togglePlay}
            disabled={!total || (!s.frameReady && !playing)}
          />
          {!mobile && (
            <Button icon="StepForward" label="Next frame" size={15} onClick={() => seek(timeNow + 1 / 30)} />
          )}
        </div>
        <div className="row gap4">
          {!mobile && (
            <Button
              icon={muted ? 'VolumeX' : 'Volume2'}
              label={muted ? 'Unmute preview' : 'Mute preview'}
              size={16}
              onClick={() => mute(!muted)}
            />
          )}
          <Button label="Aspect ratio" className="ratio" onClick={switchRatio}>
            {project.ratio}
          </Button>
          {mobile ? (
            <>
              <Button icon="Undo2" label="Undo" disabled={!s.canUndo} onClick={s.undo} />
              <Button icon="Redo2" label="Redo" disabled={!s.canRedo} onClick={s.redo} />
            </>
          ) : (
            <Button
              icon={focus ? 'Minimize' : 'Maximize'}
              label="Toggle full screen (F)"
              size={15}
              onClick={() => focusPlayer(!focus)}
            />
          )}
        </div>
      </div>
      {focus && (
        <Range
          label="Playback position"
          className="fullscreen-scrub"
          min={0}
          max={Math.max(total, 0.01)}
          value={timeNow}
          step={0.01}
          set={seek}
        />
      )}
    </section>
  );
}
function TemplateModal({ name, close }) {
  const { putTemplate, project } = useStudio();
  const t = templates.find((x) => x.name === name);
  const [idx, move] = useState(0);
  useEffect(() => {
    const id = setInterval(() => move((i) => (i + 1) % t.items.length), 1500);
    return () => clearInterval(id);
  }, [t]);
  return (
    <Modal title={t.name} close={close} className="template-modal">
      <div className="template-preview">
        <img alt={stock[t.items[idx]].name} key={idx} src={stock[t.items[idx]].thumb} />
        <span className={'cover-type ' + t.style}>{t.label}</span>
      </div>
      <div className="template-thumbs">
        {t.items.map((id, i) => (
          <button type="button" className={idx === i ? 'on' : ''} key={i} onClick={() => move(i)}>
            <img alt={stock[id].name} src={stock[id].thumb} />
            <small>{i + 1}</small>
          </button>
        ))}
      </div>
      <div className="pair">
        <span>Look &amp; aspect</span>
        <strong>
          {t.ratio} · {t.filter || 'Original'}
        </strong>
      </div>
      <div className="pair">
        <span>Motion &amp; titles</span>
        <strong>
          {t.transition} · {t.textStyle || 'Classic'}
        </strong>
      </div>
      {t.captionStyle && (
        <div className="pair">
          <span>Captions</span>
          <strong>
            {t.captionStyle} · {t.captionAnim || 'Word Pop'}
          </strong>
        </div>
      )}
      <p className="note">
        Apply updates styling, overlays, filter, effect, and transitions on your existing footage without deleting your media. Undo anytime.
      </p>
      {project.clips.length > 0 && (
        <Button className="primary full" icon="Sparkles" onClick={() => putTemplate(name, undefined, 'style')}>
          Apply style to my clips
        </Button>
      )}
      <Button
        className={(project.clips.length > 0 ? 'subtle ' : 'primary ') + 'full'}
        icon="Plus"
        onClick={() => putTemplate(name, undefined, 'append')}
      >
        Append {t.items.length}-slot sequence
      </Button>
    </Modal>
  );
}
function AssetModal({ id, close }) {
  const { assets, addMedia, project, restoreRevision, restoringRevision } = useStudio();
  const a = assets[id];
  const media = useRef(null);
  useEffect(() => {
    const el = media.current;
    if (!el) return;
    const pause = () => el.pause();
    const visibility = () => {
      if (document.hidden) pause();
    };
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      pause();
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [a.src]);
  const add = (mode) => {
    addMedia(a, undefined, mode);
    close();
  };
  return (
    <Modal title={a.name} close={close} className="asset-modal">
      {a.kind === 'image' ? (
        <img src={a.src} alt={a.name} />
      ) : a.kind === 'video' ? (
        <video ref={media} src={a.src} controls playsInline />
      ) : (
        <audio ref={media} src={a.src} controls />
      )}
      {a.revision && (a.sourceFraming || a.revisionSpec?.reframe?.require_detected || a.revisionSpec?.reframe?.mode === 'gaming_split') && (
        <a className="button subtle full" href={a.src} download={filename(a.name) + '.mp4'}>Download this portrait MP4</a>
      )}
      {a.revision && (
        <>
          <p className="note">
            Restore the editable layers saved on this device or a compatible server edit. If layers are unavailable, you may choose to edit the saved video without altering the original revision.
          </p>
          <Button
            icon="History"
            className="subtle full"
            disabled={restoringRevision}
            onClick={() => restoreRevision(a)}
          >
            Restore saved edit
          </Button>
        </>
      )}
      <div className="row gap8 modal-actions">
        {a.kind !== 'audio' && project.clips.length > 0 && (
          <Button className="subtle grow" icon="Layers" onClick={() => add({ overlay: true })}>
            Add overlay
          </Button>
        )}
        <Button className="primary grow" icon="Plus" onClick={() => add()}>
          Add to timeline
        </Button>
      </div>
    </Modal>
  );
}
function RevisionActions({ close }) {
  const { completed, saveState, host } = useStudio();
  return (
    <>
      <p>
        Saved to project revisions.{' '}
        {completed.editableSaved
          ? 'This revision’s editable layers are saved on this device.'
          : 'The MP4 is saved. Check local draft storage before leaving.'}
      </p>
      <a className="button primary full" href={completed.download} download>
        Download MP4
      </a>
      {!host?.localBrowser && <div className="row gap8">
        <Button className="subtle grow" icon="Send" onClick={() => close('immediate')}>
          Publish
        </Button>
        <Button className="subtle grow" icon="CalendarDays" onClick={() => close('scheduled')}>
          Schedule
        </Button>
      </div>}
      <Button onClick={() => close(null)} className="full">
        Done
      </Button>
    </>
  );
}
function LocalExportActions({ localExport, close }) {
  return (
    <>
      <div className="export-meta-grid">
        <div>
          <span>Resolution</span>
          <strong>
            {localExport.dims.width}×{localExport.dims.height}
          </strong>
        </div>
        <div>
          <span>Frame rate</span>
          <strong>{localExport.fps} fps</strong>
        </div>
        <div>
          <span>File size</span>
          <strong>{formatBytes(localExport.size)}</strong>
        </div>
        <div>
          <span>Format</span>
          <strong>{localExport.codecLabel}</strong>
        </div>
      </div>
      <p className="note">{localExport.notice}</p>
      <a className="button primary full" href={localExport.url} download={localExport.filename}>
        Download {localExport.resId.toUpperCase()} Video
      </a>
      <Button onClick={close} className="full subtle">
        Done
      </Button>
    </>
  );
}
function Export({ close, srt }) {
  const [publishing, publish] = useState(null);
  const {
    host,
    leave,
    toast: notify,
    project,
    total,
    canvas,
    capturing,
    startExport,
    endExport,
    progress,
    frameReady,
    timeNow,
    session,
    completed,
    localExport,
    clearLocalExport,
    exportError,
    native,
  } = useStudio();
  const [preview, setPreview] = useState(null),
    [frameError, setFrameError] = useState('');
  useEffect(() => {
    if (!frameReady || capturing || completed || localExport) return;
    try {
      setPreview(canvas.current.toDataURL('image/jpeg', 0.78));
    } catch {
      setFrameError('This browser could not read the current frame.');
    }
  }, [frameReady, capturing, completed, localExport, timeNow]);

  const allowedRes = session.allowedResolutions || ['720p'];
  const allowedFps = EXPORT_FPS_OPTIONS.filter(f=>!Array.isArray(session.features.fps_options) || session.features.fps_options.includes(f));
  const defaultRes = allowedRes.includes('1080p') ? '1080p' : '720p';
  const [resId, setResId] = useState(defaultRes),
    [fps, setFps] = useState(String(allowedFps.includes(30) ? 30 : allowedFps[0] || 30)),
    [quality, setQuality] = useState('high'),
    [mode, setMode] = useState('revision'),
    [type, set] = useState(srt ? 'Captions' : 'Video'),
    [probe, setProbe] = useState(null);

  const directAllowed = canDirectExport(session, resId);
  const selectedMode = directAllowed && mode === 'local' ? 'local' : 'revision';
  const dims = resolveExportDimensions(project.ratio, resId) || { width: 1280, height: 720, id: '720p' };
  const numericFps = Number(fps) || 30;
  const estBytes = estimateExportBytes(total, resId, numericFps, quality);
  const bitrateMbps = (targetVideoBitrate(resId, numericFps, quality) / 1_000_000).toFixed(1);
  const warnings = getExportWarning(resId, numericFps, total, estBytes);
  const container = recordType(resId),
    video = type === 'Video',
    sub = type === 'Captions';
  const text = subtitles(project);

  useEffect(() => {
    let alive = true;
    if (!video) return;
    probeEncoderCapability(project.ratio, resId, numericFps, quality).then((info) => {
      if (alive) setProbe(info);
    });
    return () => {
      alive = false;
    };
  }, [video, project.ratio, resId, numericFps, quality]);

  const handleClose = () => {
    clearLocalExport();
    close();
  };

  const save = () => {
    if (video) {
      startExport({ resolution: resId, fps: numericFps, quality, mode: selectedMode });
      return;
    }
    const name = filename(project.name);
    if (sub) download(new Blob([text], { type: 'text/plain;charset=utf-8' }), name + '.srt');
    else {
      try {
        canvas.current.toBlob((blob) => {
          if (!blob) {
            setFrameError('The frame could not be saved.');
            return;
          }
          download(blob, name + '-frame.png');
          handleClose();
        }, 'image/png');
      } catch {
        setFrameError('The frame could not be saved.');
      }
      return;
    }
    handleClose();
  };

  const resOptions = EXPORT_RESOLUTIONS.filter((r) => allowedRes.includes(r.id)).map((r) => {
    const d = resolveExportDimensions(project.ratio, r.id);
    return [r.id, r.label + (d ? ' · ' + d.width + '×' + d.height : '')];
  });

  if (publishing && completed?.revision && !host?.localBrowser)
    return createPortal(
      <div className="studio-ui" style={{ position: 'fixed', inset: 0, zIndex: 90 }}>
        <SocialPublishModal
          open
          initialMode={publishing}
          projectId={session.pid}
          clipIndex={session.index}
          editRevision={completed.revision}
          onClose={() => publish(null)}
          onDone={host.onRefreshPlans}
          onOpenSocials={host.onOpenSocials ? () => leave(host.onOpenSocials) : undefined}
          onNotify={notify}
        />
      </div>,
      document.body,
    );
  return (
    <Modal
      title={
        localExport
          ? 'Export ready'
          : completed
            ? 'Revision saved'
            : capturing?.saving
              ? 'Finalizing video'
              : capturing
                ? 'Exporting ' + (capturing.resId?.toUpperCase() || 'video')
                : 'Export'
      }
      block={!!capturing}
      close={handleClose}
      className="export-modal"
    >
      {localExport ? (
        <LocalExportActions localExport={localExport} close={handleClose} />
      ) : completed ? (
        <RevisionActions close={(m) => (m ? publish(m) : handleClose())} />
      ) : capturing?.saving ? (
        <div role="status" className="export-progress">
          <progress />
          <p>Finishing your export…</p>
        </div>
      ) : !!capturing ? (
        <div className="export-progress">
          <strong>{Math.floor(progress * 100)}%</strong>
          <progress value={progress} max="1" />
          <p>
            Rendering at {capturing.width}×{capturing.height} ({capturing.fps || 30} fps). Keep this tab visible
            while the timeline plays.
          </p>
          <Button className="subtle full" onClick={() => endExport(false)}>
            Cancel export
          </Button>
        </div>
      ) : (
        <>
          <div className="export-preview">
            {frameReady && preview ? (
              <img src={preview} alt="Current frame" />
            ) : (
              <span>{frameError || 'Loading frame…'}</span>
            )}
          </div>
          <div className="pair">
            <strong>{project.name}</strong>
            <span>
              {time(total)} · {project.ratio}
            </span>
          </div>
          <Select label="Export as" value={type} set={set} options={['Video', 'Current frame', 'Captions']} />
          {video ? (
            <>
              <Select label="Resolution" value={resId} set={setResId} options={resOptions} />
              <Select
                label="Frame rate"
                value={fps}
                set={setFps}
                options={allowedFps.map((f) => [String(f), f + ' fps'])}
              />
              {!native ? <Select
                label="Quality"
                value={quality}
                set={setQuality}
                options={EXPORT_QUALITIES.map((q) => [q.id, q.label + ' · ' + q.description])}
              /> : <div className="pair"><span>Quality</span><strong>Engine managed</strong></div>}
              {!native && directAllowed && (
                <Select
                  label="Destination"
                  value={selectedMode}
                  set={setMode}
                  options={[
                    ['revision', 'Save revision & download'],
                    ['local', 'Direct download only (no cloud upload limit)'],
                  ]}
                />
              )}
              <div className="export-meta-grid">
                <div>
                  <span>Output size</span>
                  <strong>
                    {dims.width}×{dims.height}
                  </strong>
                </div>
                <div>
                  <span>Est. file</span>
                  <strong>{native ? 'Engine managed' : '~' + formatBytes(estBytes)}</strong>
                </div>
                <div>
                  <span>Bitrate</span>
                  <strong>{native ? 'Engine managed' : bitrateMbps + ' Mbps'}</strong>
                </div>
                <div>
                  <span>Encoder</span>
                  <strong>{native && selectedMode === 'revision' ? 'MP4 · Engine' : probe?.codecLabel || describeCodec(container)}</strong>
                </div>
              </div>
              <p className="note">
                {native
                  ? 'CLIPEX will render these cuts from project media and save a new revision.'
                  : 'Keep this tab visible during playback. CLIPEX uploads the finished mix as one project asset and saves a new MP4 revision, unless permitted direct download is explicitly selected.'}
              </p>
              {(native ? warnings.filter((w) => /120s/.test(w)) : warnings).map((w, idx) => (
                <p key={idx} className="export-warning">
                  {w}
                </p>
              ))}
              {!native && probe?.isFallbackWebm && (
                <p className="note">
                  Your browser will encode {resId.toUpperCase()} using WebM (VP9/VP8) for reliable high-resolution
                  capture.
                </p>
              )}
              {!native && !container && (
                <p role="alert">
                  This browser does not support timeline recording for {resId.toUpperCase()}. Use a browser with timeline recording support.
                </p>
              )}
            </>
          ) : sub ? (
            <p className="note">
              {text
                ? 'Download the editable captions as a SubRip (.srt) file.'
                : 'Add captions to the timeline to export subtitles.'}
            </p>
          ) : (
            <p className="note">Download the current frame at {time(timeNow)} as a PNG.</p>
          )}
          {exportError && (
            <p role="alert" style={{ color: '#ffad99' }}>
              {exportError}
            </p>
          )}
          {!sub && !video && frameError && <p role="alert">{frameError}</p>}
          <Button
            className="primary full"
            icon="Download"
            onClick={save}
            disabled={
              !total || (sub && !text) || (video && !native && !container) || (!video && !sub && !frameReady)
            }
          >
            {video
              ? selectedMode === 'local' && !native
                ? 'Export ' + resId.toUpperCase() + ' video'
                : 'Save revision & export ' + resId.toUpperCase()
              : sub
                ? 'Export captions'
                : 'Export frame'}
          </Button>
        </>
      )}
    </Modal>
  );
}
function Dubbing({ close }) {
  const { session, addDub } = useStudio();
  const supported = session.dubLanguages;
  const codes = Object.keys(supported || {}).sort();
  const label = (code) => { try { return new Intl.DisplayNames(['en'],{type:'language'}).of(code) || code; } catch { return code; } };
  const [lang, setLang] = useState(codes.includes('es') ? 'es' : (codes[0] || 'en'));
  const [mode, setMode] = useState('script'), [script, setScript] = useState('');
  const [mix, setMix] = useState('-18'), [burn, setBurn] = useState(false);
  const [items, setItems] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const valid = useRef(true);
  const transcript = (session.source?.words || []).map(w => w.text?.trim()).filter(Boolean).join(' ');
  const ready = !!session.dubbingReady && (!supported || !!supported[lang]);
  const canGenerate = ready && !busy && (mode === 'script' ? !!script.trim() : !!transcript);
  useEffect(() => {
    valid.current = true;
    api.listClipDubs(session.pid,session.index).then((d) => { if(valid.current) setItems(d); })
      .catch(() => {});
    return () => { valid.current = false; };
  }, [session.pid, session.index]);
  const generate = async () => {
    if (!canGenerate) return;
    setBusy(true); setError('');
    try {
      const d = await api.dubClip(session.pid, session.index, {
        target_language: lang, translated_text: mode === 'script' ? script.trim() : null,
        duck_original_db: Number(mix), burn_captions: burn,
      });
      if (valid.current) {
        setItems(prev=>[d,...prev.filter(item=>item.id!==d.id)]); setPreview(d.id);
      }
    } catch(e) { if(valid.current) setError(e.message || 'Dubbing could not finish.'); }
    finally { if(valid.current) setBusy(false); }
  };
  return <Modal title="AI video dubbing" close={close} block={busy}>
    <p className="note">Make a voiced copy of the original source clip. Preview it before adding it; your timeline is unchanged.</p>
    <Select label="Voice language" options={(codes.length ? codes : ['en','es','fr','de','pt','it']).map(k=>[k,label(k)])} value={lang} set={setLang} disabled={busy || !ready}/>
    {!!supported?.[lang] && <p className="note">Installed voice: {supported[lang].voice.replace(/^windows:/,'')}. Only installed voice languages are shown.</p>}
    <Select label="Script source" options={[[ 'script','My script' ],['auto','Translate the clip transcript with local Ollama']]} value={mode} set={setMode} disabled={busy}/>
    {mode === 'script' ? <>
      <label className="choice"><span>Script in the voice language</span><textarea rows={3} value={script} maxLength={5000} disabled={busy} onChange={(e)=>setScript(e.target.value)} placeholder="Type the words you want spoken."/></label>
      {transcript.length>0 && transcript.length<=5000 && <Button className="subtle" disabled={busy} onClick={()=>setScript(transcript)}>Use original words (no translation)</Button>}
    </> : <p className="note">{transcript ? 'Needs an installed local Ollama text model. The transcript stays on this computer.' : 'No transcript is available. Choose My script instead.'}</p>}
    <Select label="Original audio" options={[[ '-80','Mute original audio' ],['-24','Quiet (-24 dB)'],['-18','Balanced (-18 dB)'],['-9','Louder (-9 dB)']]} value={mix} set={setMix} disabled={busy}/>
    <label className="choice"><span><input type="checkbox" checked={burn} disabled={busy} onChange={(e)=>setBurn(e.target.checked)}/> Burn script captions (estimated timing)</span></label>
    {burn && <p className="note">This adds text to the picture. Leave it off if the source already has subtitles.</p>}
    {!ready && <p className="note">No suitable offline voice is ready. Install a matching system voice or eSpeak, then restart the engine. Saved dubs can still be reused.</p>}
    {error && <p role="alert">{error}</p>}
    <Button className="primary full" disabled={!canGenerate} onClick={generate}>{busy ? 'Generating dub…' : 'Generate dubbed MP4'}</Button>
    {preview && <video aria-label="Dub preview" controls playsInline preload="metadata" style={{width:'100%',maxHeight:200}} src={api.dubDownloadUrl(session.pid,preview)} />}
    {items.map((d)=><div className="row gap8" key={d.id}><strong>{String(d.target_language).toUpperCase()}</strong>
      <Button className="subtle" onClick={()=>setPreview(d.id)}>Preview</Button>
      <a className="button subtle" href={api.dubDownloadUrl(session.pid,d.id)} download>Download MP4</a>
      <Button className="subtle" onClick={()=>addDub(d)}>Add dubbed clip</Button></div>)}
  </Modal>;
}
function Voice({ close }) {
  const { importFiles, timeNow } = useStudio();
  const [active, record] = useState(false),
    [elapsed, at] = useState(0),
    [err, problem] = useState(''),
    [pending, request] = useState(false);
  const recorder = useRef(),
    stream = useRef(),
    stop = useRef(),
    gone = useRef(false);
  const finish = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };
  useEffect(() => {
    gone.current = false;
    const visibility = () => {
      if (document.hidden) finish();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', finish);
    return () => {
      gone.current = true;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', finish);
      clearInterval(stop.current);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const start = async () => {
    request(true);
    problem('');
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (gone.current || document.hidden) {
        mic.getTracks().forEach((t) => t.stop());
        request(false);
        return;
      }
      stream.current = mic;
      const rec = new MediaRecorder(mic),
        chunks = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = async () => {
        clearInterval(stop.current);
        mic.getTracks().forEach((t) => t.stop());
        if (gone.current) return;
        record(false);
        if (chunks.length) {
          const file = new File(
            chunks,
            ['Voiceover-', Math.round(timeNow), rec.mimeType.includes('mp4') ? '.m4a' : '.webm'].join(''),
            { type: rec.mimeType },
          );
          await importFiles([file], { audio: true, bus: 'voice' }, true, timeNow);
        }
        close();
      };
      rec.start(500);
      record(true);
      recorder.current = rec;
      const begin = Date.now();
      stop.current = setInterval(() => at((Date.now() - begin) / 1000), 150);
    } catch {
      stream.current?.getTracks().forEach((t) => t.stop());
      problem('Microphone unavailable. Check your browser settings or import a voice recording.');
    }
    request(false);
  };
  return (
    <Modal title="Voiceover" close={close} block={active}>
      <div className="recording">
        <Icon name="Mic" size={29} />
        <strong>{time(elapsed)}</strong>
      </div>
      <p className="note">
        Record from your microphone at {time(timeNow)}. Audio stays on this device until you export. Switching tabs
        stops the recording.
      </p>
      {err && <p role="alert">{err}</p>}
      <Button
        className="primary full"
        disabled={pending}
        icon={active ? 'Square' : 'Mic'}
        onClick={active ? finish : start}
      >
        {active ? 'Stop and add to timeline' : pending ? 'Waiting for microphone…' : 'Start recording'}
      </Button>
    </Modal>
  );
}
export function Dialogs() {
  const { modal, dialog, project, session, updateProject, chooseTab, host } = useStudio();
  const close = () => dialog(null);
  if (!modal) return null;
  if (modal.type === 'template') return <TemplateModal name={modal.name} close={close} />;
  if (modal.type === 'asset') return <AssetModal id={modal.id} close={close} />;
  if (modal === 'export' || modal === 'srt') return <Export close={close} srt={modal === 'srt'} />;
  if (modal === 'voice' && !host?.localBrowser) return <Voice close={close} />;
  if (modal === 'dub' && !host?.localBrowser) return <Dubbing key={session.pid + ':' + session.index} close={close} />;
  if (modal === 'ratio')
    return (
      <Modal title="Aspect ratio" close={close}>
        <div className="ratios">
          {ratios.map((r) => (
            <Button
              key={r}
              icon={aspect(r) > 1 ? 'RectangleHorizontal' : aspect(r) === 1 ? 'Square' : 'RectangleVertical'}
              active={project.ratio === r}
              size={26}
              onClick={() => {
                updateProject((p) => ({ ...p, ratio: r }));
                close();
              }}
            >
              {r}
            </Button>
          ))}
        </div>
      </Modal>
    );
  if (modal === 'translation')
    return (
      <Modal title="Translate captions" close={close}>
        <p>Choose a second language for the project transcript. The original audio stays unchanged.</p>
        <Button
          className="subtle full"
          icon="Captions"
          onClick={() => {
            close();
            updateProject((p) => ({ ...p, captions: { ...p.captions, bilingual: true } }));
            chooseTab('Captions');
          }}
        >
          Bilingual captions
        </Button>
      </Modal>
    );
  const shortcuts = [
    ['Play or pause', 'Space'],
    ['Previous or next frame', '←   →'],
    ['Move one second', 'Shift  +  ←   →'],
    ['Split selected clip', 'S'],
    ['Duplicate selection', 'Ctrl  +  D'],
    ['Remove selection', 'Delete'],
    ['Undo and redo', 'Ctrl  +  Z  /  Y'],
    ['Add or remove marker', 'M'],
    ['Fit player to window', 'F'],
    ['Timeline zoom', '−   +'],
    ['Export', 'Ctrl  +  E'],
    ['Deselect or close', 'Esc'],
  ];
  return (
    <Modal title="Keyboard shortcuts" close={close} className="shortcuts">
      {shortcuts.map(([n, k]) => (
        <div key={n} className="pair">
          <span>{n}</span>
          <kbd>{k}</kbd>
        </div>
      ))}
    </Modal>
  );
}
