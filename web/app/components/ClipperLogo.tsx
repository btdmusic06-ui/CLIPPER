type Props = { size?: number; className?: string };

/** CLIPPER lockup: the stylized C mark + a custom stroked LIPPER wordmark drawn to match the mark's weight and round terminals. */
export function ClipperLogo({ size = 22, className = '' }: Props) {
  const glyph = Math.round(size * 0.84 * 100) / 100;
  return (
    <span role="img" aria-label="CLIPPER" className={'inline-flex items-center text-white ' + className} style={{ gap: Math.max(1, size * 0.06) }}>
      <img src="/brand/clipper-mark.png" alt="" aria-hidden="true" width={size} height={size} className="block shrink-0" />
      <svg aria-hidden="true" viewBox="-1.5 -1.5 389 103" height={glyph} width={(glyph * 389) / 103} className="block shrink-0" fill="none" stroke="currentColor" strokeWidth={19} strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 8V92H52" />
        <path d="M80 8V92" />
        <path d="M108 92V8H130a23 23 0 0 1 0 46H108" />
        <path d="M185 92V8H207a23 23 0 0 1 0 46H185" />
        <path d="M306 8H262V92H306M262 50H298" />
        <path d="M330 92V8H352a23 23 0 0 1 0 46H330M354 54L378 92" />
      </svg>
    </span>
  );
}
