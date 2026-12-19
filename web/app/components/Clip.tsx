import type { Media } from '../lib/catalog';

export function Clip({ media, className = '', caption, vertical = false }: { media: Media; className?: string; caption?: string; vertical?: boolean }) {
  return (
    <div className={'relative overflow-hidden bg-black ' + (vertical ? 'aspect-[9/16] ' : 'aspect-video ') + className}>
      <video src={media.video} poster={media.poster} autoPlay muted loop playsInline preload="metadata" className="w-full h-full object-cover" />
      {caption ? (
        <div className="absolute bottom-3 inset-x-2 text-center pointer-events-none">
          <span className="clip-caption inline-block px-2 py-1 rounded-md bg-black/55 text-[12px] font-extrabold uppercase tracking-tight text-white">{caption}</span>
        </div>
      ) : null}
    </div>
  );
}
