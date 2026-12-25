/** Explicitly release browser media requests and decoder resources before navigation. */
export function releaseVideoElement(video: Pick<HTMLMediaElement, 'pause' | 'removeAttribute' | 'load' | 'hasAttribute'>): void {
  video.pause();
  if (video.hasAttribute('src')) {
    video.removeAttribute('src');
    video.load();
  }
}
