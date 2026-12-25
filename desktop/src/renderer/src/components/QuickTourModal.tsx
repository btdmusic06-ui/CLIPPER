import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Compass, Download, Film, Link2, Scissors, Upload, X } from 'lucide-react';
import { moveTourStep, QUICK_TOUR_STEPS, type TourDestination } from '../lib/quickTour';

const ICONS = {
  import: Upload,
  review: Film,
  edit: Scissors,
  export: Download,
  publish: Link2,
} as const;

export interface QuickTourModalProps {
  onClose: () => void;
  onNavigate: (destination: TourDestination) => void;
}

/** Manual, replayable guide. Native dialog provides modal keyboard/focus behavior. */
export function QuickTourModal({ onClose, onNavigate }: QuickTourModalProps) {
  const [index, setIndex] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const step = QUICK_TOUR_STEPS[index]!;
  const Icon = ICONS[step.id];
  const last = index === QUICK_TOUR_STEPS.length - 1;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previous?.isConnected && previous !== document.body) {
        previous.focus();
      } else {
        document.querySelector<HTMLElement>('[aria-label="Open navigation"]')?.focus();
      }
    };
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [index]);

  return (
    <dialog
      ref={dialogRef}
      data-testid="quick-tour-dialog"
      aria-labelledby="quick-tour-title"
      aria-describedby="quick-tour-description"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,36rem)] overflow-y-auto rounded-3xl border border-white/10 bg-layer-1 p-0 text-white shadow-2xl backdrop:bg-[#000]/65 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-orange-400/30 bg-orange-400/10 text-orange-300">
            <Compass className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="quick-tour-title" className="text-sm font-semibold">Quick tour</h2>
            <p className="text-xs text-zinc-400">Get to know CLIPEX Studio</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close quick tour"
          data-testid="quick-tour-close"
          onClick={onClose}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-300 hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-5 sm:space-y-5 sm:px-6 sm:py-5">
        <div className="flex items-center justify-between gap-3">
          <div aria-hidden="true" className="flex flex-1 items-center gap-1.5">
            {QUICK_TOUR_STEPS.map((item, position) => (
              <span key={item.id} className={`h-1.5 flex-1 rounded-full ${position <= index ? 'bg-orange-400' : 'bg-white/10'}`} />
            ))}
          </div>
          <span className="shrink-0 text-xs font-medium text-zinc-300" data-testid="quick-tour-progress">
            Step {index + 1} of {QUICK_TOUR_STEPS.length}
          </span>
        </div>

        <div className="space-y-2" data-testid="quick-tour-step">
          <h3 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold leading-tight outline-none sm:text-[28px]">{step.title}</h3>
          <p id="quick-tour-description" className="text-sm leading-relaxed text-zinc-300">{step.description}</p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-layer-2 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-orange-400/10 text-orange-300">
              <Icon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-zinc-400">Studio preview</p>
              <p className="font-semibold">{step.previewLabel}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2" aria-label="Illustrative Studio controls">
            {step.previewControls.map((label, controlIndex) => (
              <span
                key={label}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium ${controlIndex === step.previewControls.length - 1 ? 'border-orange-400/35 bg-orange-400/15 text-orange-300' : 'border-white/10 bg-layer-3 text-zinc-200'}`}
              >
                {label}
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-white/[0.07] bg-layer-2 px-3 py-3">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          <p className="text-xs leading-relaxed text-zinc-300">{step.tip}</p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(step.destination)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-layer-2 px-3 py-2 text-sm font-medium hover:bg-layer-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
        >
          {step.destinationLabel} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-5 py-4 sm:px-6">
        <button
          type="button"
          data-testid="quick-tour-skip"
          onClick={onClose}
          className="min-h-11 rounded-xl px-2 py-2 text-sm font-medium text-zinc-400 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
        >
          Skip tour
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            data-testid="quick-tour-back"
            disabled={index === 0}
            onClick={() => setIndex((value) => moveTourStep(value, -1))}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-sm font-medium hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
          </button>
          <button
            type="button"
            data-testid="quick-tour-next"
            onClick={() => last ? onClose() : setIndex((value) => moveTourStep(value, 1))}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-canvas hover:bg-zinc-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-400"
          >
            {last ? 'Finish' : 'Next'} {last ? <Check className="h-4 w-4" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </footer>
    </dialog>
  );
}
