import type { Effect, ParamDef, Params, ParamValue } from './types';

const readout = (param: ParamDef, value: number): string => {
  if (param.unit) return `${Number(value.toFixed(2))}${param.unit}`;
  if ((param.step ?? 1) >= 1) return String(value);
  // Plain amounts read better as a percentage than as 0.35.
  return `${Math.round(value * 100)}%`;
};

export function ParamControls({ effect, params, onChange }: { effect: Effect; params: Params; onChange: (key: string, value: ParamValue) => void }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
      {effect.params.map((param) => {
        const id = `effect-${param.key}`;
        const value = params[param.key] ?? '';
        const label = (
          <label htmlFor={id} className="text-xs text-zinc-400">
            {param.label}
          </label>
        );
        if (param.type === 'text') {
          return (
            <div key={param.key} className="col-span-2 space-y-1.5">
              {label}
              <input
                id={id}
                value={value}
                maxLength={160}
                onChange={(event) => onChange(param.key, event.target.value)}
                className="w-full rounded-lg border border-white/10 bg-layer-2 px-3 py-2 text-sm text-white outline-none focus:border-orange-400"
              />
            </div>
          );
        }
        if (param.type === 'choice') {
          return (
            <div key={param.key} className="col-span-2 space-y-1.5">
              {label}
              <select
                id={id}
                value={value}
                onChange={(event) => onChange(param.key, event.target.value)}
                className="w-full rounded-lg border border-white/10 bg-layer-2 px-3 py-2 text-sm text-white outline-none focus:border-orange-400"
              >
                {param.options?.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </div>
          );
        }
        if (param.type === 'color') {
          return (
            <div key={param.key} className="flex items-center gap-2.5">
              <input
                id={id}
                type="color"
                value={String(value)}
                data-true-color
                onChange={(event) => onChange(param.key, event.target.value)}
                className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-transparent p-0.5"
              />
              {label}
            </div>
          );
        }
        return (
          <div key={param.key} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              {label}
              <span className="text-xs tabular-nums text-white">{readout(param, Number(value))}</span>
            </div>
            <input
              id={id}
              type="range"
              min={param.min}
              max={param.max}
              step={param.step}
              value={Number(value)}
              onChange={(event) => onChange(param.key, Number(event.target.value))}
              className="w-full"
            />
          </div>
        );
      })}
    </div>
  );
}
