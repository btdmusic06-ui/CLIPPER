import { ImageResponse } from 'next/og';

export const alt = 'CLIPEX — Free AI Video Clipping Studio for Windows & Web';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          backgroundColor: '#07080d',
          backgroundImage: 'linear-gradient(135deg, #0b1426 0%, #07080d 55%, #160e29 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: 'linear-gradient(135deg, #38bdf8, #8b5cf6 58%, #fb923c)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 26,
                fontWeight: 800,
                color: '#07080d',
              }}
            >
              C
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '0.06em' }}>CLIPEX</div>
          </div>
          <div
            style={{
              display: 'flex',
              padding: '10px 20px',
              borderRadius: 999,
              border: '1px solid rgba(125, 211, 252, 0.4)',
              background: 'rgba(56, 189, 248, 0.12)',
              fontSize: 20,
              fontWeight: 600,
              color: '#bae6fd',
            }}
          >
            Free Download · Windows &amp; Web
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
            }}
          >
            AI Video Clipping Studio for Windows &amp; Web.
          </div>
          <div
            style={{
              fontSize: 28,
              lineHeight: 1.38,
              color: '#cbd5e1',
            }}
          >
            Turn long footage into captioned vertical clips for Shorts, TikTok, and Reels — with
            active-speaker reframing and up to 4K export.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(255, 255, 255, 0.14)',
            paddingTop: 24,
            fontSize: 22,
            color: '#94a3b8',
          }}
        >
          <div style={{ display: 'flex', gap: 28 }}>
            <span>Faster-Whisper Captions</span>
            <span>·</span>
            <span>9:16 Active-Speaker Reframe</span>
            <span>·</span>
            <span>Local 4K MP4 &amp; FCPXML</span>
          </div>
          <div style={{ color: '#e2e8f0', fontWeight: 700 }}>clipper.chaseros.eu</div>
        </div>
      </div>
    ),
    { ...size },
  );
}
