const STEPS = [
  {
    num: '01',
    title: 'Import locally',
    body: 'Upload MP4, MOV, MKV, or WebM up to 4 GiB, or pull a public video link through yt-dlp.',
  },
  {
    num: '02',
    title: 'Score windows',
    body: 'CLIPPER ranks candidate clip windows from the transcript and refines boundaries when ClipsAI is installed.',
  },
  {
    num: '03',
    title: 'Caption & reframe',
    body: 'Render word-level karaoke captions with libass and keep the active speaker framed in 9:16, 1:1, or 16:9.',
  },
  {
    num: '04',
    title: 'Export cleanly',
    body: 'Download rendered MP4 clips, a batch ZIP, or an FCPXML timeline for Premiere Pro and DaVinci Resolve.',
  },
];

export function WorkflowSteps() {
  return (
    <div className="mt-7 grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {STEPS.map((step) => (
        <div
          key={step.num}
          className="rounded-[18px] border border-white/[0.13] bg-[#0B0B0F] p-4 flex flex-col justify-between"
        >
          <div>
            <span className="text-[11px] font-mono text-zinc-500">{step.num}</span>
            <h3 className="text-[15px] font-semibold text-white mt-1.5">{step.title}</h3>
            <p className="text-[13px] text-zinc-400 mt-1.5 leading-relaxed">{step.body}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
