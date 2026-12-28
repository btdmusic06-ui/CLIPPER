import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Icon, Range, Wave, dragData, readDrag, pointerDrag, useSize, useStudio } from './ui';
import {
  length,
  finish,
  clamp,
  time,
  fmt,
  trim,
  lane,
  update,
  frameAt,
  sequence,
  find,
  local,
  phase,
  STICKER_BY_ID,
} from './model';
const names = {
  text: ['Type', 'Titles'],
  overlay: ['Layers', 'Overlay'],
  backdrop: ['Layers', 'Overlay'],
  caption: ['Captions', 'Captions'],
  sticker: ['Sticker', 'Stickers'],
  video: ['Film', 'Video'],
  sound: ['AudioLines', 'Sound FX'],
  music: ['Music2', 'Music'],
  voice: ['Mic', 'Voiceover'],
};
function Toolbar() {
  const s = useStudio(),
    {
      canUndo,
      canRedo,
      undo,
      redo,
      project,
      sel,
      current,
      mobile,
      total,
      selected,
      performSplit,
      duplicate,
      discard,
      zoom,
      setZoom,
      snap,
      setSnap,
      cutFrom,
      patch,
      marker,
      showModal,
      chooseTab,
    } = s;
  const off = !sel || !!project.locked[lane(sel)],
    c = sel || current;
  const zoomer = (
    <>
      <Button label="Fit timeline" icon="Scan" onClick={() => setZoom(1)} />
      <Button
        label="Zoom out"
        icon="ZoomOut"
        disabled={zoom <= 1}
        onClick={() => setZoom(Math.max(1, zoom - 0.5))}
      />
      {!mobile && <Range label="Timeline zoom" min={1} max={8} value={zoom} step={0.1} set={setZoom} />}
      <Button
        label="Zoom in"
        icon="ZoomIn"
        disabled={zoom >= 8}
        onClick={() => setZoom(Math.min(8, zoom + 0.5))}
      />
    </>
  );
  return (
    <div className="timeline-tools">
      {!mobile ? (
        <>
          <Button icon="MousePointer2" label="Selection tool" active onClick={() => s.choose(null)} />
          <i className="sep" />
          <Button icon="Undo2" label="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
          <Button icon="Redo2" label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo} />
          <i className="sep" />
          <Button icon="Scissors" label="Split at playhead (S)" onClick={() => performSplit()} disabled={!total}>
            Split
          </Button>
          <Button
            icon="PanelLeftClose"
            label="Trim start to playhead"
            disabled={!c}
            onClick={() => cutFrom('left')}
          />
          <Button
            icon="PanelRightClose"
            label="Trim end to playhead"
            disabled={!c}
            onClick={() => cutFrom('right')}
          />
          <Button icon="CopyPlus" label="Duplicate (Ctrl+D)" disabled={off} onClick={duplicate} />
          <Button icon="Trash2" label="Delete selection" disabled={off} onClick={() => discard()} />
          <i className="sep" />
          <Button
            icon="FlipHorizontal2"
            label="Mirror"
            disabled={off || !['video', 'overlay'].includes(sel?.kind)}
            onClick={() => patch(selected, { flip: !sel.flip })}
          />
          <Button
            icon="DiamondPlus"
            label="Add or remove keyframe"
            disabled={off || sel?.kind !== 'video'}
            onClick={() => s.keyframe()}
          />
          <Button icon="BookmarkPlus" label="Toggle marker (M)" onClick={marker} />
        </>
      ) : (
        <span className="time-mobile">
          {time(s.timeNow, false)} <em>/ {time(total, false)}</em>
        </span>
      )}
      <div className="grow" />
      <Button label="Record voiceover" icon="Mic" onClick={() => showModal('voice')} />
      {!mobile && (
        <>
          <i className="sep" />
          <Button
            label={project.hidden.caption ? 'Show captions' : 'Toggle captions'}
            icon="Captions"
            active={project.layers.some((a) => a.kind === 'caption') && !project.hidden.caption}
            onClick={() =>
              project.layers.some((a) => a.kind === 'caption')
                ? s.updateProject((p) => ({ ...p, hidden: { ...p.hidden, caption: !p.hidden.caption } }))
                : chooseTab('Captions')
            }
          />
        </>
      )}
      <Button
        icon="Magnet"
        label="Snap to cuts"
        aria-pressed={snap}
        active={snap}
        onClick={() => setSnap(!snap)}
      />
      <i className="sep" />
      {zoomer}
    </div>
  );
}
function TrackLabel({ track }) {
  const { project, updateProject, mobile, chooseTab, toast } = useStudio();
  const [icon, name] = names[track],
    sound = ['music', 'sound', 'voice'].includes(track);
  const toggle = (key) => updateProject((p) => ({ ...p, [key]: { ...p[key], [track]: !p[key][track] } }));
  return (
    <div className={'track-label track-' + track}>
      {!mobile && (
        <>
          <Icon name={icon} size={15} />
          <span>{name}</span>
          <div className="grow" />
          <Button
            icon={project.locked[track] ? 'Lock' : 'LockOpen'}
            size={13}
            active={project.locked[track]}
            label={(project.locked[track] ? 'Unlock ' : 'Lock ') + name}
            onClick={() => toggle('locked')}
          />
        </>
      )}
      <Button
        icon={sound ? (project.hidden[track] ? 'VolumeX' : 'Volume2') : project.hidden[track] ? 'EyeOff' : 'Eye'}
        size={mobile ? 16 : 14}
        active={project.hidden[track]}
        label={(project.hidden[track] ? (sound ? 'Unmute ' : 'Show ') : sound ? 'Mute ' : 'Hide ') + name}
        onClick={() => toggle('hidden')}
      />
    </div>
  );
}
const Filmstrip = React.memo(function Filmstrip({ asset, width, c }) {
  const count = clamp(Math.round(width / 70), 1, 60);
  return (
    <div className="strip-images">
      {!!asset.thumb &&
        Array.from({ length: count }, (_, i) => (
          <img
            key={i}
            src={
              asset.frames?.[
                Math.min(
                  asset.frames.length - 1,
                  Math.floor(((c.in + (c.span * i) / count) / asset.duration) * asset.frames.length),
                )
              ] || asset.thumb
            }
            alt=""
            draggable={false}
            style={{
              objectPosition: asset.kind === 'video' ? 'center' : 20 + (60 * i) / (count - 1 || 1) + '% center',
            }}
          />
        ))}
    </div>
  );
});
function ClipBlock({ c, pps, lead, dragLine, snapTime }) {
  const s = useStudio(),
    { assets, selected, choose, seq, project, updateProject, mobile, timeNow, seek, pause, toast } = s;
  const active = selected === c.id,
    track = lane(c),
    a = assets[c.asset],
    video = c.kind === 'video',
    audio = c.kind === 'audio';
  const start = c.start * pps + lead,
    w = Math.max(7, length(c) * pps),
    readOnly = project.locked[track];
  const [moved, moving] = useState(0);
  const edge = (e, side) => {
    if (readOnly) return;
    pause();
    const max = a?.kind === 'image' || !a ? Infinity : a.duration;
    pointerDrag(
      e,
      (dx) => {
        const prev = side === 'left' ? c.start : finish(c);
        const delta = snapTime(prev + dx / pps, c.id) - prev;
        updateProject(trim(project, c, side, delta, max), 'trim-' + c.id + side);
      },
      () => dragLine(null),
    );
  };
  function bodyDown(e) {
    if (e.button !== 0 || e.target.closest('.edge')) return;
    const base = e.currentTarget.getBoundingClientRect(),
      at = c.start + clamp((e.clientX - base.left) / base.width, 0, 0.998) * length(c);
    if (readOnly) {
      toast('Unlock ' + names[track][1] + ' to edit');
      return;
    }
    if (e.pointerType === 'touch' && mobile && !active) return;
    let dest = -1,
      moved = false,
      down = e.timeStamp;
    pointerDrag(
      e,
      (dx, dy, evt) => {
        if (!moved && Math.abs(dx) < 5) return;
        if (mobile && evt.pointerType === 'touch' && evt.timeStamp - down < 110 && !moved) return;
        moved = true;
        pause();
        if (video) {
          const position = clamp(c.start + length(c) / 2 + dx / pps, 0, s.total);
          dest = seq.filter((it) => it.id !== c.id && it.start + length(it) / 2 < position).length;
          const insert = dest > c.index ? finish(seq[dest]) : seq[dest].start;
          moving(dx);
          dragLine(insert);
        } else {
          const t = clamp(snapTime(c.start + dx / pps, c.id), 0, Math.max(0, s.total - 0.15));
          updateProject(update(project, c.id, { start: t }), 'move-' + c.id);
        }
      },
      () => {
        dragLine(null);
        moving(0);
        if (moved) {
          if (video && dest >= 0 && dest !== c.index) {
            const clips = [...project.clips],
              item = clips.splice(c.index, 1)[0];
            clips.splice(dest, 0, item);
            updateProject({ ...project, clips });
          }
          choose(c.id, undefined, false, true);
        }
      },
    );
  }
  function pick(e) {
    if (readOnly) return;
    if (e.target.closest('.edge')) return;
    const b = e.currentTarget.getBoundingClientRect();
    const at = c.start + clamp((e.clientX - b.left) / b.width, 0, 0.99) * length(c);
    if (!mobile && e.detail === 1 && e.clientX > 0) seek(at);
    choose(
      c.id,
      c.group && video ? 'Template' : undefined,
      mobile && (!video || e.detail > 1),
      mobile || !e.detail,
    );
  }
  let label =
    video || audio || c.kind === 'overlay'
      ? a?.name
      : c.kind === 'backdrop'
        ? c.name || 'Overlay'
      : c.kind === 'sticker'
        ? STICKER_BY_ID[c.icon]?.name || c.icon
        : c.text;
  return (
    <div
      className={
        'block-wrap ' +
        (active ? 'active ' : '') +
        (moved ? 'moving ' : '') +
        (c.group ? 'grouped ' : '') +
        (w < 55 ? 'tiny' : '')
      }
      style={{ left: start + 1, width: w - 2, transform: moved ? 'translateX(' + moved + 'px)' : undefined }}
    >
      <div
        role="button"
        aria-label={(video ? 'Clip ' : audio ? 'Audio ' : 'Layer ') + label}
        aria-pressed={active}
        tabIndex={0}
        title={label + ' · ' + fmt(length(c), 2) + 's'}
        className="block-body"
        onPointerDown={bodyDown}
        onClick={pick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            choose(c.id, c.group && video ? 'Template' : undefined, mobile);
          }
        }}
        onDoubleClick={() => choose(c.id, c.group && video ? 'Template' : undefined, true)}
      >
        <div className="block-name">
          {c.group && video ? (
            <b className="slot-index">{c.slot}</b>
          ) : (
            <Icon size={12} name={video ? (a.kind === 'image' ? 'Image' : 'Video') : names[track][0]} />
          )}
          <span>{label}</span>
          {video && c.curve !== 'None' && <Icon name="ChartSpline" size={13} />}
          {c.speed !== 1 && <small>{Number(c.speed.toFixed(2))}×</small>}
          {video && c.effect !== 'None' && <Icon name="Sparkles" size={12} />}
        </div>
        {(video || c.kind === 'overlay') && a && <Filmstrip width={w} asset={a} c={c} />}
        {audio && a && (
          <Wave
            asset={a}
            c={c}
            color={track === 'sound' ? '#65d8be' : track === 'voice' ? '#e7b67c' : '#70aeef'}
          />
        )}
        {video &&
          c.frames?.map((k, i) => (
            <Icon name="Diamond" className="clip-key" size={10} filled key={i} style={{ left: k.t * 100 + '%' }} />
          ))}
      </div>
      {active &&
        !readOnly &&
        ['left', 'right'].map((side) => (
          <button
            type="button"
            key={side}
            aria-label={'Trim ' + (side === 'left' ? 'start' : 'end') + ' of ' + label}
            className={'edge ' + side}
            onPointerDown={(e) => edge(e, side)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                e.stopPropagation();
                const d = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.5 : 1 / 30);
                updateProject(
                  trim(project, c, side, d, a?.kind === 'image' || !a ? Infinity : a.duration),
                  'keyboardTrim',
                );
              }
            }}
          >
            <Icon name="GripVertical" size={11} />
          </button>
        ))}
    </div>
  );
}
function Ticks({ duration, pps, lead, seekAt, markers, seek }) {
  const step =
    [0.25, 0.5, 1, 2, 3, 4, 5, 10, 15, 20, 30, 60, 120, 300, 600, 1200, 2400, 3600].find((x) => x * pps >= 65) ||
    7200;
  const n = Math.min(500, Math.ceil(duration / step));
  return (
    <div className="ruler" onPointerDown={seekAt} role="group" aria-label="Timeline ruler">
      {Array.from({ length: n + 1 }, (_, i) => (
        <div key={i} className="major-tick" style={{ left: lead + i * step * pps }}>
          <span>{step < 1 ? time(i * step) : time(i * step, false)}</span>
          {i < n &&
            [1, 2, 3, 4, 5, 6, 7].map((j) => (
              <i key={j} className={j === 4 ? 'middle' : ''} style={{ left: (step * pps * j) / 8 }} />
            ))}
        </div>
      ))}
      {markers.map((m, i) => (
        <button
          key={i}
          className="marker"
          onClick={() => seek(m)}
          aria-label={'Marker ' + (i + 1)}
          style={{ left: lead + m * pps }}
        >
          <Icon name="Bookmark" filled size={12} />
        </button>
      ))}
    </div>
  );
}
export function Timeline() {
  const s = useStudio(),
    {
      project,
      seq,
      timeNow,
      total,
      zoom,
      selected,
      seek,
      assets,
      mobile,
      choose,
      snap,
      playing,
      panel,
      showModal,
      addMedia,
      applyTransition,
      applyLook,
      putTemplate,
      addTitle,
      addSticker,
      chooseTab,
    } = s;
  const viewport = useRef(),
    track = useRef(),
    size = useSize(viewport),
    [insert, line] = useState(null),
    [highlight, over] = useState(false);
  const [offset, setOffset] = useState(0),
    lastZoom = useRef(0);
  const lead = mobile ? Math.round(size.w / 2) : 18;
  const fit = Math.max(1, size.w - 52) / Math.max(total, 1),
    pps = zoom * (mobile ? Math.max(fit, 40) : fit);
  const width = Math.max(size.w, Math.round(lead + total * pps + (mobile ? lead : 34)));
  const head = timeNow * pps + lead;
  const lanes = Object.keys(names).filter((k) => k === 'video' || project.layers.some((c) => lane(c) === k));
  const audioEmpty = !project.layers.some((c) => c.kind === 'audio');
  if (audioEmpty) lanes.push('music');
  const snapTime = (t, id) => {
    if (!snap) return t;
    const points = [
      0,
      timeNow,
      ...project.markers,
      ...seq.filter((c) => c.id !== id).flatMap((c) => [c.start, finish(c)]),
    ];
    return (
      points.filter((x) => Math.abs(x - t) * pps < 6).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0] ?? t
    );
  };
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    if (mobile || lastZoom.current !== zoom || head < el.scrollLeft || head > el.scrollLeft + el.clientWidth - 2) {
      el.scrollLeft = Math.max(0, head - el.clientWidth / 2);
    }
    lastZoom.current = zoom;
  }, [timeNow, zoom, size.w, mobile]);
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const target = el.querySelector('.block-wrap.active');
    if (!target) return;
    const view = viewport.current.getBoundingClientRect(),
      box = target.getBoundingClientRect();
    if (box.bottom > view.bottom - 7) viewport.current.scrollTop += box.bottom - view.bottom + 14;
    if (box.top < view.top + 26) viewport.current.scrollTop -= view.top + 26 - box.top;
  }, [selected, lanes.length, mobile]);
  const pointerTime = (e) =>
    clamp((e.clientX - track.current.getBoundingClientRect().left - lead) / pps, 0, total);
  const nearby = (t) =>
    seq.slice(0, -1).reduce((a, c) => (Math.abs(finish(c) - t) < Math.abs(finish(a) - t) ? c : a), seq[0]);
  const seekAt = (e) => {
    if (e.button !== 0) return;
    const rect = track.current.getBoundingClientRect(),
      init = timeNow;
    pointerDrag(
      e,
      (dx, dy, evt) => {
        const t = mobile && evt.pointerType === 'touch' ? init - dx / pps : (evt.clientX - rect.left - lead) / pps;
        seek(clamp(t, 0, total));
      },
      null,
      !mobile || e.pointerType !== 'touch',
    );
  };
  const receive = (e) => {
    e.preventDefault();
    e.stopPropagation();
    line(null);
    over(false);
    s.dragging(null);
    const data = readDrag(e),
      t = pointerTime(e),
      c = frameAt(seq, t);
    if (e.dataTransfer.files.length) {
      s.importFiles(e.dataTransfer.files, null, true, t);
      return;
    }
    if (!data) return;
    const { kind, value } = data;
    switch (kind) {
      case 'media': {
        const slot = e.target.closest('.block-wrap.grouped') && c?.group;
        addMedia(assets[value], t, s.picker || (slot ? { replace: c.id } : null));
        break;
      }
      case 'template':
        putTemplate(value, t);
        break;
      case 'text':
        addTitle(value, 'Add text', t);
        break;
      case 'sticker':
        addSticker(value, t);
        break;
      case 'Transitions':
        applyTransition(value, nearby(t)?.id);
        break;
      case 'Filters':
      case 'Effects':
        applyLook(value, kind, c);
        break;
    }
  };
  const activeC = seq.find((c) => c.id === selected);
  const border = mobile || !size.w ? 0 : 1;
  const trackBg = (e) => {
    if (e.target.closest('.block-wrap,.cut-join,.edge,.plus-clip,.empty-audio')) return;
    choose(null);
    seekAt(e);
  };
  return (
    <section className={'panel timeline ' + (highlight ? 'drop-zone' : '')} aria-label="Timeline">
      <Toolbar />
      <div className="timeline-matrix">
        <div className="track-key">
          <div className="track-clock">
            {mobile ? (
              <Button icon="Plus" label="Add media" onClick={() => chooseTab('Media')} />
            ) : (
              <>
                <Icon name="Layers2" size={14} />
                <span>Timeline</span>
              </>
            )}
          </div>
          <div className="label-scroll" style={{ transform: 'translateY(' + -offset + 'px)' }}>
            {lanes.map((k) => (
              <TrackLabel key={k} track={k} />
            ))}
          </div>
        </div>
        <div
          className="timeline-viewport"
          ref={viewport}
          onScroll={(e) => setOffset(e.currentTarget.scrollTop)}
          onWheel={(e) => {
            if (e.shiftKey) viewport.current.scrollLeft += e.deltaY;
          }}
          onDragOver={(e) => {
            e.preventDefault();
            const t = pointerTime(e);
            over(true);
            line(s.drop === 'Transitions' && seq.length > 1 ? finish(nearby(t)) : t);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              over(false);
              line(null);
            }
          }}
          onDrop={receive}
        >
          <div className="sequence" ref={track} style={{ width }}>
            <Ticks
              duration={Math.max(total, (width - lead) / pps)}
              pps={pps}
              lead={lead}
              markers={project.markers}
              seek={seek}
              seekAt={seekAt}
            />
            <div className="timeline-rows">
              {lanes.map((k) => (
                <div
                  key={k}
                  className={
                    'track track-' +
                    k +
                    (project.hidden[k] ? ' hidden-track' : '') +
                    (project.locked[k] ? ' locked' : '')
                  }
                  onPointerDown={trackBg}
                >
                  {(k === 'video' ? seq : project.layers.filter((a) => lane(a) === k)).map((c) => (
                    <ClipBlock c={c} pps={pps} lead={lead} key={c.id} dragLine={line} snapTime={snapTime} />
                  ))}
                  {k === 'video' &&
                    seq.slice(0, -1).map((c) => (
                      <button
                        type="button"
                        className={
                          'cut-join ' +
                          (c.transition === 'None' ? 'blank ' : '') +
                          (selected === c.id && panel === 'Transition' ? 'selected ' : '')
                        }
                        key={c.id}
                        style={{ left: lead + finish(c) * pps }}
                        title={
                          (c.transition === 'None' ? 'Add transition' : c.transition) + ' · ' + time(finish(c))
                        }
                        aria-label={
                          (c.transition === 'None' ? 'Add transition' : c.transition) + ' at cut ' + (c.index + 1)
                        }
                        onClick={() => {
                          if (c.transition === 'None') {
                            choose(c.id, 'Video', false, false);
                            seek(finish(c) - 0.02);
                            chooseTab('Transitions');
                          } else {
                            choose(c.id, 'Transition', true, false);
                            seek(finish(c) - Math.min(c.transLength / 2, length(c) * 0.23));
                          }
                        }}
                      >
                        <Icon name={c.transition === 'None' ? 'Plus' : 'BetweenVerticalStart'} size={12} />
                      </button>
                    ))}
                  {k === 'video' && (
                    <button
                      type="button"
                      className="plus-clip"
                      style={{ left: lead + total * pps + 5 }}
                      onClick={() => chooseTab('Media')}
                      aria-label="Add video"
                    >
                      <Icon name="Plus" />
                      {!total && 'Add media'}
                    </button>
                  )}
                  {k === 'music' && audioEmpty && (
                    <button className="empty-audio" onClick={() => chooseTab('Audio')}>
                      <Icon name="Plus" size={14} />
                      Add audio
                    </button>
                  )}
                </div>
              ))}
            </div>
            {insert !== null && <div className="drop-line" style={{ left: lead + insert * pps }} />}
            <div className="playhead" style={{ left: head }}>
              <button type="button" aria-label="Drag playhead" onPointerDown={seekAt}>
                <Icon name="Bookmark" size={17} filled strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
