'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { HeroImport } from './HeroImport';

type Spec = { k: string; v?: string; tag?: string };
type AppScene = {
  label: string;
  title: string;
  more: string;
  href: string;
  thumb: string;
  bg: string;
  fg: string;
  colors?: string[];
  specs: Spec[];
};

const VIDEO_URL = '/media/feat-podcast-duo.mp4';
const APPS: AppScene[] = [
  {
    label: 'Clip discovery',
    title: 'Score the moment',
    more: 'Open Studio to import footage',
    href: '/studio',
    thumb: '/media/scene-0-thumb.jpg',
    bg: '/media/scene-0-bg.jpg',
    fg: '/media/scene-0-fg.jpg',
    specs: [
      { k: 'Import', v: 'MP4, MOV, MKV, WebM, or a public URL' },
      { k: 'Boundaries', v: 'CLIPPER candidate windows. ClipsAI when installed.' },
      { k: 'Cap', tag: '4 GiB DEFAULT' },
    ],
  },
  {
    label: 'Word captions',
    title: 'Timed captions',
    more: 'Caption styles in the AI Editor',
    href: '/#editor',
    thumb: '/media/scene-1-thumb.jpg',
    bg: '/media/scene-1-bg.jpg',
    fg: '/media/scene-1-fg.jpg',
    specs: [
      { k: 'Speech', v: 'Faster-Whisper when installed' },
      { k: 'Fallback', v: 'Timed transcript JSON' },
      { k: 'Styles', tag: 'KARAOKE · CLEAN · BOLD' },
    ],
  },
  {
    label: 'Speaker reframe',
    title: 'Follow the speaker',
    more: 'Reframe ratios in Studio',
    href: '/studio',
    thumb: '/media/scene-2-thumb.jpg',
    bg: '/media/scene-2-bg.jpg',
    fg: '/media/scene-2-fg.jpg',
    colors: ['#0a0a0b', '#a3e635', '#f4f4f5', '#1b1b20'],
    specs: [
      { k: 'Faces', v: 'InsightFace + ONNX when installed' },
      { k: 'Fallback', v: 'OpenCV Haar tracking' },
      { k: 'Output', tag: '9:16 · 1:1 · 16:9' },
    ],
  },
  {
    label: 'AI Editor',
    title: 'Three panes',
    more: 'Open a finished project in the editor',
    href: '/#editor',
    thumb: '/media/scene-3-thumb.jpg',
    bg: '/media/scene-3-bg.jpg',
    fg: '/media/scene-3-fg.jpg',
    specs: [
      { k: 'Layout', v: 'Transcript, preview, and tools' },
      { k: 'Edits', v: 'Correct words, toggle tracking, save revisions' },
      { k: 'Timeline', v: 'Clip windows stay on this machine' },
    ],
  },
  {
    label: 'Export',
    title: 'MP4, ZIP, FCPXML',
    more: 'Download from a finished project',
    href: '/download',
    thumb: '/media/scene-4-thumb.jpg',
    bg: '/media/scene-4-bg.jpg',
    fg: '/media/scene-4-fg.jpg',
    specs: [
      { k: 'Video', v: 'Rendered MP4 clips and a batch ZIP' },
      { k: 'Timeline', v: 'FCPXML for Premiere Pro or DaVinci Resolve' },
      { k: 'Runtime', tag: 'LOCAL FASTAPI ENGINE' },
    ],
  },
];

const HERO_VH = 4.4;
const FADE_VH = 1.0;
const STEP_VH = 1.0;
const MOBILE_BP = 900;
const STEPS = APPS.length - 1;

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}
function range(v: number, a: number, b: number) {
  return clamp((v - a) / (b - a), 0, 1);
}

