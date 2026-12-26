/** Historical import path: no scraped search controls or network actions. */
export function VideoSearch(_props: { onPick: (url: string) => void }) {
  return (
    <p className="rounded-xl border border-white/10 p-3 text-xs leading-relaxed text-zinc-300">
      Video-page search is not supported. Upload a video file you own or import an authorized direct video-file URL.
    </p>
  );
}
