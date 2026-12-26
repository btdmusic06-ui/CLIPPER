import * as React from 'react';

/** Required upload notice: YouTube API Services Terms of Service §9.1(i). */
export function YouTubePublishNotice() {
  const mobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  return (
    <p className="rounded-xl border border-white/10 bg-layer-2 p-3 text-xs leading-relaxed text-zinc-300">
      By clicking 'upload,' you certify that the content you are uploading complies with the YouTube Terms of Service (including the YouTube Community Guidelines) at{' '}
      <a href={mobile ? 'https://m.youtube.com/terms' : 'https://www.youtube.com/t/terms'} target="_blank" rel="noopener noreferrer" className="break-all underline text-sky-300">YouTube Terms of Service</a>. Please be sure not to violate others' copyright or privacy rights.
      {' '}Read the <a href="https://clipper.chaseros.eu/privacy#youtube" target="_blank" rel="noopener noreferrer" className="underline text-sky-300">CLIPEX YouTube privacy policy</a>.
    </p>
  );
}
