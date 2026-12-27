import React, { useEffect, useRef, useId, useState } from 'react';
import * as Icons from './icons';
import { clamp, rampAt } from './model';
import rawPeaks from './peaks.json';
export const Editor = React.createContext(null);
export const useStudio = () => React.useContext(Editor);
export function Icon({ name, size = 16, filled = false, ...props }) {
  const Glyph = Object.hasOwn(Icons, name) ? Icons[name] : null;
  return Glyph ? (
    <Glyph size={size} strokeWidth={1.75} fill={filled ? 'currentColor' : 'none'} aria-hidden="true" {...props} />
  ) : null;
}
export function Button({
  icon,
  label,
  children,
  active = false,
  className = '',
  size = 16,
  filled = false,
  ...props
}) {
  return (
    <button
      type="button"
      className={'button ' + (active ? 'active ' : '') + (!children ? 'icon-only ' : '') + className}
      title={label}
      aria-label={label}
      {...props}
    >
      {icon && <Icon name={icon} filled={filled} size={size} />}
      {children}
    </button>
  );
}
export function Tabs({ values, value, set, kind = '', label = 'Options' }) {
  return (
    <div className={'tabs ' + kind} aria-label={label} role="group">
      {values.map((item) => {
        const [key, name] = Array.isArray(item) ? item : [item, item];
        return (
          <button
            key={key}
            type="button"
            aria-label={key}
            aria-pressed={key === value}
            className={value === key ? 'on' : ''}
            onClick={(e) => {
              set(key);
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
export function Toggle({ label, value, set, tip, disabled = false }) {
  return (
    <div className="toggle-row">
      <span>
        {label}
        {tip && (
          <span className="info" title={tip}>
            <Icon name="CircleHelp" size={13} />
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={!!value}
        disabled={disabled}
        onClick={() => set(!value)}
      >
        <i />
      </button>
    </div>
  );
}
export function Range({ value, min = 0, max = 100, step = 1, set, label, className = '', ...rest }) {
  return (
    <input
      type="range"
      className={className}
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ '--progress': clamp(((value - min) / (max - min)) * 100, 0, 100) + '%' }}
      onChange={(e) => set(+e.currentTarget.value)}
      {...rest}
    />
  );
}
export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  set,
  unit = '',
  initial,
  icon,
  precision,
  compact = false,
}) {
  const [input, edit] = useState(null),
    digits = precision ?? (step < 0.1 ? 2 : step < 1 ? 1 : 0);
  function apply() {
    if (input !== null && input.trim() !== '' && Number.isFinite(+input)) set(clamp(+input, min, max));
    edit(null);
  }
  return (
    <div
      className={'slider-row ' + (compact ? 'compact' : '')}
      onDoubleClick={(e) => {
        if (e.target.type !== 'text' && initial !== undefined) set(initial);
      }}
    >
      <span className="slider-name">
        {icon && <Icon name={icon} size={14} />}
        {label}
      </span>
      <Range value={value} min={min} max={max} step={step} set={set} label={label} />
      <label className="number">
        <input
          aria-label={label + ' value'}
          type="text"
          inputMode="decimal"
          value={input ?? Number(value).toFixed(digits)}
          onFocus={(e) => {
            edit(e.target.value);
            e.target.select();
          }}
          onBlur={apply}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.target.blur();
            if (e.key === 'Escape') {
              edit(null);
              e.stopPropagation();
            }
          }}
        />
        {unit && <span>{unit}</span>}
      </label>
    </div>
  );
}
export function Select({ value, options, set, label, hideLabel = false, className = '', ...props }) {
  return (
    <label className={'choice ' + className}>
      {!hideLabel && <span>{label}</span>}
      <div>
        <select aria-label={label} value={value} onChange={(e) => set(e.target.value)} {...props}>
          {options.map((o) =>
            Array.isArray(o) ? (
              <option key={o[0]} value={o[0]}>
                {o[1]}
              </option>
            ) : (
              <option key={o} value={o}>
                {o}
              </option>
            ),
          )}
        </select>
        <Icon name="ChevronDown" size={13} />
      </div>
    </label>
  );
}
export function Group({ name, children, extra, reset, collapsible = false, open = true, className = '' }) {
  const [shown, toggle] = useState(open);
  return (
    <section className={'group ' + className}>
      {name && (
        <div className="group-row">
          {collapsible ? (
            <button className="group-toggle" aria-expanded={shown} onClick={() => toggle(!shown)}>
              <Icon name={shown ? 'ChevronDown' : 'ChevronRight'} size={13} />
              {name}
            </button>
          ) : (
            <h3>{name}</h3>
          )}
          <div className="row gap4">
            {extra}
            {reset && <Button icon="RotateCcw" size={14} label={'Reset ' + name} onClick={reset} />}
          </div>
        </div>
      )}
      {shown && children}
    </section>
  );
}
export function Modal({ title, close, children, className = '', block = false }) {
  const id = useId(),
    dialog = useRef();
  useEffect(() => {
    const d = dialog.current;
    if (!d.open) d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id}
      className={'modal ' + className}
      onCancel={(e) => {
        e.preventDefault();
        if (!block) close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !block) close();
      }}
    >
      <div>
        <div className="modal-head">
          <h2 id={id}>{title}</h2>
          {!block && <Button icon="X" label="Close" onClick={close} />}
        </div>
        <div className="modal-content">{children}</div>
      </div>
    </dialog>
  );
}
export function Search({ label, query, set }) {
  return (
    <div className="search">
      <Icon name="Search" size={15} />
      <input aria-label={label} placeholder={label} value={query} onChange={(e) => set(e.target.value)} />
      {query && <Button size={13} label="Clear search" icon="X" onClick={() => set('')} />}
    </div>
  );
}
export function pointerDrag(event, move, end, immediate = false) {
  event.preventDefault();
  event.stopPropagation();
  const x = event.clientX,
    y = event.clientY;
  const onmove = (e) => move(e.clientX - x, e.clientY - y, e);
  const onend = (e) => {
    window.removeEventListener('pointermove', onmove);
    window.removeEventListener('pointerup', onend);
    window.removeEventListener('pointercancel', onend);
    end?.(e);
  };
  window.addEventListener('pointermove', onmove);
  window.addEventListener('pointerup', onend);
  window.addEventListener('pointercancel', onend);
  if (immediate) onmove(event);
}
export function dragData(e, kind, value) {
  e.dataTransfer.setData('application/x-clipex', JSON.stringify({ kind, value }));
  e.dataTransfer.effectAllowed = 'copyMove';
}
export function readDrag(e) {
  try {
    return JSON.parse(e.dataTransfer.getData('application/x-clipex'));
  } catch {
    return null;
  }
}
export const useSize = (ref) => {
  const [size, resize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const m = () =>
      resize((old) =>
        el.clientWidth === old.w && el.clientHeight === old.h ? old : { w: el.clientWidth, h: el.clientHeight },
      );
    const ro = new ResizeObserver(m);
    ro.observe(el);
    m();
    return () => ro.disconnect();
  }, [ref]);
  return size;
};
export const Wave = React.memo(function Wave({ asset, c, color = '#79cfff' }) {
  const cv = useRef(),
    box = useSize(cv),
    data = asset.peaks || rawPeaks[asset.id];
  useEffect(() => {
    if (!data || !box.w || !box.h) return;
    const w = box.w,
      h = box.h,
      el = cv.current,
      ctx = el.getContext('2d');
    el.width = w * 2;
    el.height = h * 2;
    ctx.scale(2, 2);
    ctx.fillStyle = color;
    for (let i = 0; i < w; i += 2) {
      const offset = (c?.in || 0) + (i / w) * (c?.span || asset.duration);
      const idx = Math.floor((offset / asset.duration) * data.length),
        k = Math.max(1, Math.floor((data.length * 2 * (c?.span || asset.duration)) / asset.duration / w));
      let amp = 0;
      for (let j = idx; j < Math.min(data.length, idx + k); j++) amp = Math.max(amp, data[j]);
      const f = c
        ? Math.min(
            1,
            c.fadeIn ? ((i / w) * c.span) / c.speed / c.fadeIn : 1,
            c.fadeOut ? ((1 - i / w) * c.span) / c.speed / c.fadeOut : 1,
          )
        : 1;
      const bar = Math.max(1, ((amp * h) / 100) * f);
      ctx.fillRect(i, (h - bar) * 0.5, 1.3, bar);
    }
  }, [box, asset, c?.span, c?.in, c?.fadeIn, c?.fadeOut, c?.speed, data, color]);
  return <canvas aria-hidden="true" className="waveform" ref={cv} />;
});
export function Curve({
  points,
  set,
  min = 0.2,
  max = 3,
  small = false,
  color = '#ffd34e',
  grade = false,
  fill = false,
}) {
  const cv = useRef(),
    size = useSize(cv),
    [tip, show] = useState(null);
  const pad = small ? 5 : 12;
  const val = (y) => (grade ? y : y < 1 ? ((y - min) / (1 - min)) * 0.45 : 0.45 + ((y - 1) / (max - 1)) * 0.55);
  const Y = (y) => pad + (1 - (grade ? y / 100 : val(y))) * (size.h - 2 * pad);
  const X = (u) => pad + u * (size.w - 2 * pad);
  useEffect(() => {
    const el = cv.current,
      ctx = el.getContext('2d'),
      w = size.w,
      h = size.h;
    if (!w || !h) return;
    el.width = w * 2;
    el.height = h * 2;
    ctx.scale(2, 2);
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = small ? '#393a40' : '#393b41';
    ctx.setLineDash(small ? [2, 3] : [3, 4]);
    const line = (x, y, x2, y2) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    for (const n of grade ? [0, 25, 50, 75, 100] : [min, 1, max]) line(pad, Y(n), w - pad, Y(n));
    if (!small)
      for (let i = 0; i < points.length; i++) {
        const x = X(i / (points.length - 1));
        line(x, pad, x, h - pad);
      }
    ctx.setLineDash([]);
    ctx.beginPath();
    for (let i = 0; i <= w; i++) {
      const u = i / w,
        p = u * (points.length - 1),
        k = Math.min(points.length - 2, Math.floor(p));
      const q = grade ? points[k] + (points[k + 1] - points[k]) * (p - k) : rampAt(points, u);
      if (!i) ctx.moveTo(X(u), Y(q));
      else ctx.lineTo(X(u), Y(q));
    }
    ctx.lineWidth = small ? 1.55 : 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.stroke();
    if (fill && !grade) {
      ctx.lineTo(X(1), h - pad);
      ctx.lineTo(X(0), h - pad);
      ctx.closePath();
      ctx.fillStyle = color + '16';
      ctx.fill();
    }
  }, [points, size, small, color, min, max, grade, fill]);
  const yval = (y) => {
    const v = clamp(1 - (y - pad) / (size.h - 2 * pad), 0, 1);
    return grade
      ? Math.round(v * 100)
      : Math.round((v < 0.45 ? min + ((1 - min) * v) / 0.45 : 1 + ((max - 1) * (v - 0.45)) / 0.55) * 100) / 100;
  };
  return (
    <div className={'curve ' + (small ? 'mini' : '')}>
      <canvas ref={cv} aria-hidden="true" />
      {!small &&
        set &&
        points.map((q, i) => {
          const change = (n) => set(points.map((v, k) => (i === k ? clamp(n, min, max) : v)));
          return (
            <button
              key={i}
              style={{ left: X(i / (points.length - 1)), top: Y(q), '--node': color }}
              role="slider"
              aria-label={(grade ? 'Color' : 'Speed') + ' point ' + (i + 1)}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={q}
              onPointerDown={(e) => {
                const r = cv.current.getBoundingClientRect();
                show(i);
                pointerDrag(
                  e,
                  (_, __, evt) => change(yval(evt.clientY - r.top)),
                  () => show(null),
                );
              }}
              onKeyDown={(e) => {
                if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
                  e.preventDefault();
                  e.stopPropagation();
                  change(Math.round((q + (e.key === 'ArrowUp' ? 1 : -1) * (grade ? 1 : 0.1)) * 100) / 100);
                }
              }}
            >
              {tip === i && (
                <span>
                  {q}
                  {grade ? '%' : '×'}
                </span>
              )}
            </button>
          );
        })}
    </div>
  );
}
