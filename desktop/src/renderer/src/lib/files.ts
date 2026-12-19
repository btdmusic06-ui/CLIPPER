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
    input.accept = kind === 'logo' ? 'image/png,image/webp' : kind === 'audio' ? 'audio/*' : 'video/*';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|m4v)$/i.test(file.name);
}
