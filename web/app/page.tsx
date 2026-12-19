import { EditorPreview } from './components/EditorPreview';
import { EngineStatus } from './components/EngineStatus';
import { FaqList } from './components/FaqList';
import { HeroImport } from './components/HeroImport';
import { HeroShowcase } from './components/HeroShowcase';
import { Reveal } from './components/Reveal';
import { SiteFooter } from './components/SiteFooter';
import { SiteHeader } from './components/SiteHeader';
import { StickyImportBar } from './components/StickyImportBar';
import { WorkflowSteps } from './components/WorkflowSteps';

type BentoCard = {
  kicker: string;
  title: string;
  body: string;
  image: string;
  video?: string;
  badge?: string;
  captionOverlay?: string;
  trackBox?: boolean;
};

const BENTO_FEATURES: BentoCard[] = [
  {
    kicker: '01 · Import',
    title: 'Local files or public URLs',
    body: 'Upload MP4, MOV, MKV, or WebM directly, or pull a public link through SSRF-safe yt-dlp.',
    image: '/media/sol-livestream-poster.jpg',
    video: '/media/sol-livestream.mp4',
    badge: 'Up to 4 GiB',
  },
  {
    kicker: '02 · Clip Discovery',
    title: 'Find the windows worth keeping',
    body: 'CLIPPER ranks candidate moments from the transcript and refines boundaries when ClipsAI is installed.',
    image: '/media/feat-broll-poster.jpg',
    video: '/media/feat-broll.mp4',
    badge: 'Score 94',
  },
  {
    kicker: '03 · Captions',
    title: 'Word-level animated captions',
    body: 'Faster-Whisper writes timed words and libass burns karaoke, clean, or bold presets right into the clip.',
    image: '/media/feat-dubbing-poster.jpg',
    video: '/media/feat-dubbing.mp4',
    captionOverlay: 'WORD-LEVEL CAPTIONS',
  },
  {
    kicker: '04 · Reframe',
    title: 'Active-speaker 9:16 tracking',
    body: 'InsightFace + ONNX follow the active speaker across multi-host podcasts, with OpenCV tracking as fallback.',
    image: '/media/sol-broadcast-poster.jpg',
    video: '/media/sol-broadcast.mp4',
    trackBox: true,
  },
  {
    kicker: '05 · Brand Kit',
    title: 'Keep your look consistent',
    body: 'Save caption presets, hook text, and watermark settings in your local SQLite database — zero cloud uploads.',
    image: '/media/sol-church-poster.jpg',
    video: '/media/sol-church.mp4',
    badge: 'SQLite Local',
  },
  {
    kicker: '06 · Export',
    title: 'MP4, batch ZIP, or FCPXML',
    body: 'Download finished vertical clips or export an FCPXML timeline for Premiere Pro and DaVinci Resolve.',
    image: '/media/sol-real-estate-poster.jpg',
    video: '/media/sol-real-estate.mp4',
    badge: 'clip/01.mp4',
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-black text-[#f7f7f8]">
      <SiteHeader />

      <main>
        <section className="pt-12 pb-16 px-4 sm:px-6 max-w-6xl mx-auto text-center">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-400">
            Local AI Editing &amp; Video Clipping Studio
          </p>
          <h1 className="mt-3 text-4xl sm:text-5xl md:text-[56px] font-semibold tracking-[-0.035em] leading-[1.06] text-white max-w-3xl mx-auto">
            Turn long videos into short clips, locally.
          </h1>
          <p className="mt-3.5 text-sm sm:text-[15px] text-zinc-400 max-w-lg mx-auto leading-relaxed">
            Paste a link or drop a raw take. CLIPPER transcribes, scores, captions, and reframes vertical clips on your own machine.
          </p>

          <HeroImport />
          <HeroShowcase />
        </section>


        <section className="py-12 px-4 sm:px-6 border-t border-white/[0.06]">
          <div className="max-w-5xl mx-auto">
            <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-zinc-500 text-center">
              Local Engine Architecture · Port 8000
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-white text-center">
              What goes in → What CLIPPER runs locally → What you export
            </h2>
            <div className="mt-6 grid md:grid-cols-3 gap-4">
              <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5">
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">01 · Inputs</p>
                <h3 className="mt-2 text-[16px] font-semibold text-white">Local files or public URLs</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
                  Upload MP4, MOV, MKV, or WebM up to 4 GiB default (<code className="text-zinc-200">CLIPPER_MAX_UPLOAD_MB</code>), or import clean public streams via <code className="text-zinc-200">yt-dlp</code> with SSRF protection.
                </p>
              </div>
              <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5">
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">02 · Local Engine</p>
                <h3 className="mt-2 text-[16px] font-semibold text-white">Transcribe, track, style &amp; render</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
                  Faster-Whisper word timestamps, lexical + Ollama reranking, OpenCV Haar/mouth-motion active-speaker reframe, FFmpeg <code className="text-zinc-200">afftdn</code> + −14 LUFS <code className="text-zinc-200">loudnorm</code>, and <code className="text-zinc-200">libass</code> captions.
                </p>
              </div>
              <div className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] p-5">
                <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-lime-400">03 · Deliverables</p>
                <h3 className="mt-2 text-[16px] font-semibold text-white">MP4, batch ZIP &amp; FCPXML 1.9</h3>
                <p className="mt-1.5 text-[13px] text-zinc-400 leading-relaxed">
                  Download 720p–4K MP4 revisions (NVENC or libx264), immutable SQLite history, batch ZIP archives, FCPXML timelines for Final Cut / Resolve, and local SQLite publishing plans.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-28 py-16 border-t border-white/[0.06]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <Reveal>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500">Features</p>
                  <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-2">
                    Every CLIPPER engine stays wired to the local API.
                  </h2>
                </div>
                <EngineStatus />
              </div>
            </Reveal>

            <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {BENTO_FEATURES.map((card, index) => (
                <Reveal key={card.kicker} delay={index * 0.04}>
                  <article className="rounded-[20px] border border-white/[0.08] bg-[#0e0e10] overflow-hidden h-full flex flex-col hover:border-white/[0.16] transition-colors">
                    <div className="relative aspect-[16/10] w-full bg-black overflow-hidden">
                      {card.video ? (
                        <video
                          src={card.video}
                          poster={card.image}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={card.image}
                          alt={card.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent pointer-events-none" />
                      {card.badge && (
                        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75 backdrop-blur border border-white/10 text-[10px] font-mono text-zinc-200">
                          {card.badge}
                        </span>
                      )}
                      {card.captionOverlay && (
                        <div className="absolute bottom-2.5 inset-x-0 text-center pointer-events-none">
                          <span className="px-2.5 py-1 rounded-md bg-black/65 backdrop-blur-xs text-[11px] font-extrabold tracking-tight uppercase">
                            <span className="text-lime-300">WORD-LEVEL</span>{' '}
                            <span className="text-white">CAPTIONS</span>
                          </span>
                        </div>
                      )}
                      {card.trackBox && (
                        <div className="absolute top-3 right-5 bottom-3 w-[34%] border border-lime-300/70 rounded-lg pointer-events-none">
                          <span className="absolute -top-2 left-1.5 px-1.5 py-0.5 rounded bg-lime-300 text-black text-[9px] font-mono font-bold">
                            9:16
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-4 flex-1 flex flex-col">
                      <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-500">
                        {card.kicker}
                      </span>
                      <h3 className="text-[15px] font-semibold text-white mt-1">{card.title}</h3>
                      <p className="text-[13px] text-zinc-400 mt-1.5 leading-relaxed">{card.body}</p>
                    </div>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        <section id="editor" className="scroll-mt-28 py-16 border-t border-white/[0.06]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <Reveal>
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500">AI Editor</p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-2">
                Transcript, preview, tools, and timeline.
              </h2>
            </Reveal>
            <Reveal delay={0.05}>
              <EditorPreview />
            </Reveal>
          </div>
        </section>

        <section id="workflow" className="scroll-mt-28 py-14 border-t border-white/[0.06]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            <Reveal>
              <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500">Workflow</p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-2">
                Import, score, refine, export.
              </h2>
            </Reveal>
            <WorkflowSteps />
          </div>
        </section>

        <section id="faq" className="scroll-mt-28 py-14 border-t border-white/[0.06]">
          <div className="max-w-3xl mx-auto px-4 sm:px-6">
            <Reveal>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                Questions, answered.
              </h2>
              <FaqList />
            </Reveal>
          </div>
        </section>
      </main>

      <StickyImportBar />
      <SiteFooter />
    </div>
  );
}
