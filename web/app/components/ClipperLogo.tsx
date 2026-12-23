import type { CSSProperties } from 'react';
import styles from './ClipperLogo.module.css';

type Props = { size?: number; className?: string; animated?: boolean };

const NAME = 'CLIPEX';

/** The colorful C from the CLIPEX logo, cropped to exclude the wordmark. */
export function ClipperMark({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="140 335 650 710" width={size} height={size} className="block shrink-0">
      <image href="/brand/clipper-new-logo.png" width="995" height="1580" />
    </svg>
  );
}

function Letters() {
  return (
    <>
      {NAME.split('').map((ch, i) => (
        <span key={i} className={styles.letter} style={{ '--i': i } as CSSProperties}>
          {ch}
        </span>
      ))}
    </>
  );
}

/** `animated` plays the load-in, a cut through the name every 8 s, and a hover state (see ClipperLogo.module.css). */
export function ClipperLogo({ size = 22, className = '', animated = false }: Props) {
  const fontSize = size * 0.8;
  if (!animated) {
    return (
      <span role="img" aria-label={NAME} className={'inline-flex items-center gap-1.5 text-white ' + className}>
        <ClipperMark size={size} />
        <span aria-hidden="true" className="font-extrabold tracking-tight leading-none" style={{ fontSize }}>
          {NAME}
        </span>
      </span>
    );
  }
  return (
    <span role="img" aria-label={NAME} className={`${styles.logo} inline-flex items-center gap-1.5 text-white ${className}`}>
      <span className={styles.mark}>
        <span className={styles.reel}>
          <ClipperMark size={size} />
        </span>
      </span>
      <span aria-hidden="true" className={`${styles.word} font-extrabold tracking-tight leading-none`} style={{ fontSize }}>
        <span className={`${styles.half} ${styles.top}`}>
          <Letters />
        </span>
        <span className={`${styles.half} ${styles.bottom}`}>
          <Letters />
        </span>
        <span className={styles.slash} />
      </span>
    </span>
  );
}
