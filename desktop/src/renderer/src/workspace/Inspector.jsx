import {RecipeInspector} from './RecipeLibrary';
import GamingSplit from './GamingSplit';
import React, { useEffect, useRef, useState } from 'react';
import {
  Button,
  Icon,
  Curve,
  Tabs,
  Select,
  Slider,
  Toggle,
  Group,
  Wave,
  Range,
  pointerDrag,
  useStudio,
} from './ui';
import {
  clamp,
  fmt,
  time,
  find,
  duration,
  length,
  finish,
  update,
  phase,
  local,
  defaultGrade,
  presets,
  motions,
  entrances,
  animationIns,
  animationOuts,
  animationCombos,
  MASK_PRESETS,
  COLOR_GRADE_PRESETS,
  textStyles,
  CAPTION_STYLE_PRESETS,
  CAPTION_ANIMATIONS,
  EFFECT_BY_ID,
  STICKER_BY_ID,
  lookups,
  ratios,
  languages,
} from './model';
import { hues, wheelNames } from './grade';
function Speed({ c }) {
  const { patch, seek, seq, toast, timeNow, chosen } = useStudio();
  const [mode, setMode] = useState(c.curve === 'None' ? 'Normal' : 'Curve');
  const change = (name) => {
    const next = {
      curve: name,
      points: name === 'Custom' && c.curve !== 'None' ? c.points : presets[name],
      speed: 1,
    };
    patch(c.id, next);
  };
  const setPoints = (points) => patch(c.id, { curve: 'Custom', points }, 'points');
  const u = local(c, timeNow),
    pos = Math.round(u * (c.points.length - 1));
  const add = () => {
    const p = [...c.points],
      at = Math.min(p.length - 2, Math.floor(u * (p.length - 1)));
    p.splice(at + 1, 0, (p[at] + p[at + 1]) / 2);
    setPoints(p);
  };
  const del = () => setPoints(c.points.filter((v, i) => i !== pos));
  return (
    <>
      <Tabs
        kind="segmented"
        label="Speed type"
        values={['Normal', 'Curve']}
        value={mode}
        set={(name) => {
          setMode(name);
          if (name === 'Normal') change('None');
        }}
      />
      {mode === 'Normal' ? (
        <Group name="Speed" reset={() => patch(c.id, { speed: 1 })}>
          <Slider
            label="Playback speed"
            value={c.speed}
            min={0.1}
            max={5}
            step={0.1}
            unit="×"
            set={(speed) => patch(c.id, { speed }, 'speed')}
          />
          <div className="speed-row">
            {[0.25, 0.5, 1, 1.5, 2, 3].map((n) => (
              <button
                type="button"
                className={c.speed === n ? 'on' : ''}
                key={n}
                onClick={() => patch(c.id, { speed: n })}
              >
                {n}×
              </button>
            ))}
          </div>
          <div className="pair">
            <span>Duration</span>
            <strong>
              {fmt(c.span, 2)}s <Icon name="ArrowRight" size={12} />
              {fmt(length(c), 2)}s
            </strong>
          </div>
          <Toggle label="Keep pitch" value={c.pitch !== false} set={(pitch) => patch(c.id, { pitch })} />
        </Group>
      ) : (
        <>
          <div className="speed-presets">
            {Object.entries(presets).map(([name, pts]) => (
              <button
                type="button"
                key={name}
                onClick={() => change(name)}
                aria-pressed={name === c.curve}
                className={name === c.curve ? 'picked' : ''}
              >
                <div>
                  {name === 'None' ? (
                    <Icon name="Ban" size={21} />
                  ) : name === 'Custom' ? (
                    <Icon name="SlidersHorizontal" size={23} />
                  ) : (
                    <Curve points={pts} small />
                  )}
                </div>
                <span>{name}</span>
              </button>
            ))}
          </div>
          <Group
            name="Speed curve"
            className="graph-group"
            reset={() => change('None')}
            extra={
              <div className="row gap4">
                <Button
                  label="Add speed point"
                  icon="Plus"
                  size={14}
                  onClick={add}
                  disabled={c.points.length >= 12}
                />
                <Button
                  label="Remove nearest speed point"
                  icon="Minus"
                  size={14}
                  onClick={del}
                  disabled={c.points.length <= 3 || !pos || pos === c.points.length - 1}
                />
              </div>
            }
          >
            <div className="speed-graph">
              <div className="graph-scale">
                <span>3×</span>
                <span>1×</span>
                <span>0.2×</span>
              </div>
              <div className="graph-main">
                <Curve points={c.points} set={setPoints} fill color="#2ed8d2" />
                <span className="graph-line" style={{ left: 'calc(12px + (100% - 24px) * ' + u + ')' }} />
              </div>
            </div>
            <div className="pair timing">
              <span>Duration</span>
              <span>{fmt(length(c), 2)}s</span>
            </div>
          </Group>
        </>
      )}
    </>
  );
}
function Transform({ c }) {
  const { patch, transform, keyframe, timeNow, openPanel, pickMedia, assets, seek, choose, saveFramingTake, framingPending, session } = useStudio();
  const { x, y, scale, rotate } = c,
    isVideo = c.kind === 'video';
  const u = phase(c.points, local(c, timeNow)),
    exact = c.frames?.some((k) => Math.abs(k.t - u) < 0.012);
  const [tracking, track] = useState(false);
  const near = (dir) => {
    const next = dir > 0 ? c.frames?.find((k) => k.t > u + 0.01) : c.frames?.filter((k) => k.t < u - 0.01).at(-1);
    if (next) {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 16; i++) {
        const m = (lo + hi) / 2;
        if (phase(c.points, m) < next.t) lo = m;
        else hi = m;
      }
      seek(Math.min(finish(c) - 0.001, c.start + lo * length(c)));
    }
  };
  return (
    <>
      {isVideo && (
        <Tabs
          values={['Basic', 'Tracking']}
          value={tracking ? 'Tracking' : 'Basic'}
          kind="segmented"
          set={(v) => track(v === 'Tracking')}
        />
      )}
      {tracking ? (
        <Group name="Motion tracking">
          {c.asset === 'source' && session?.aligned && session.features?.source_framing_revision_v1 && (
            <>
              <p className="note">Save a new 9:16 MP4 from the original source at this trim. Speaker focus estimates mouth movement. Split needs two visible faces. Timeline layers and effects stay in your draft.</p>
              <Button className="subtle full" disabled={framingPending} onClick={() => saveFramingTake(c, 'auto')}>{framingPending ? 'Preparing portrait…' : 'Save speaker-focus revision'}</Button>
              <Button className="subtle full" disabled={framingPending} onClick={() => saveFramingTake(c, 'split')}>Save two-person split revision</Button>
            </>
          )}
          {c.asset === 'source' && session?.aligned && session.features?.gaming_split_v1 && <GamingSplit c={c} />}
          <p className="note">Add a horizontal pan, then adjust the keyframes to follow your subject.</p>
          <Button
            className="subtle full"
            icon="ScanFace"
            onClick={() =>
              patch(c.id, {
                frames: [
                  { t: 0, scale: 116, x: -6, y: 0, rotate: 0 },
                  { t: 1, scale: 116, x: 6, y: 0, rotate: 0 },
                ],
                motion: 'None',
              })
            }
          >
            Apply horizontal pan
          </Button>
          <Button className="subtle full" icon="RotateCcw" onClick={() => keyframe(true)}>
            Clear tracking
          </Button>
        </Group>
      ) : (
        <>
          {c.group && (
            <Button
              className="full subtle template-link"
              icon="LayoutTemplate"
              onClick={() => openPanel('Template')}
            >
              Template slots
            </Button>
          )}
          <Group
            name="Transform"
            collapsible
            reset={() => patch(c.id, { scale: 100, x: 0, y: 0, rotate: 0, flip: false, frames: [] })}
            extra={
              isVideo ? (
                <div className="row">
                  <Button
                    size={13}
                    icon="ChevronLeft"
                    label="Previous keyframe"
                    onClick={() => near(-1)}
                    disabled={!c.frames?.length}
                  />
                  <Button
                    icon={exact ? 'DiamondMinus' : 'DiamondPlus'}
                    size={15}
                    label={exact ? 'Remove keyframe' : 'Add keyframe'}
                    active={exact}
                    onClick={() => keyframe()}
                  />
                  <Button
                    size={13}
                    icon="ChevronRight"
                    label="Next keyframe"
                    onClick={() => near(1)}
                    disabled={!c.frames?.length}
                  />
                </div>
              ) : null
            }
          >
            <Slider
              label="Scale"
              min={10}
              max={300}
              value={scale}
              unit="%"
              set={(scale) => transform(c, { scale }, 'scale')}
              initial={100}
            />
            <Slider
              label="Position X"
              min={-100}
              max={100}
              value={x}
              set={(x) => transform(c, { x }, 'x')}
              initial={0}
            />
            <Slider
              label="Position Y"
              min={-100}
              max={100}
              value={y}
              set={(y) => transform(c, { y }, 'y')}
              initial={0}
            />
            <Slider
              label="Rotation"
              min={-180}
              max={180}
              value={rotate}
              unit="°"
              set={(rotate) => transform(c, { rotate }, 'rotate')}
              initial={0}
            />
            <div className="row gap8">
              <Button
                className="subtle grow"
                icon="FlipHorizontal2"
                active={c.flip}
                onClick={() => patch(c.id, { flip: !c.flip })}
              >
                Mirror
              </Button>
              {isVideo && (
                <Button
                  className="subtle grow"
                  icon={c.fit ? 'Maximize' : 'Minimize'}
                  onClick={() => patch(c.id, { fit: !c.fit })}
                >
                  {c.fit ? 'Fill frame' : 'Fit frame'}
                </Button>
              )}
            </div>
          </Group>
          <Group name="Blend" collapsible reset={() => patch(c.id, { opacity: 100 })}>
            <Slider
              label="Opacity"
              value={c.opacity}
              unit="%"
              set={(opacity) => patch(c.id, { opacity }, 'opacity')}
            />
          </Group>
          <Button className="subtle full" icon="Replace" onClick={() => pickMedia({ replace: c.id })}>
            Replace media
          </Button>
        </>
      )}
    </>
  );
}
function Motion({ c }) {
  const { patch, seek, togglePlay, pause, assets, playing } = useStudio();
  const [mode, set] = useState(c.motion !== 'None' ? 'Combo' : 'In');
  const field = { In: 'enter', Out: 'exit', Combo: 'motion' }[mode];
  const thumb = assets[c.asset]?.thumb;
  const preview = () => {
    if (playing) return pause();
    seek(mode === 'Out' ? Math.max(c.start, finish(c) - c.animLength - 0.45) : c.start);
    togglePlay();
  };
  return (
    <>
      <Tabs kind="segmented" value={mode} values={['In', 'Out', 'Combo']} set={set} />
      <div className="animation-grid tile-grid">
        {(mode === 'Combo' ? animationCombos : mode === 'Out' ? animationOuts : animationIns).map((name) => (
          <button
            type="button"
            key={name}
            className={(c[field] === name ? 'picked ' : '') + 'motion-choice'}
            onClick={() => {
              patch(c.id, { [field]: name });
              seek(
                mode === 'Out'
                  ? finish(c) - c.animLength / 2
                  : c.start + (mode === 'Combo' ? length(c) / 2 : c.animLength / 2),
              );
            }}
          >
            <div>
              {name === 'None' ? (
                <Icon name="Ban" size={21} />
              ) : thumb ? (
                <img src={thumb} className={'anim-' + name.toLowerCase().replaceAll(' ', '-')} alt="" />
              ) : (
                <b className={'anim-' + name.toLowerCase().replaceAll(' ', '-')}>Aa</b>
              )}
            </div>
            <span>{name}</span>
          </button>
        ))}
      </div>
      {mode !== 'Combo' && (
        <Slider
          label="Duration"
          min={0.1}
          max={Math.max(0.1, Math.min(3, length(c) / 2))}
          step={0.1}
          value={c.animLength}
          unit="s"
          set={(animLength) => patch(c.id, { animLength }, 'animLength')}
        />
      )}
      <Button className="full subtle" icon={playing ? 'Pause' : 'Play'} onClick={preview}>
        {playing ? 'Pause' : 'Preview animation'}
      </Button>
    </>
  );
}
function Wheel({ name, value = [0, 0], set }) {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current,
      ctx = cv.getContext('2d'),
      n = cv.width,
      R = n / 2,
      image = ctx.createImageData(n, n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const dx = i + 0.5 - R,
          dy = j + 0.5 - R,
          r = Math.hypot(dx, dy) / R;
        if (r > 1) continue;
        const a = Math.atan2(dy, dx);
        const idx = (j * n + i) * 4;
        for (let k = 0; k < 3; k++)
          image.data[idx + k] = 155 - 20 * r + 132 * r * Math.cos(a - (2 * Math.PI * k) / 3);
        image.data[idx + 3] = 255;
      }
    ctx.putImageData(image, 0, 0);
  }, []);
  return (
    <div className="wheel">
      <button
        type="button"
        aria-label={name + ' color wheel'}
        onDoubleClick={() => set([0, 0])}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          pointerDrag(
            e,
            (_, __, evt) => {
              const x = ((evt.clientX - r.left) * 2) / r.width - 1,
                y = ((evt.clientY - r.top) * 2) / r.height - 1,
                m = Math.max(Math.hypot(x, y), 1);
              set([x / m, y / m]);
            },
            null,
            true,
          );
        }}
        onKeyDown={(e) => {
          if (e.key.startsWith('Arrow')) {
            e.preventDefault();
            e.stopPropagation();
            const [x, y] = value;
            set([
              clamp(x + (e.key === 'ArrowRight' ? 0.05 : e.key === 'ArrowLeft' ? -0.05 : 0), -1, 1),
              clamp(y + (e.key === 'ArrowDown' ? 0.05 : e.key === 'ArrowUp' ? -0.05 : 0), -1, 1),
            ]);
          }
        }}
      >
        <canvas width="220" height="220" ref={ref} />
        <span style={{ left: (value[0] + 1) * 50 + '%', top: (value[1] + 1) * 50 + '%' }} />
      </button>
      <span>{name}</span>
    </div>
  );
}
function Adjust({ c }) {
  const { patch, updateProject, toast, setPresets, openPanel, chooseTab, project, applyGradePreset } = useStudio();
  const [mode, set] = useState('Basic'),
    [channel, pick] = useState('Red'),
    [curve, clr] = useState('RGB');
  const g = c.grade,
    put = (change, tag = '') => patch(c.id, (prev) => ({ grade: { ...prev.grade, ...change } }), tag);
  const hsl = g.hsl[channel] || {};
  function apply() {
    if (project.locked.video) return toast('Unlock video first');
    updateProject((p) => ({
      ...p,
      clips: p.clips.map((x) => ({
        ...x,
        grade: g,
        filter: c.filter,
        filterIntensity: c.filterIntensity ?? 100,
      })),
    }));
    toast('Applied to all video clips');
  }
  return (
    <>
      <Tabs
        kind="segmented adjust-tabs"
        label="Adjustment type"
        values={['Basic', 'HSL', 'Curves', 'Color wheel', 'Mask']}
        value={mode}
        set={set}
      />
      {c.filter !== 'Original' && (
        <>
          <div className="look-name">
            <Icon name="Blend" />
            {c.filter}
            <Button icon="X" label="Remove filter" onClick={() => patch(c.id, { filter: 'Original', lookRecipe: null })} />
          </div>
          <Slider
            label="Filter strength"
            min={0}
            max={100}
            value={c.filterIntensity ?? 100}
            unit="%"
            initial={100}
            set={(filterIntensity) => patch(c.id, { filterIntensity }, 'filterIntensity')}
          />
        </>
      )}
      {mode === 'Basic' && (
        <>
          <Group name="Color grading" collapsible>
            <div className="tile-grid looks-grid grade-preset-grid">
              {COLOR_GRADE_PRESETS.slice(0, 12).map((item) => (
                <button type="button" key={item.id} className="look" onClick={() => applyGradePreset(item.id)}>
                  <div>
                    <b>{item.cat.slice(0, 2)}</b>
                  </div>
                  <span>{item.name}</span>
                </button>
              ))}
            </div>
            <p className="note">Open the Adjust library tab for the full grading shelf.</p>
          </Group>
          <Group name="Color" collapsible reset={() => put({ temperature: 0, tint: 0, saturation: 0 })}>
            {['temperature', 'tint', 'saturation'].map((k) => (
              <Slider
                key={k}
                label={k === 'temperature' ? 'Temperature' : k[0].toUpperCase() + k.slice(1)}
                min={-100}
                value={g[k]}
                initial={0}
                set={(n) => put({ [k]: n }, k)}
              />
            ))}
          </Group>
          <Group
            name="Light"
            collapsible
            reset={() => put({ exposure: 0, brightness: 0, contrast: 0, shadows: 0, highlights: 0 })}
          >
            {['exposure', 'brightness', 'contrast', 'highlights', 'shadows'].map((k) => (
              <Slider
                key={k}
                label={k[0].toUpperCase() + k.slice(1)}
                min={-100}
                value={g[k]}
                initial={0}
                set={(n) => put({ [k]: n }, k)}
              />
            ))}
          </Group>
        </>
      )}
      {mode === 'HSL' && (
        <Group name="HSL" reset={() => put({ hsl: {} })}>
          <div className="swatches">
            {hues.map(([name, _, color]) => (
              <button
                key={name}
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={name === channel}
                style={{ '--swatch': color }}
                onClick={() => pick(name)}
              />
            ))}
          </div>
          {['hue', 'saturation', 'brightness'].map((k) => (
            <Slider
              key={k}
              min={-100}
              label={k[0].toUpperCase() + k.slice(1)}
              value={hsl[k] || 0}
              initial={0}
              set={(v) => put({ hsl: { ...g.hsl, [channel]: { ...hsl, [k]: v } } }, k)}
            />
          ))}
        </Group>
      )}
      {mode === 'Curves' && (
        <Group name="Curves" reset={() => put({ curves: defaultGrade().curves })}>
          <Tabs values={['RGB', 'Red', 'Green', 'Blue']} value={curve} set={clr} kind="small-segments" />
          <div className="tone-curve">
            <Curve
              grade
              min={0}
              max={100}
              color={{ RGB: '#fff', Red: '#ff6565', Green: '#5bd886', Blue: '#639aff' }[curve]}
              points={g.curves[curve] || [0, 25, 50, 75, 100]}
              set={(points) => put({ curves: { ...g.curves, [curve]: points } }, curve)}
            />
          </div>
        </Group>
      )}
      {mode === 'Color wheel' && (
        <Group name="Color wheel" reset={() => put({ wheels: {} })}>
          <div className="wheels">
            {wheelNames.map((n) => (
              <Wheel
                name={n}
                key={n}
                value={g.wheels[n]}
                set={(v) => put({ wheels: { ...g.wheels, [n]: v } }, n)}
              />
            ))}
          </div>
        </Group>
      )}
      {mode === 'Mask' && (
        <Group name="Mask" reset={() => put({ mask: 'None', maskSize: 76, feather: 0, invert: false })}>
          <div className="mask-grid">
            {MASK_PRESETS.slice(0, 12).map((item) => (
              <Button key={item.id} icon={item.id === 'None' ? 'Ban' : 'Scan'} size={23} active={g.mask === item.id} onClick={() => put({ mask: item.id, maskSize: item.size, feather: item.feather })}>
                {item.name}
              </Button>
            ))}
          </div>
          {g.mask !== 'None' && (
            <>
              <Slider
                label="Size"
                min={10}
                value={g.maskSize || 76}
                unit="%"
                set={(maskSize) => put({ maskSize }, 'maskSize')}
              />
              <Slider label="Feather" value={g.feather} set={(feather) => put({ feather }, 'feather')} />
              <Toggle label="Invert" value={g.invert} set={(invert) => put({ invert })} />
            </>
          )}
        </Group>
      )}
      <div className="panel-actions">
        <Button
          icon="Bookmark"
          className="subtle grow"
          onClick={() => {
            setPresets((prev) => [...prev, { grade: g, filter: c.filter }]);
            toast('Saved in Filters · My presets');
          }}
        >
          Save as preset
        </Button>
        <Button className="subtle grow" onClick={apply}>
          Apply to all
        </Button>
      </div>
    </>
  );
}
function AudioControls({ c }) {
  const { patch, assets, panel, showModal, updateProject, choose, toast, session, askFiles, discard } = useStudio();
  const a = assets[c.asset],
    rate = c.speed;
  const label = panel === 'Audio' ? 'Basic' : panel;
  if (a?.missing) return <Group name="Missing audio">
    <p role="alert" className="note">Bundled audio is unavailable. Relink an audio file you own or have permission to use, or remove this clip. Your timeline and imported files are unchanged.</p>
    <Button className="subtle full" icon="Plus" onClick={() => askFiles({ audio: true, relink: c.id })}>Relink your audio</Button>
    <Button className="subtle full" icon="Trash2" onClick={() => discard(c.id)}>Remove missing audio</Button>
  </Group>;
  const separate = () => {
    if (a.kind !== 'video' || !a.custom) {
      toast('Choose an imported video that contains audio');
      return;
    }
    const id = 'audio-' + c.id;
    updateProject((p) => ({
      ...update(p, c.id, { detached: true }),
      layers: [
        ...p.layers.filter((v) => v.id !== id),
        { ...c, kind: 'audio', id, start: c.start, bus: 'voice', detached: false, fadeIn: 0, fadeOut: 0 },
      ],
    }));
    choose(id, 'Basic', true);
  };
  return (
    <>
      <div className="audio-summary">
        <Icon name="AudioLines" size={19} />
        <strong>{a.name}</strong>
        <small>{fmt(length(c), 2)}s</small>
      </div>
      {label === 'Basic' && (
        <>
          <Group
            name="Audio"
            reset={() => patch(c.id, { volume: 0, fadeIn: 0, fadeOut: 0, muted: false })}
            extra={
              <Button
                icon={c.muted ? 'VolumeX' : 'Volume2'}
                label={c.muted ? 'Unmute clip' : 'Mute clip'}
                onClick={() => patch(c.id, { muted: !c.muted })}
              />
            }
          >
            <Slider
              label="Volume"
              value={c.volume || 0}
              min={-60}
              max={12}
              unit="dB"
              initial={0}
              set={(volume) => patch(c.id, { volume }, 'volume')}
            />
            {c.kind === 'audio' &&
              ['fadeIn', 'fadeOut'].map((k) => (
                <Slider
                  label={k === 'fadeIn' ? 'Fade in' : 'Fade out'}
                  key={k}
                  value={c[k] || 0}
                  step={0.1}
                  unit="s"
                  max={Math.min(10, length(c) * 0.5)}
                  initial={0}
                  set={(v) => patch(c.id, { [k]: v }, k)}
                />
              ))}
          </Group>
          <Group name="Voice">
            <Slider
              label="Enhance voice"
              value={c.enhance || 0}
              unit="%"
              set={(enhance) => patch(c.id, { enhance }, 'enhance')}
            />
            <Toggle label="Reduce noise" value={c.noise || false} set={(noise) => patch(c.id, { noise })} />
            {session.features.caption_translation && session.cues.length > 0 && (
              <Button className="full subtle" icon="Languages" onClick={() => showModal('translation')}>
                Translate captions
              </Button>
            )}
            {c.kind === 'video' && (
              <Button className="full subtle" icon="Split" onClick={separate} disabled={c.detached}>
                {c.detached ? 'Audio separated' : 'Separate audio'}
              </Button>
            )}
          </Group>
          {c.kind === 'audio' && (
            <Group name="Placement">
              <Slider
                label="Start"
                min={0}
                max={Math.max(1, c.start + 6)}
                value={c.start}
                step={0.1}
                unit="s"
                set={(start) => patch(c.id, { start }, 'start')}
              />
            </Group>
          )}
          <p className="note">Enhancement uses a speech EQ. Noise reduction filters low rumble and high hiss.</p>
        </>
      )}
      {label === 'Voice changer' && (
        <Group name="Voice presets">
          <div className="mask-grid">
            {[
              ['Original', 'Mic'],
              ['Radio', 'Radio'],
              ['Deep', 'Speaker'],
              ['High', 'AudioLines'],
            ].map(([n, ic]) => (
              <Button
                key={n}
                icon={ic}
                size={22}
                active={(c.voice || 'Original') === n}
                onClick={() => patch(c.id, { voice: n })}
              >
                {n}
              </Button>
            ))}
          </div>
        </Group>
      )}
      {label === 'Speed' && (
        <Group name="Audio speed" reset={() => patch(c.id, { speed: 1, pitch: true })}>
          <Slider
            label="Speed"
            min={0.25}
            max={3}
            step={0.05}
            value={rate}
            unit="×"
            set={(speed) => patch(c.id, { speed }, 'speed')}
          />
          <Toggle label="Keep pitch" value={c.pitch !== false} set={(pitch) => patch(c.id, { pitch })} />
          <div className="pair">
            <span>Duration</span>
            <strong>{fmt(length(c), 2)}s</strong>
          </div>
        </Group>
      )}
    </>
  );
}
function CaptionEditor({ c }) {
  const { project, patch, merge, performSplit, choose, seek, timeNow, showModal, openPanel } = useStudio();
  const rows = project.layers.filter((a) => a.kind === 'caption').sort((a, b) => a.start - b.start);
  return (
    <>
      <div className="group-row caption-head">
        <h3>{rows.length} captions</h3>
        <Button icon="Download" size={14} onClick={() => showModal('srt')}>
          SRT
        </Button>
      </div>
      {rows.map((r, i) => {
        const active = r.id === c.id;
        const t = timeNow > r.start + 0.15 && timeNow < finish(r) - 0.15 ? timeNow : r.start + length(r) * 0.5;
        return (
          <div key={r.id} className={'caption-item ' + (active ? 'on' : '')}>
            <div className="row gap4">
              <button
                type="button"
                className="cue-time"
                onClick={() => {
                  choose(r.id, 'Captions', true, false);
                  seek(r.start + 0.1);
                }}
              >
                {time(r.start)} – {time(finish(r))}
              </button>
              <div className="grow" />
              <Button
                icon="Scissors"
                label={'Split caption ' + (i + 1)}
                size={13}
                onClick={() => {
                  performSplit(r.id, t);
                  openPanel('Captions');
                  seek(t);
                }}
              />
              <Button
                icon="Merge"
                label={'Merge with next caption ' + (i + 1)}
                size={13}
                disabled={i === rows.length - 1}
                onClick={() => {
                  merge(r.id);
                  choose(r.id, 'Captions', true);
                }}
              />
            </div>
            <textarea
              value={r.text}
              rows={1}
              aria-label={'Caption ' + (i + 1)}
              onFocus={() => {
                if (!active) choose(r.id, 'Captions', true);
              }}
              onChange={(e) => patch(r.id, { text: e.target.value }, 'caption')}
            />
            {!!r.translation && (
              <textarea
                value={r.translation}
                className="translation"
                rows={1}
                aria-label={'Translation ' + (i + 1)}
                onChange={(e) => patch(r.id, { translation: e.target.value }, 'translated')}
              />
            )}
            {r.filler && (
              <Button
                className="remove-filler"
                icon="X"
                onClick={() => patch(r.id, { text: r.text.replace(r.filler, '').trim(), filler: '' })}
              >
                Remove “{r.filler}”
              </Button>
            )}
          </div>
        );
      })}
    </>
  );
}
function TextEdit({ c }) {
  const { patch, toast, updateProject } = useStudio();
  const presetOptions =
    c.kind === 'caption'
      ? [...CAPTION_STYLE_PRESETS.map((s) => s.id), ...textStyles.filter((id) => !CAPTION_STYLE_PRESETS.some((s) => s.id === id))]
      : textStyles;
  const applyAll = () => {
    const {
      size,
      color,
      colorCustom,
      accentColor,
      bgColor,
      strokeColor,
      strokeWidth,
      opacity,
      style,
      captionAnim,
      shadow,
      font,
      fontCustom,
      tracking,
      weight,
      weightCustom,
      align,
      y,
    } = c;
    updateProject((p) => ({
      ...p,
      layers: p.layers.map((x) =>
        x.kind === c.kind
          ? {
              ...x,
              size,
              color,
              colorCustom,
              accentColor,
              bgColor,
              strokeColor,
              strokeWidth,
              opacity,
              style,
              captionAnim,
              shadow,
              font,
              fontCustom,
              tracking,
              weight,
              weightCustom,
              align,
              y,
            }
          : x,
      ),
    }));
    toast('Applied to all ' + (c.kind === 'text' ? 'titles' : 'captions'));
  };
  return (
    <>
      <textarea
        className="text-input"
        aria-label="Edit text"
        value={c.text}
        onChange={(e) => patch(c.id, { text: e.target.value }, 'text')}
        rows={2}
      />
      {(c.sub || c.style === 'Cinematic' || c.kind === 'text') && (
        <input
          className="sub-field"
          placeholder="Subtitle (optional)"
          aria-label="Subtitle"
          value={c.sub || ''}
          onChange={(e) => patch(c.id, { sub: e.target.value }, 'sub')}
        />
      )}
      <Group name="Style">
        <Select
          label="Preset"
          options={presetOptions}
          value={c.style}
          set={(style) => patch(c.id, { style, colorCustom: false, fontCustom: false, weightCustom: false })}
        />
        <Select
          label="Word motion"
          value={c.captionAnim || 'None'}
          options={CAPTION_ANIMATIONS.map((a) => [a.id, a.label])}
          set={(captionAnim) => patch(c.id, { captionAnim })}
        />
        <Select
          label="Font"
          value={c.font}
          options={['Archivo', 'Inter', 'Georgia', 'Arial', 'Impact', 'Courier New', 'Trebuchet MS']}
          set={(font) => patch(c.id, { font, fontCustom: true })}
        />
        <div className="pair">
          <span>Color</span>
          <div className="row gap4">
            <label className="color-control">
              <input
                type="color"
                aria-label="Text color"
                value={c.color || '#ffffff'}
                onChange={(e) => patch(c.id, { color: e.target.value, colorCustom: true }, 'textColor')}
              />
            </label>
            <Button
              icon="Bold"
              label="Bold"
              active={c.weight > 600}
              onClick={() => patch(c.id, { weight: c.weight > 600 ? 500 : 850, weightCustom: true })}
            />
            {['left', 'center', 'right'].map((a) => (
              <Button
                key={a}
                icon={'Align' + a[0].toUpperCase() + a.slice(1)}
                label={'Align ' + a}
                active={c.align === a}
                onClick={() => patch(c.id, { align: a })}
              />
            ))}
          </div>
        </div>
        <div className="pair">
          <span>Accent / Box</span>
          <div className="row gap4">
            <label className="color-control" title="Highlight / active word color">
              <input
                type="color"
                aria-label="Accent color"
                value={c.accentColor || '#ffea54'}
                onChange={(e) => patch(c.id, { accentColor: e.target.value }, 'accentColor')}
              />
            </label>
            <label className="color-control" title="Background box color">
              <input
                type="color"
                aria-label="Background color"
                value={c.bgColor || '#000000'}
                onChange={(e) => patch(c.id, { bgColor: e.target.value }, 'bgColor')}
              />
            </label>
            {c.bgColor && (
              <Button icon="X" size={12} label="Clear background" onClick={() => patch(c.id, { bgColor: '' })} />
            )}
          </div>
        </div>
        <Slider
          label="Size"
          min={20}
          max={270}
          value={c.size}
          unit="%"
          set={(size) => patch(c.id, { size }, 'typeSize')}
        />
        <Slider
          label="Outline"
          min={0}
          max={16}
          value={c.strokeWidth || 0}
          unit="%"
          set={(strokeWidth) => patch(c.id, { strokeWidth }, 'strokeWidth')}
        />
        <Slider
          label="Opacity"
          min={10}
          max={100}
          value={c.opacity ?? 100}
          unit="%"
          set={(opacity) => patch(c.id, { opacity }, 'opacity')}
        />
        <Slider
          label="Spacing"
          min={-8}
          max={38}
          value={Math.round((c.tracking || 0) * 100)}
          set={(n) => patch(c.id, { tracking: n / 100 }, 'spacing')}
        />
        <Slider label="Position X" value={c.x || 0} min={-50} max={50} set={(x) => patch(c.id, { x }, 'x')} />
        <Slider label="Position Y" value={c.y || 0} min={-50} max={50} set={(y) => patch(c.id, { y }, 'y')} />
        <Toggle label="Shadow" value={c.shadow} set={(shadow) => patch(c.id, { shadow })} />
      </Group>
      <Button className="subtle full" onClick={applyAll}>
        Apply to all
      </Button>
    </>
  );
}
function Speech({ c }) {
  const { toast } = useStudio(),
    [rate, setRate] = useState(1),
    [voice, voiceName] = useState(''),
    [voices, setVoices] = useState([]);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const refresh = () => {
      const v = synth.getVoices().filter((x) => x.localService);
      setVoices(v);
      if (v.length) voiceName(v[0].name);
    };
    refresh();
    synth.addEventListener('voiceschanged', refresh);
    return () => {
      synth.cancel();
      synth.removeEventListener('voiceschanged', refresh);
    };
  }, []);
  const listen = () => {
    const s = new SpeechSynthesisUtterance(c.text);
    s.rate = rate;
    s.voice = voices.find((v) => v.name === voice);
    s.onerror = (e) => {
      if (e.error !== 'interrupted' && e.error !== 'canceled') toast('Voice preview unavailable');
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(s);
  };
  return (
    <Group name="Text to speech">
      <p>{c.text}</p>
      {voices.length ? (
        <>
          <Select label="Voice" options={voices.map((v) => v.name)} value={voice} set={voiceName} />
          <Slider label="Speed" value={rate} min={0.5} max={2} step={0.1} unit="×" set={setRate} />
          <Button className="subtle full" icon="Volume2" onClick={listen}>
            Listen
          </Button>
        </>
      ) : null}
      <p className="note">
        {voices.length
          ? 'Uses local device voices for preview only.'
          : 'No on-device voice available in this browser.'}
      </p>
    </Group>
  );
}
function Template({ c }) {
  const { project, seq, assets, pickMedia, choose, updateProject, toast } = useStudio();
  const slots = seq.filter((a) => a.group === c.group);
  return (
    <>
      <Group name={project.groups[c.group] + ' · ' + slots.length + ' slots'}>
        {slots.map((a, i) => (
          <div key={a.id} className={'template-slot ' + (a.id === c.id ? 'on' : '')}>
            <button type="button" onClick={() => choose(a.id, 'Template', true)}>
              <span>{i + 1}</span>
              <img src={assets[a.asset].thumb} alt="" />
              <div>
                <strong>{assets[a.asset].name}</strong>
                <small>
                  {fmt(length(a), 2)}s · {a.transition}
                </small>
              </div>
            </button>
            <Button
              label={'Replace slot ' + (i + 1)}
              icon="Replace"
              size={16}
              onClick={() => pickMedia({ replace: a.id })}
            />
          </div>
        ))}
        <p className="note">Replace any slot to keep its cut and motion. Add your own audio separately.</p>
      </Group>
      <Button
        className="subtle full"
        icon="Ungroup"
        onClick={() => {
          if (project.locked.video) return toast('Unlock video first');
          const reset = (v) => (v.group === c.group ? { ...v, group: null, slot: null } : v);
          updateProject((p) => ({ ...p, clips: p.clips.map(reset), layers: p.layers.map(reset) }));
          choose(c.id, 'Video', true);
        }}
      >
        Ungroup template
      </Button>
    </>
  );
}
function CutInspector({ c, transition }) {
  const {
    patch,
    updateProject,
    seq,
    toast,
    timeNow,
    chooseTab,
    choose,
    project,
    seek,
    togglePlay,
    playing,
    pause,
  } = useStudio();
  const next = seq[c.index + 1],
    name = transition ? c.transition : c.effect;
  const max = next ? Math.min(3, length(c) * 0.48, length(next) * 0.48) : 2;
  const apply = () => {
    if (project.locked.video) return toast('Unlock video first');
    const change = transition
      ? { transition: c.transition, transLength: c.transLength }
      : { effect: c.effect, strength: c.strength, effectSpeed: c.effectSpeed ?? 1 };
    updateProject((p) => ({
      ...p,
      clips: p.clips.map((x, i) => (transition && i === p.clips.length - 1 ? x : { ...x, ...change })),
    }));
    toast(transition ? 'Applied at every cut' : 'Applied to all clips');
  };
  return (
    <Group name={transition ? 'Transition' : 'Effect'}>
      <div className="look-name">
        <Icon name={transition ? 'BetweenVerticalStart' : 'Sparkles'} />
        {name}
        <Button
          icon="Trash2"
          label={'Remove ' + name}
          onClick={() => {
            patch(c.id, transition ? { transition: 'None', transitionRecipe: null } : { effect: 'None', overlayRecipe: null });
            choose(c.id, 'Video', true);
          }}
        />
      </div>
      {transition ? (
        <Slider
          label="Duration"
          min={0.1}
          max={Math.max(0.1, max)}
          value={Math.min(c.transLength, max)}
          step={0.05}
          unit="s"
          set={(n) => patch(c.id, { transLength: n }, 'transLength')}
        />
      ) : (
        <>
          <Slider
            label="Intensity"
            value={c.strength}
            unit="%"
            set={(strength) => patch(c.id, { strength }, 'strength')}
          />
          {EFFECT_BY_ID[c.effect]?.speed && (
            <Slider
              label="Speed"
              min={0.25}
              max={3}
              step={0.25}
              value={c.effectSpeed ?? 1}
              unit="×"
              initial={1}
              set={(effectSpeed) => patch(c.id, { effectSpeed }, 'effectSpeed')}
            />
          )}
        </>
      )}
      <Button
        className="subtle full"
        icon={playing ? 'Pause' : 'Play'}
        onClick={() => {
          if (playing) return pause();
          seek(transition ? Math.max(c.start, finish(c) - c.transLength - 0.4) : c.start);
          togglePlay();
        }}
      >
        {playing ? 'Pause' : 'Preview ' + (transition ? 'transition' : 'effect')}
      </Button>
      <Button className="subtle full" icon="CopyCheck" onClick={apply}>
        Apply to all
      </Button>
      <Button className="full" onClick={() => chooseTab(transition ? 'Transitions' : 'Effects')}>
        Browse {transition ? 'transitions' : 'effects'}
      </Button>
    </Group>
  );
}
function Details() {
  const { project, seq, total, updateProject, showModal } = useStudio();
  return (
    <Group name="Project details">
      <div className="pair">
        <span>Name</span>
        <strong>{project.name}</strong>
      </div>
      <div className="pair">
        <span>Duration</span>
        <strong>{time(total)}</strong>
      </div>
      <Select
        value={project.ratio}
        options={ratios}
        set={(ratio) => updateProject({ ...project, ratio })}
        label="Aspect ratio"
      />
      <div className="pair">
        <span>Frame rate</span>
        <strong>30 fps</strong>
      </div>
      <div className="pair">
        <span>Clips</span>
        <strong>{seq.length}</strong>
      </div>
      <p className="note">Select a clip, title, transition or audio track to edit its properties.</p>
      <Button className="subtle full" icon="Keyboard" onClick={() => showModal('shortcuts')}>
        Keyboard shortcuts
      </Button>
    </Group>
  );
}
export function Inspector() {
  const { sel: c, project, panel, openPanel, choose, patch, mobile, sheet, host } = useStudio();
  const body = useRef();
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [panel, c?.kind]);
  const isAudio = c?.kind === 'audio',
    isTrack = c?.kind === 'video',
    isText = c?.kind === 'text' || c?.kind === 'caption';
  let tabs = c
    ? isAudio
      ? ['Basic', 'Voice changer', 'Speed']
      : isText
        ? [...(c.kind === 'caption' ? ['Captions'] : []), 'Text', 'Animation', ...(host?.localBrowser ? [] : ['Text to speech'])]
        : c.kind === 'sticker'
          ? ['Sticker', 'Animation']
          : isTrack
            ? ['Video', 'Audio', 'Speed', 'Animation', 'Adjust']
            : ['Video', 'Animation']
    : ['Details'];
  if (isTrack && c.group) tabs = ['Template', ...tabs];
  if (isTrack && ['Transition', 'Effect'].includes(panel)) tabs = [panel, 'Video', 'Speed', 'Adjust'];
  const hasRecipe = c && ['transitionRecipe','overlayRecipe','lookRecipe','titleRecipe'].some(k=>c[k]);
  if(hasRecipe) tabs = c.titleRecipe ? ['Recipe'] : ['Recipe',...tabs];
  const view = tabs.includes(panel) ? panel : tabs[0];
  return (
    <section className="panel inspector" aria-label="Inspector">
      <div className="inspector-head">
        <Tabs
          kind={'main-tabs ' + (tabs.length >= 6 ? 'tight' : '')}
          label="Inspector tabs"
          values={tabs}
          value={view}
          set={openPanel}
        />
        {mobile && <Button icon="Check" label="Done" onClick={() => sheet(null)} />}
      </div>
      <div className="scroll-area inspector-body" ref={body}>
        {view === 'Recipe' && <RecipeInspector c={c}/>}
        {view === 'Details' && <Details />}
        {view === 'Template' && <Template c={c} />}
        {view === 'Video' && <Transform c={c} />}
        {view === 'Animation' && <Motion c={c} />}
        {view === 'Adjust' && <Adjust c={c} />}
        {isTrack && view === 'Speed' && <Speed c={c} key={c.id} />}
        {(isAudio || view === 'Audio') && <AudioControls c={c} />}
        {view === 'Text' && <TextEdit c={c} />}
        {view === 'Text to speech' && <Speech c={c} />}
        {view === 'Captions' && <CaptionEditor c={c} />}
        {['Effect', 'Transition'].includes(view) && <CutInspector c={c} transition={view === 'Transition'} />}
        {view === 'Sticker' && (
          <Group name={STICKER_BY_ID[c.icon]?.name || c.icon}>
            <Slider
              label="Scale"
              value={c.scale}
              min={10}
              max={350}
              unit="%"
              set={(scale) => patch(c.id, { scale }, 'scale')}
            />
            <Slider
              label="Rotate"
              value={c.rotate}
              min={-180}
              max={180}
              unit="°"
              set={(rotate) => patch(c.id, { rotate }, 'rotate')}
            />
            <Slider
              label="Opacity"
              value={c.opacity}
              unit="%"
              set={(opacity) => patch(c.id, { opacity }, 'opacity')}
            />
            <Slider
              label="Position X"
              value={c.x || 0}
              min={-50}
              max={50}
              set={(x) => patch(c.id, { x }, 'x')}
            />
            <Slider
              label="Position Y"
              value={c.y || 0}
              min={-50}
              max={50}
              set={(y) => patch(c.id, { y }, 'y')}
            />
            {STICKER_BY_ID[c.icon] && (
              <div className="pair">
                <span>Tint color</span>
                <div className="row gap4">
                  <label className="color-control">
                    <input
                      type="color"
                      aria-label="Sticker color"
                      value={c.color || STICKER_BY_ID[c.icon].color || '#facc15'}
                      onChange={(e) => patch(c.id, { color: e.target.value, customColor: true }, 'stickerColor')}
                    />
                  </label>
                  {c.customColor && (
                    <Button
                      icon="RotateCcw"
                      size={13}
                      label="Reset sticker color"
                      onClick={() => patch(c.id, { customColor: false })}
                    />
                  )}
                </div>
              </div>
            )}
            <p className="note">Drag the sticker on the player to move it. Vector stickers export crisp at 4K.</p>
          </Group>
        )}
      </div>
    </section>
  );
}
