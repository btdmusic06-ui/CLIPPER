export async function pickLocalFile(kind: 'video' | 'logo' | 'audio' | 'media'): Promise<File | null> {
  if (window.clipper) {
    const picked = kind === 'video' ? await window.clipper.pickVideo() : await window.clipper.pickFile(kind);
    if (!picked) return null;
    const data = await window.clipper.readPickedFile(picked.path);
    const source = data.bytes instanceof Uint8Array ? data.bytes : new Uint8Array(data.bytes as ArrayBuffer);
    const bytes = new Uint8Array(source.byteLength);
    bytes.set(source);
    return new File([bytes], data.name, { type: data.mime });
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept =
      kind === 'logo'
        ? 'image/png,image/webp,image/jpeg,image/*'
        : kind === 'audio'
          ? 'audio/*,.mp3,.wav,.m4a,.aac'
          : kind === 'media'
            ? 'video/*,image/*,.mp4,.mov,.m4v,.mkv,.webm'
            : 'video/*,.mp4,.mov,.m4v,.mkv,.webm';
    // Attach to DOM so iOS Safari / PWA reliably fires change & cancel events
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    input.style.opacity = '0';
    input.style.pointerEvents = 'none';
    document.body.appendChild(input);

    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onWindowFocus);
      if (input.parentNode) input.parentNode.removeChild(input);
      resolve(file);
    };

    const onWindowFocus = () => {
      // iOS Safari may not fire cancel; resolve null shortly after returning if no file was chosen
      window.setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish(null);
        }
      }, 600);
    };

    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => finish(null), { once: true });
    window.addEventListener('focus', onWindowFocus, { once: true });
    input.click();
  });
}

export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|m4v)$/i.test(file.name);
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod|Android/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua));
}

function triggerIosSafeBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
    URL.revokeObjectURL(url);
  }, 60_000);
}

/**
 * Saves or shares a rendered video Blob.
 * On iPhone / mobile Safari where Web Share API supports files, opens the native
 * Share Sheet ("Save Video" straight to Photos / AirDrop / Reels / TikTok).
 * Falls back cleanly to an iOS-safe file download on desktop or unsupported browsers.
 */
export async function shareOrSaveVideoBlob(
  blob: Blob,
  filename: string,
  title = 'CLIPPER Video',
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (isMobileDevice() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: blob.type || 'video/mp4' });
      const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to standard download if share sheet fails
    }
  }
  triggerIosSafeBlobDownload(blob, filename);
  return 'downloaded';
}

/**
 * Fetches a same-origin media URL and saves/shares it with native iOS Share Sheet support.
 */
export async function shareOrSaveMediaUrl(
  url: string,
  filename: string,
  title = 'CLIPPER Video',
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (isMobileDevice() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const res = await fetch(url, { credentials: 'include' });
      if (res.ok) {
        const blob = await res.blob();
        return await shareOrSaveVideoBlob(blob, filename, title);
      }
    } catch {
      // Fall back to direct anchor download below
    }
  }
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
  }, 1000);
  return 'downloaded';
}
