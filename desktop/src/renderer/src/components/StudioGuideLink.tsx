import type { ReactNode } from 'react';
import { CENTER_NAMES, type Center } from '../lib/studioGuides';

/** Hosted Studio keeps its website links. Packaged Studio opens a local guide without navigating away. */
export function StudioGuideLink({ center, onOpen, className, children }: {
  center: Center; onOpen?: (center: Center, trigger: HTMLElement) => void; className: string; children: ReactNode;
}) {
  const name = CENTER_NAMES[center];
  return onOpen
    ? <button type="button" aria-label={name} title={name} aria-haspopup="dialog" className={className}
        onClick={e => onOpen(center, e.currentTarget)}>{children}</button>
    : <a href={'/resources/' + center + '-center'} aria-label={name} title={name} className={className}>{children}</a>;
}
