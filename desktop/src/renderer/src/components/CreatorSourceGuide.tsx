import type { RecordingExportGuide } from '../lib/youtubeCompliance';

export function CreatorSourceGuide({ guide, onUpload, disabled }: { guide: RecordingExportGuide; onUpload: () => void; disabled?: boolean }) {
  return (
    <section aria-label={guide.sourceLabel} className="space-y-2.5 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-3 text-xs leading-relaxed text-amber-100">
      <div>
        <p className="font-semibold text-sm text-white">{guide.sourceLabel}</p>
        <p role="status">{guide.message}</p>
      </div>
      <ol className="list-decimal space-y-1 pl-4">
        {guide.steps.map(step => <li key={step}>{step}</li>)}
      </ol>
      <p className="text-[11px] text-amber-100/85">Only use footage and audio you have rights to edit. Connected publishing accounts do not authorize media downloads.</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={onUpload} disabled={disabled} className="min-h-[40px] rounded-lg bg-white px-3 py-2 font-semibold text-canvas hover:bg-zinc-200 disabled:opacity-60">Upload exported video</button>
        <a href={guide.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[40px] items-center font-semibold underline underline-offset-2">{guide.label} <span aria-hidden="true">&nbsp;&#8599;</span></a>
      </div>
    </section>
  );
}