export function ScrollTour() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const video = root.querySelector<HTMLVideoElement>('#heroVideo');
    const heroLayer = root.querySelector<HTMLElement>('#heroLayer');
    const appsLayer = root.querySelector<HTMLElement>('#appsLayer');
    const stage = root.querySelector<HTMLElement>('#stage');
    const track = root.querySelector<HTMLElement>('.track');
    const menu = root.querySelector<HTMLElement>('#menu');
    const card = root.querySelector<HTMLElement>('#card');
    const more = root.querySelector<HTMLAnchorElement>('#more');
    const btnFull = root.querySelector<HTMLButtonElement>('#btnFull');
    const btnOverview = root.querySelector<HTMLButtonElement>('#btnOverview');
    const boot = root.querySelector<HTMLElement>('#boot');
    const bootBar = root.querySelector<HTMLElement>('#bootBar');
    const bootPct = root.querySelector<HTMLElement>('#bootPct');
    const scenes = Array.from(root.querySelectorAll<HTMLElement>('.scene'));
    if (!video || !heroLayer || !appsLayer || !stage || !track || !menu || !card || !more || !btnFull || !btnOverview || !boot || !bootBar || !bootPct) {
      return;
    }

    let heroTarget = 0;
    let seekAt = 0;
    let dur = 6;
    let ready = false;
    let raf = 0;
    let index = -1;
    let wheelLock = false;
    let vh = window.innerHeight;
    let lastW = window.innerWidth;
    let heroLen = 0;
    let fadeLen = 0;
    let appsLen = 0;
    let appsStart = 0;
    let lastFade = -1;
    let lastOnApps: boolean | null = null;
    let lastPast: boolean | null = null;
    let started = false;
    let attached = false;
    let objectUrl = '';
    const opts: HTMLButtonElement[] = [];

    const layout = (force: boolean) => {
      const h = Math.max(1, window.innerHeight);
      if (!force && window.innerWidth === lastW && Math.abs(h - vh) < 120) return;
      vh = h;
      lastW = window.innerWidth;
      document.documentElement.style.setProperty('--vh', `${h}px`);
      heroLen = HERO_VH * vh;
      fadeLen = FADE_VH * vh;
      appsLen = STEP_VH * STEPS * vh;
      appsStart = heroLen + fadeLen;
      track.style.height = `${appsStart + appsLen + vh}px`;
    };

    const setBootProgress = (fraction: number) => {
      bootBar.style.transform = `scaleX(${fraction})`;
      bootPct.textContent = `LOADING ${Math.round(fraction * 100)}%`;
    };

    const renderCard = (i: number) => {
      const item = APPS[i];
      const specs = item.specs
        .map((spec) => `<div class="spec"><b></b><div><small>${spec.k}</small>${spec.tag ? `<span class="tag">${spec.tag}</span>` : `<span>${spec.v ?? ''}</span>`}</div></div>`)
        .join('');
      const colors = item.colors
        ? `<div class="spec"><b></b><div><small>Output frames</small><div class="swatches">${item.colors.map((color) => `<i style="background:${color}"></i>`).join('')}</div></div></div>`
        : '';
      card.innerHTML = `<h2>${item.title}</h2>${specs}${colors}`;
      more.textContent = item.more;
      more.setAttribute('href', item.href);
    };

    const setIndex = (i: number, fromScroll: boolean) => {
      if (!Number.isFinite(i)) return;
      const next = clamp(i, 0, STEPS);
      if (next !== index) {
        index = next;
        scenes.forEach((scene, sceneIndex) => scene.classList.toggle('is-on', sceneIndex === index));
        opts.forEach((opt, optIndex) => opt.classList.toggle('is-on', optIndex === index));
        renderCard(index);
        if (window.innerWidth <= MOBILE_BP) {
          const active = opts[index];
          if (active) {
            const a = active.getBoundingClientRect();
            const m = menu.getBoundingClientRect();
            menu.scrollBy({ left: a.left + a.width / 2 - (m.left + m.width / 2), behavior: reduced ? 'auto' : 'smooth' });
          }
        }
      }
      if (!fromScroll) {
        window.scrollTo({ top: appsStart + (index / STEPS) * appsLen, behavior: reduced ? 'auto' : 'smooth' });
      }
    };

    const paintUI = () => {
      const y = window.scrollY || window.pageYOffset;
      const fadeP = range(y, heroLen, appsStart);
      if (fadeP !== lastFade) {
        lastFade = fadeP;
        heroLayer.style.opacity = String(1 - fadeP);
        appsLayer.style.opacity = String(fadeP);
        heroLayer.style.visibility = fadeP === 1 ? 'hidden' : 'visible';
        appsLayer.style.visibility = fadeP === 0 ? 'hidden' : 'visible';
      }
      setIndex(Math.round(range(y, appsStart, appsStart + appsLen) * STEPS), true);
      const onApps = fadeP > 0.5;
      if (onApps !== lastOnApps) {
        lastOnApps = onApps;
        btnFull.classList.toggle('is-on', !onApps);
        btnOverview.classList.toggle('is-on', onApps);
      }
      const past = y >= appsStart + appsLen - 2;
      if (past !== lastPast) {
        lastPast = past;
        stage.classList.toggle('is-past', past);
      }
    };

    const frame = () => {
      if (ready && dur && !reduced) {
        const gap = heroTarget * dur - seekAt;
        if (Math.abs(gap) > 0.0008) {
          seekAt += gap * 0.115;
          if (video.readyState >= 2 && !video.seeking) {
            try {
              video.currentTime = seekAt;
            } catch {
              /* ignore seek races */
            }
          }
        }
      }
      paintUI();
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (started) return;
      started = true;
      ready = true;
      boot.classList.add('done');
      heroTarget = clamp((window.scrollY || 0) / Math.max(1, heroLen), 0, 1);
      seekAt = heroTarget * dur;
      if (reduced) {
        try {
          video.currentTime = 0;
        } catch {
          /* ignore */
        }
      }
      renderCard(0);
      paintUI();
    };

    const attach = (src: string) => {
      if (attached) return;
      attached = true;
      video.addEventListener('loadedmetadata', () => {
        dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 6;
        video.pause();
        heroTarget = clamp((window.scrollY || 0) / Math.max(1, heroLen), 0, 1);
        seekAt = heroTarget * dur;
        try {
          video.currentTime = seekAt;
        } catch {
          /* ignore */
        }
      });
      video.addEventListener('loadeddata', start);
      video.addEventListener('canplaythrough', start);
      video.addEventListener('error', start);
      video.src = src;
      video.load();
      window.setTimeout(start, 12000);
    };

    const preload = () => {
      if (reduced) {
        setBootProgress(1);
        attach(VIDEO_URL);
        start();
        return;
      }
      const ctrl = 'AbortController' in window ? new AbortController() : null;
      const bail = window.setTimeout(() => {
        if (attached) return;
        ctrl?.abort();
        setBootProgress(1);
        attach(VIDEO_URL);
      }, 15000);
      fetch(VIDEO_URL, ctrl ? { signal: ctrl.signal } : undefined)
        .then(async (res) => {
          if (!res.ok || !res.body) throw new Error('video fetch failed');
          const total = Number(res.headers.get('content-length') || 0);
          const reader = res.body.getReader();
          const chunks: BlobPart[] = [];
          let got = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              got += value.byteLength;
              setBootProgress(total ? got / total : Math.min(got / 6.5e6, 0.95));
            }
          }
          return new Blob(chunks, { type: 'video/mp4' });
        })
        .then((blob) => {
          window.clearTimeout(bail);
          setBootProgress(1);
          objectUrl = URL.createObjectURL(blob);
          attach(objectUrl);
        })
        .catch(() => {
          window.clearTimeout(bail);
          setBootProgress(1);
          attach(VIDEO_URL);
        });
    };

    const unlock = () => {
      const play = video.play();
      if (play && typeof play.then === 'function') play.then(() => video.pause()).catch(() => undefined);
      else video.pause();
    };

    menu.replaceChildren();
    APPS.forEach((item, itemIndex) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = itemIndex === 0 ? 'opt is-on' : 'opt';
      button.innerHTML = `${item.label}<img alt="" src="${item.thumb}">`;
      button.addEventListener('click', () => setIndex(itemIndex, false));
      menu.appendChild(button);
      opts.push(button);
    });

    const onScroll = () => {
      heroTarget = clamp((window.scrollY || 0) / Math.max(1, heroLen), 0, 1);
    };
    const onResize = () => {
      layout(false);
      onScroll();
    };
    const onOrient = () => {
      layout(true);
      onScroll();
    };
    const inAppsZone = () => {
      const y = window.scrollY || window.pageYOffset;
      return y >= appsStart - 1 && y <= appsStart + appsLen + 1;
    };
    const onWheel = (event: WheelEvent) => {
      if (reduced || !inAppsZone() || wheelLock) return;
      const down = event.deltaY > 0;
      if ((down && index >= STEPS) || (!down && index <= 0)) return;
      event.preventDefault();
      wheelLock = true;
      setIndex(index + (down ? 1 : -1), false);
      window.setTimeout(() => {
        wheelLock = false;
      }, 620);
    };
    let touchX = 0;
    let touchY = 0;
    const onTouchStart = (event: TouchEvent) => {
      touchX = event.changedTouches[0]?.clientX ?? 0;
      touchY = event.changedTouches[0]?.clientY ?? 0;
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (reduced) return;
      const endX = event.changedTouches[0]?.clientX ?? 0;
      const endY = event.changedTouches[0]?.clientY ?? 0;
      const dy = touchY - endY;
      const dx = Math.abs(touchX - endX);
      if (Math.abs(dy) < 40 || dx > 60 || !inAppsZone()) return;
      if ((dy > 0 && index >= STEPS) || (dy < 0 && index <= 0)) return;
      setIndex(index + (dy > 0 ? 1 : -1), false);
    };
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else raf = requestAnimationFrame(frame);
    };

      video.pause();
      video.muted = true;
      video.setAttribute('webkit-playsinline', 'true');
      video.setAttribute('playsinline', 'true');
    layout(true);
    renderCard(0);
    paintUI();
    preload();
    raf = requestAnimationFrame(frame);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onOrient);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    (['touchstart', 'pointerdown', 'wheel', 'keydown'] as const).forEach((eventName) => {
      window.addEventListener(eventName, unlock, { once: true, passive: true });
    });
    btnFull.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }));
    btnOverview.addEventListener('click', () => window.scrollTo({ top: appsStart, behavior: reduced ? 'auto' : 'smooth' }));

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrient);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('visibilitychange', onVisibility);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, []);

  return (
    <div ref={rootRef}>
      <div className="boot" id="boot">
        <div className="bar"><i id="bootBar" /></div>
        <p id="bootPct">LOADING 0%</p>
      </div>

      <div className="nav-wrap">
        <nav className="nav" aria-label="CLIPPER">
          <Link className="logo" href="/" aria-label="CLIPPER" style={{ gap: 2 }}>
            <img src="/brand/clipper-mark.png" alt="" aria-hidden="true" width={22} height={22} />
            <span aria-hidden="true">LIPPER</span>
          </Link>
          <div className="seg">
            <button type="button" id="btnFull" className="is-on">Full mode</button>
            <button type="button" id="btnOverview">Explore</button>
          </div>
          <div className="nav-actions">
            <Link className="signin-link" href="/studio?auth=signin">Sign in</Link>
            <Link className="signin-link" href="/studio?auth=signup">Sign up</Link>
            <Link className="studio-cta" href="/studio">Open Studio</Link>
          </div>
        </nav>
      </div>

      <div className="stage" id="stage">
        <section className="layer hero" id="heroLayer" style={{ opacity: 1 }}>
          <div className="hero-copy">
            <h1>Turn long footage into captioned vertical clips</h1>
            <div className="hero-dock">
              <HeroImport />
            </div>
          </div>
          <div className="hero-media">
            <video
              id="heroVideo"
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              poster="/media/clipper-hero-poster.jpg"
            />
          </div>
        </section>

        <section className="layer apps" id="appsLayer">
          {APPS.map((item, index) => (
            <div className={index === 0 ? 'scene is-on' : 'scene'} data-i={index} key={item.label}>
              <img className="bg" alt="" src={item.bg} />
              <img className="fg" alt="" src={item.fg} />
            </div>
          ))}
          <div className="apps-ui">
            <div className="menu" id="menu" />
            <div className="hotspot" aria-hidden="true"><i /></div>
            <article className="card" id="card" />
          </div>
          <a className="more" id="more" href="/studio">Open Studio to import footage</a>
        </section>
      </div>

      <div className="track" id="hero" />
    </div>
  );
}
