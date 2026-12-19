'use client';

import { useEffect, useRef } from 'react';

const CARDS = [
  {
    kicker: '01  Clip',
    title: 'Find the windows worth keeping',
    body: 'CLIPPER imports local footage or a public URL, then ranks candidate clip windows from the transcript. ClipsAI can refine those boundaries when it is installed.',
    image: '/media/scene-0-fg.jpg',
  },
  {
    kicker: '02  Edit',
    title: 'Caption, reframe, and correct',
    body: 'The 3-pane AI Editor keeps the transcript, preview, and tools together. Correct words, switch 9:16, 1:1, or 16:9, and toggle active-speaker tracking.',
    image: '/media/scene-3-fg.jpg',
  },
  {
    kicker: '03  Brand',
    title: 'Keep the look local',
    body: 'Brand kits store caption style, hook text, and watermark settings in the local SQLite database. Nothing is uploaded to a cloud editor.',
    image: '/media/scene-1-fg.jpg',
  },
  {
    kicker: '04  Export',
    title: 'MP4, ZIP, or FCPXML',
    body: 'Download a rendered clip, a batch ZIP, or an FCPXML timeline for Premiere Pro or DaVinci Resolve. The publishing calendar stores a local plan only.',
    image: '/media/scene-4-fg.jpg',
  },
];

const POSITIONS = [
  { x: 0, y: 0 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
  { x: 0, y: -1 },
];

function Card({ card }: { card: (typeof CARDS)[number] }) {
  return (
    <article className="spatial-panel liquid-glass">
      <p className="text-[11px] tracking-[0.18em] uppercase text-white/50">{card.kicker}</p>
      <h2>{card.title}</h2>
      <p>{card.body}</p>
      <img src={card.image} alt="" />
    </article>
  );
}

export function SpatialCards() {
  const pinRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const pin = pinRef.current;
    const canvas = canvasRef.current;
    if (!pin || !canvas) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mobile = () => window.innerWidth <= 1024;

    const paint = () => {
      if (mobile()) return;
      const rect = pin.getBoundingClientRect();
      const span = Math.max(1, pin.offsetHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, -rect.top / span));
      const scaled = progress * 3;
      const index = Math.min(2, Math.floor(scaled));
      const local = reduced ? (scaled >= index + 0.5 ? 1 : 0) : scaled - index;
      const from = POSITIONS[index];
      const to = POSITIONS[index + 1];
      const x = (from.x + (to.x - from.x) * local) * window.innerWidth * 0.74;
      const y = (from.y + (to.y - from.y) * local) * window.innerHeight * 0.82;
      canvas.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };

    paint();
    window.addEventListener('scroll', paint, { passive: true });
    window.addEventListener('resize', paint);
    return () => {
      window.removeEventListener('scroll', paint);
      window.removeEventListener('resize', paint);
    };
  }, []);

  return (
    <section id="spatial" ref={pinRef} className="spatial-pin" aria-label="CLIPPER workflow cards">
      <div className="spatial-stage">
        <div className="spatial-canvas" ref={canvasRef}>
          {CARDS.map((card, index) => {
            const pos = [
              { top: 0, left: 0 },
              { top: 0, left: '74vw' },
              { top: '82vh', left: '74vw' },
              { top: '82vh', left: 0 },
            ][index];
            return (
              <div className="spatial-card" key={card.kicker} style={pos}>
                <Card card={card} />
              </div>
            );
          })}
        </div>
      </div>
      <div className="spatial-mobile">
        {CARDS.map((card) => (
          <div className="spatial-card" key={card.kicker}>
            <Card card={card} />
          </div>
        ))}
      </div>
    </section>
  );
}
