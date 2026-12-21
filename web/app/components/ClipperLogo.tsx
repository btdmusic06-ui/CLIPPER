type Props = { size?: number; className?: string };

/** The colorful C from the CLIPPER logo, cropped to exclude the wordmark. */
export function ClipperMark({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="140 335 650 710" width={size} height={size} className="block shrink-0">
      <image href="/brand/clipper-new-logo.png" width="995" height="1580" />
    </svg>
  );
}

export function ClipperLogo({ size = 22, className = '' }: Props) {
  return (
    <span role="img" aria-label="CLIPPER" className={'inline-flex items-center gap-1.5 text-white ' + className}>
      <ClipperMark size={size} />
      <span aria-hidden="true" className="font-extrabold tracking-tight leading-none" style={{ fontSize: size * 0.8 }}>
        CLIPPER
      </span>
    </span>
  );
}
