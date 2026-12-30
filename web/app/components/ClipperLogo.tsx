import styles from './ClipperLogo.module.css';

type Props = { size?: number; className?: string; animated?: boolean };

const NAME = 'CLIPEX';
const LOCKUP_WIDTH = 827;
const LOCKUP_HEIGHT = 201;

/** The purple split-X cropped proportionally from the approved wordmark artwork. */
export function ClipperMark({ size = 22 }: { size?: number }) {
  return (
    <img
      src="/brand/clipper-mark.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className="block shrink-0"
      style={{ width: size, height: size }}
    />
  );
}

/** Use the exact artwork rather than recreating the lettering with a web font. */
export function ClipperLogo({ size = 22, className = '', animated = false }: Props) {
  // Keep the prior compact navigation footprint while retaining the artwork aspect ratio.
  const width = Math.round(size * 4);
  const height = Math.round(width * LOCKUP_HEIGHT / LOCKUP_WIDTH);
  return (
    <span role="img" aria-label={NAME} className={'inline-flex shrink-0 items-center ' + className}>
      <img
        src="/brand/clipper-lockup.png"
        alt=""
        aria-hidden="true"
        width={width}
        height={height}
        className={'block shrink-0 object-contain ' + (animated ? styles.animated : '')}
        style={{ width, height: 'auto' }}
      />
    </span>
  );
}
