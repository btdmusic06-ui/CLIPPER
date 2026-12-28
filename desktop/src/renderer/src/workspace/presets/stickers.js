// Original crisp vector Canvas 2D stickers. Extra catalog lives in lib/studio-presets.
// Scales razor-sharp at 2K and 4K export with zero external URLs and zero raw HTML/SVG strings.

import { STICKER_EXTRAS } from '../../lib/studio-presets/stickers.extra.js';
import { STICKER_WAVE2 } from '../../lib/studio-presets/stickers.wave2.js';

const STICKER_BASE = [
  // --- 1. Social & Engagement (12) ---
  { id: 'like-badge', name: 'Like', cat: 'Social & Engagement', kind: 'pill', label: 'LIKE', bg: '#ff2e63', fg: '#ffffff', icon: 'heart' },
  { id: 'share-pill', name: 'Share', cat: 'Social & Engagement', kind: 'pill', label: 'SHARE', bg: '#2563eb', fg: '#ffffff', icon: 'arrow' },
  { id: 'follow-pill', name: 'Follow', cat: 'Social & Engagement', kind: 'pill', label: '+ FOLLOW', bg: '#2cdad2', fg: '#062022' },
  { id: 'subscribe-pill', name: 'Subscribe', cat: 'Social & Engagement', kind: 'pill', label: 'SUBSCRIBE', bg: '#dc2626', fg: '#ffffff', icon: 'play' },
  { id: 'comment-pill', name: 'Comment', cat: 'Social & Engagement', kind: 'pill', label: 'COMMENT', bg: '#7c3aed', fg: '#ffffff', icon: 'dots' },
  { id: 'link-in-bio', name: 'Link in Bio', cat: 'Social & Engagement', kind: 'pill', label: 'LINK IN BIO', bg: '#111827', fg: '#facc15', border: '#facc15' },
  { id: 'sound-on', name: 'Sound On', cat: 'Social & Engagement', kind: 'pill', label: 'SOUND ON', bg: '#0f172a', fg: '#38bdf8', border: '#38bdf8', icon: 'wave' },
  { id: 'new-tag', name: 'NEW', cat: 'Social & Engagement', kind: 'pill', label: 'NEW', bg: '#22c55e', fg: '#052e16' },
  { id: 'hot-badge', name: 'HOT', cat: 'Social & Engagement', kind: 'pill', label: 'HOT', bg: '#f97316', fg: '#ffffff', icon: 'flame' },
  { id: 'live-pill', name: 'LIVE', cat: 'Social & Engagement', kind: 'pill', label: 'LIVE', bg: '#e11d48', fg: '#ffffff', icon: 'dot' },
  { id: 'verified-check', name: 'Verified Check', cat: 'Social & Engagement', kind: 'seal', bg: '#38bdf8', fg: '#ffffff' },
  { id: 'save-this', name: 'Save This', cat: 'Social & Engagement', kind: 'pill', label: 'SAVE THIS', bg: '#facc15', fg: '#111827' },

  // --- 2. Reactions & Badges (10) ---
  { id: 'pov-badge', name: 'POV', cat: 'Reactions & Badges', kind: 'tag', label: 'POV:', bg: '#ffffff', fg: '#0f172a' },
  { id: 'wait-for-it', name: 'Wait For It', cat: 'Reactions & Badges', kind: 'tag', label: 'WAIT FOR IT', bg: '#ffed68', fg: '#111827' },
  { id: 'part-two', name: 'Part 2', cat: 'Reactions & Badges', kind: 'tag', label: 'PART 2', bg: '#ec4899', fg: '#ffffff' },
  { id: 'pro-tip', name: 'Pro Tip', cat: 'Reactions & Badges', kind: 'tag', label: 'PRO TIP', bg: '#14b8a6', fg: '#042f2e' },
  { id: 'fact-stamp', name: 'Fact Stamp', cat: 'Reactions & Badges', kind: 'stamp', label: '100% REAL', color: '#22c55e' },
  { id: 'top-secret', name: 'Secret Stamp', cat: 'Reactions & Badges', kind: 'stamp', label: 'EXCLUSIVE', color: '#ef4444' },
  { id: 'five-stars', name: '5 Stars', cat: 'Reactions & Badges', kind: 'stars5', color: '#facc15' },
  { id: 'number-one', name: '#1 Badge', cat: 'Reactions & Badges', kind: 'ribbon', label: '#1', bg: '#f59e0b', fg: '#111827' },
  { id: 'hundred-badge', name: '100 Score', cat: 'Reactions & Badges', kind: 'hundred', color: '#ef4444' },
  { id: 'smile-face', name: 'Happy Smile', cat: 'Reactions & Badges', kind: 'smiley', bg: '#facc15', fg: '#18181b' },

  // --- 3. Arrows & Pointers (10) ---
  { id: 'arrow-right', name: 'Arrow Right', cat: 'Arrows & Pointers', kind: 'arrow', dir: 0, color: '#2cdad2' },
  { id: 'arrow-left', name: 'Arrow Left', cat: 'Arrows & Pointers', kind: 'arrow', dir: 180, color: '#fb7185' },
  { id: 'arrow-up', name: 'Arrow Up', cat: 'Arrows & Pointers', kind: 'arrow', dir: -90, color: '#4ade80' },
  { id: 'arrow-down', name: 'Arrow Down', cat: 'Arrows & Pointers', kind: 'arrow', dir: 90, color: '#facc15' },
  { id: 'arrow-diag', name: 'Arrow Diagonal', cat: 'Arrows & Pointers', kind: 'arrow', dir: -45, color: '#38bdf8' },
  { id: 'arrow-curve', name: 'Curved Pointer', cat: 'Arrows & Pointers', kind: 'curveArrow', color: '#ffea54' },
  { id: 'arrow-double', name: 'Double Chevron', cat: 'Arrows & Pointers', kind: 'chevrons', color: '#a855f7' },
  { id: 'circle-callout', name: 'Hand Circle', cat: 'Arrows & Pointers', kind: 'calloutCircle', color: '#ff3b5c' },
  { id: 'underline-brush', name: 'Brush Underline', cat: 'Arrows & Pointers', kind: 'underline', color: '#2cdad2' },
  { id: 'target-pin', name: 'Target Reticle', cat: 'Arrows & Pointers', kind: 'target', color: '#ef4444' },

  // --- 4. Shapes & Bursts (10) ---
  { id: 'star-gold', name: 'Gold Star', cat: 'Shapes & Bursts', kind: 'star', points: 5, color: '#facc15' },
  { id: 'star-burst', name: 'Starburst', cat: 'Shapes & Bursts', kind: 'star', points: 10, color: '#f97316' },
  { id: 'heart-red', name: 'Red Heart', cat: 'Shapes & Bursts', kind: 'heart', color: '#ff3366' },
  { id: 'heart-neon', name: 'Neon Heart', cat: 'Shapes & Bursts', kind: 'heartOutline', color: '#ff4fd8' },
  { id: 'frame-neon', name: 'Neon Frame', cat: 'Shapes & Bursts', kind: 'frame', color: '#00f5ff' },
  { id: 'frame-polaroid', name: 'Polaroid Frame', cat: 'Shapes & Bursts', kind: 'polaroid', color: '#f8fafc' },
  { id: 'ring-gradient', name: 'Gradient Ring', cat: 'Shapes & Bursts', kind: 'ring', color: '#2cdad2', accent: '#a855f7' },
  { id: 'hexagon-glow', name: 'Tech Hexagon', cat: 'Shapes & Bursts', kind: 'poly', sides: 6, color: '#38bdf8' },
  { id: 'diamond-gem', name: 'Diamond Gem', cat: 'Shapes & Bursts', kind: 'diamond', color: '#60a5fa' },
  { id: 'crown-gold', name: 'Royal Crown', cat: 'Shapes & Bursts', kind: 'crown', color: '#facc15' },

  // --- 5. Sparkles & Energy (10) ---
  { id: 'sparkle-4pt', name: 'Sparkle Star', cat: 'Sparkles & Energy', kind: 'sparkle', color: '#fff3a8' },
  { id: 'sparkle-burst', name: 'Sparkle Cluster', cat: 'Sparkles & Energy', kind: 'sparkleCluster', color: '#fde047' },
  { id: 'fire-flame', name: 'Fire Flame', cat: 'Sparkles & Energy', kind: 'flame', color: '#ff5e1a', accent: '#ffe066' },
  { id: 'bolt-flash', name: 'Lightning Bolt', cat: 'Sparkles & Energy', kind: 'bolt', color: '#facc15' },
  { id: 'energy-rings', name: 'Shockwave', cat: 'Sparkles & Energy', kind: 'shockwave', color: '#00f5d4' },
  { id: 'sun-rays', name: 'Sunburst', cat: 'Sparkles & Energy', kind: 'sun', color: '#fbbf24' },
  { id: 'moon-crescent', name: 'Crescent Moon', cat: 'Sparkles & Energy', kind: 'moon', color: '#e9d5ff' },
  { id: 'cloud-soft', name: 'Cloud', cat: 'Sparkles & Energy', kind: 'cloud', color: '#e2e8f0' },
  { id: 'rain-drops', name: 'Rain Cloud', cat: 'Sparkles & Energy', kind: 'rainCloud', color: '#7dd3fc' },
  { id: 'party-popper', name: 'Party Burst', cat: 'Sparkles & Energy', kind: 'party', color: '#f472b6', accent: '#facc15' },

  // --- 6. Camera & HUD (10) ---
  { id: 'rec-dot', name: 'REC Indicator', cat: 'Camera & HUD', kind: 'rec', color: '#ef4444' },
  { id: 'battery-full', name: 'Battery HUD', cat: 'Camera & HUD', kind: 'battery', level: 0.85, color: '#4ade80' },
  { id: 'battery-low', name: 'Low Battery', cat: 'Camera & HUD', kind: 'battery', level: 0.2, color: '#ef4444' },
  { id: 'viewfinder', name: 'Viewfinder', cat: 'Camera & HUD', kind: 'viewfinder', color: '#ffffff' },
  { id: 'timecode-tag', name: 'Timecode 4K', cat: 'Camera & HUD', kind: 'hudTag', label: '4K · 60FPS', color: '#2cdad2' },
  { id: 'play-hud', name: 'PLAY Tape', cat: 'Camera & HUD', kind: 'hudTag', label: 'PLAY ▶', color: '#facc15' },
  { id: 'focus-box', name: 'AF Lock Box', cat: 'Camera & HUD', kind: 'afBox', color: '#22c55e' },
  { id: 'signal-bars', name: 'Signal Bars', cat: 'Camera & HUD', kind: 'signal', color: '#38bdf8' },
  { id: 'aperture-iris', name: 'Camera Lens', cat: 'Camera & HUD', kind: 'lens', color: '#e2e8f0' },
  { id: 'clapperboard', name: 'Film Slate', cat: 'Camera & HUD', kind: 'slate', color: '#f8fafc' },

  // --- 7. Speech & Comic (10) ---
  { id: 'bubble-round', name: 'Speech Bubble', cat: 'Speech & Comic', kind: 'bubble', label: 'HEY!', bg: '#ffffff', fg: '#111827' },
  { id: 'bubble-wow', name: 'WOW Bubble', cat: 'Speech & Comic', kind: 'comicBurst', label: 'WOW!', bg: '#facc15', fg: '#111827' },
  { id: 'bubble-boom', name: 'BOOM Burst', cat: 'Speech & Comic', kind: 'comicBurst', label: 'BOOM!', bg: '#ef4444', fg: '#ffffff' },
  { id: 'bubble-omg', name: 'OMG Burst', cat: 'Speech & Comic', kind: 'comicBurst', label: 'OMG!', bg: '#ec4899', fg: '#ffffff' },
  { id: 'bubble-lol', name: 'LOL Bubble', cat: 'Speech & Comic', kind: 'bubble', label: 'LOL', bg: '#38bdf8', fg: '#0f172a' },
  { id: 'bubble-yes', name: 'YES! Burst', cat: 'Speech & Comic', kind: 'comicBurst', label: 'YES!', bg: '#22c55e', fg: '#052e16' },
  { id: 'bubble-question', name: 'Question ???', cat: 'Speech & Comic', kind: 'bubble', label: '???', bg: '#a855f7', fg: '#ffffff' },
  { id: 'bubble-thought', name: 'Thought Cloud', cat: 'Speech & Comic', kind: 'thought', label: 'HMM...', bg: '#f8fafc', fg: '#1e293b' },
  { id: 'callout-quote', name: 'Quote Mark', cat: 'Speech & Comic', kind: 'quote', color: '#2cdad2' },
  { id: 'exclamation-bang', name: 'Alert Bang', cat: 'Speech & Comic', kind: 'bang', color: '#ff3b5c' },

  // --- 8. Music & Podcast (8) ---
  { id: 'music-bars', name: 'Audio Bars', cat: 'Music & Podcast', kind: 'eqBars', color: '#2cdad2' },
  { id: 'podcast-mic', name: 'Studio Mic', cat: 'Music & Podcast', kind: 'mic', color: '#f472b6' },
  { id: 'headphones-pro', name: 'Headphones', cat: 'Music & Podcast', kind: 'headphones', color: '#38bdf8' },
  { id: 'vinyl-disc', name: 'Vinyl Record', cat: 'Music & Podcast', kind: 'vinyl', color: '#f59e0b' },
  { id: 'music-note', name: 'Music Note', cat: 'Music & Podcast', kind: 'note', color: '#c084fc' },
  { id: 'play-circle', name: 'Play Button', cat: 'Music & Podcast', kind: 'playCircle', color: '#ff3b5c' },
  { id: 'wave-pulse', name: 'Sound Wave', cat: 'Music & Podcast', kind: 'waveLine', color: '#4ade80' },
  { id: 'on-air-sign', name: 'ON AIR Sign', cat: 'Music & Podcast', kind: 'pill', label: 'ON AIR', bg: '#ef4444', fg: '#ffffff', icon: 'dot' },

  // --- 9. Gaming & Tech (8) ---
  { id: 'gamepad-icon', name: 'Gamepad', cat: 'Gaming & Tech', kind: 'gamepad', color: '#a855f7' },
  { id: 'trophy-gold', name: 'Gold Trophy', cat: 'Gaming & Tech', kind: 'trophy', color: '#facc15' },
  { id: 'gg-badge', name: 'GG Badge', cat: 'Gaming & Tech', kind: 'pill', label: 'GG EZ', bg: '#7c3aed', fg: '#fde047', border: '#fde047' },
  { id: 'level-up', name: 'Level Up', cat: 'Gaming & Tech', kind: 'tag', label: 'LVL UP ▲', bg: '#22c55e', fg: '#052e16' },
  { id: 'code-brackets', name: 'Code Tag', cat: 'Gaming & Tech', kind: 'code', color: '#38bdf8' },
  { id: 'rocket-ship', name: 'Rocket Launch', cat: 'Gaming & Tech', kind: 'rocket', color: '#f97316' },
  { id: 'ai-chip', name: 'Tech Chip', cat: 'Gaming & Tech', kind: 'chip', color: '#2cdad2' },
  { id: 'cursor-click', name: 'Click Cursor', cat: 'Gaming & Tech', kind: 'cursor', color: '#ffffff' },

  // --- 10. Lifestyle & Travel (8) ---
  { id: 'pin-drop', name: 'Location Pin', cat: 'Lifestyle & Travel', kind: 'pin', color: '#ff3b5c' },
  { id: 'airplane-stamp', name: 'Flight Icon', cat: 'Lifestyle & Travel', kind: 'plane', color: '#38bdf8' },
  { id: 'coffee-cup', name: 'Coffee Cup', cat: 'Lifestyle & Travel', kind: 'coffee', color: '#d97706' },
  { id: 'dumbbell-fit', name: 'Fitness Icon', cat: 'Lifestyle & Travel', kind: 'dumbbell', color: '#4ade80' },
  { id: 'clock-timer', name: 'Clock Timer', cat: 'Lifestyle & Travel', kind: 'clock', color: '#facc15' },
  { id: 'calendar-date', name: 'Calendar Day', cat: 'Lifestyle & Travel', kind: 'calendar', color: '#fb7185' },
  { id: 'shopping-bag', name: 'Shop Bag', cat: 'Lifestyle & Travel', kind: 'bag', color: '#f472b6' },
  { id: 'utensils-food', name: 'Food Plate', cat: 'Lifestyle & Travel', kind: 'plate', color: '#fb923c' },
];

export const STICKER_PRESETS = [...STICKER_BASE, ...STICKER_EXTRAS, ...STICKER_WAVE2];

export const STICKER_BY_ID = Object.fromEntries(STICKER_PRESETS.map((s) => [s.id, s]));

export const stickerCats = (() => {
  const map = {
    All: STICKER_PRESETS.map((s) => s.id),
    Featured: STICKER_PRESETS.filter((_, i) => i < 18).map((s) => s.id),
  };
  for (const s of STICKER_PRESETS) {
    if (!map[s.cat]) map[s.cat] = [];
    map[s.cat].push(s.id);
  }
  return map;
})();

function drawStarPath(ctx, cx, cy, outerR, innerR, points) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawHeartPath(ctx, cx, cy, r) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.72);
  ctx.bezierCurveTo(cx - r * 1.15, cy + r * 0.1, cx - r * 1.05, cy - r * 0.85, cx, cy - r * 0.28);
  ctx.bezierCurveTo(cx + r * 1.05, cy - r * 0.85, cx + r * 1.15, cy + r * 0.1, cx, cy + r * 0.72);
  ctx.closePath();
}

function drawRounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

/**
 * Pure Canvas 2D vector sticker renderer centered at (0, 0) within [-size/2, size/2].
 * Scales cleanly to any resolution including 4K (3840x2160).
 */
export function drawStickerVector(ctx, id, size, overrideColor) {
  const s = STICKER_BY_ID[id];
  if (!s) return false;
  const r = size * 0.5;
  const main = overrideColor || s.color || s.bg || '#facc15';
  const accent = s.accent || '#ffffff';

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  switch (s.kind) {
    case 'pill':
    case 'tag': {
      const pill = s.kind === 'pill';
      const w = size * 1.18;
      const h = size * (pill ? 0.44 : 0.48);
      const rad = pill ? h / 2 : size * 0.08;
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = size * 0.07;
      ctx.shadowOffsetY = size * 0.03;
      drawRounded(ctx, -w / 2, -h / 2, w, h, rad);
      ctx.fillStyle = s.bg;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      if (s.border) {
        ctx.strokeStyle = s.border;
        ctx.lineWidth = Math.max(1.5, size * 0.032);
        ctx.stroke();
      }
      let offsetX = 0;
      if (s.icon === 'dot') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-w * 0.34, 0, h * 0.16, 0, Math.PI * 2);
        ctx.fill();
        offsetX = h * 0.18;
      } else if (s.icon === 'play') {
        ctx.fillStyle = s.fg;
        ctx.beginPath();
        ctx.moveTo(-w * 0.38, -h * 0.18);
        ctx.lineTo(-w * 0.38, h * 0.18);
        ctx.lineTo(-w * 0.26, 0);
        ctx.closePath();
        ctx.fill();
        offsetX = h * 0.18;
      } else if (s.icon === 'heart') {
        ctx.fillStyle = s.fg;
        drawHeartPath(ctx, -w * 0.32, 0, h * 0.24);
        ctx.fill();
        offsetX = h * 0.18;
      }
      ctx.fillStyle = s.fg;
      const fs = Math.min(h * 0.48, (w * 0.78) / Math.max(3, s.label.length * 0.62));
      ctx.font = '800 ' + fs + 'px Archivo, Inter, Arial, sans-serif';
      ctx.fillText(s.label, offsetX, size * 0.01);
      break;
    }

    case 'stamp': {
      ctx.rotate(-0.18);
      const w = size * 1.15;
      const h = size * 0.44;
      drawRounded(ctx, -w / 2, -h / 2, w, h, size * 0.06);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.045);
      ctx.stroke();
      ctx.fillStyle = main;
      ctx.font = '900 ' + size * 0.16 + 'px Archivo, Impact, sans-serif';
      ctx.fillText(s.label, 0, 0);
      break;
    }

    case 'seal': {
      drawStarPath(ctx, 0, 0, r * 0.88, r * 0.72, 12);
      ctx.fillStyle = s.bg;
      ctx.fill();
      ctx.strokeStyle = s.fg;
      ctx.lineWidth = Math.max(2.5, size * 0.085);
      ctx.beginPath();
      ctx.moveTo(-r * 0.32, r * 0.02);
      ctx.lineTo(-r * 0.08, r * 0.28);
      ctx.lineTo(r * 0.36, -r * 0.24);
      ctx.stroke();
      break;
    }

    case 'stars5': {
      ctx.fillStyle = main;
      for (let i = 0; i < 5; i++) {
        drawStarPath(ctx, (i - 2) * size * 0.23, 0, size * 0.11, size * 0.048, 5);
        ctx.fill();
      }
      break;
    }

    case 'ribbon': {
      ctx.fillStyle = s.bg;
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, r * 0.3);
      ctx.lineTo(-r * 0.48, r * 0.92);
      ctx.lineTo(-r * 0.15, r * 0.72);
      ctx.lineTo(0, r * 0.92);
      ctx.lineTo(r * 0.15, r * 0.72);
      ctx.lineTo(r * 0.48, r * 0.92);
      ctx.lineTo(r * 0.34, r * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -r * 0.1, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, size * 0.035);
      ctx.stroke();
      ctx.fillStyle = s.fg;
      ctx.font = '900 ' + size * 0.3 + 'px Impact, Archivo, sans-serif';
      ctx.fillText(s.label, 0, -r * 0.06);
      break;
    }

    case 'hundred': {
      ctx.rotate(-0.12);
      ctx.fillStyle = main;
      ctx.font = '900 ' + size * 0.52 + 'px Impact, Archivo, sans-serif';
      ctx.fillText('100', 0, -size * 0.08);
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.055);
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, r * 0.38);
      ctx.lineTo(r * 0.72, r * 0.28);
      ctx.moveTo(-r * 0.6, r * 0.58);
      ctx.lineTo(r * 0.62, r * 0.48);
      ctx.stroke();
      break;
    }

    case 'smiley': {
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.fillStyle = s.bg;
      ctx.fill();
      ctx.fillStyle = s.fg;
      ctx.beginPath();
      ctx.arc(-r * 0.28, -r * 0.2, r * 0.1, 0, Math.PI * 2);
      ctx.arc(r * 0.28, -r * 0.2, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = s.fg;
      ctx.lineWidth = Math.max(2, size * 0.065);
      ctx.beginPath();
      ctx.arc(0, r * 0.02, r * 0.42, 0.2, Math.PI - 0.2);
      ctx.stroke();
      break;
    }

    case 'arrow': {
      ctx.rotate((s.dir * Math.PI) / 180);
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(-r * 0.82, -r * 0.22);
      ctx.lineTo(r * 0.1, -r * 0.22);
      ctx.lineTo(r * 0.1, -r * 0.58);
      ctx.lineTo(r * 0.88, 0);
      ctx.lineTo(r * 0.1, r * 0.58);
      ctx.lineTo(r * 0.1, r * 0.22);
      ctx.lineTo(-r * 0.82, r * 0.22);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'curveArrow': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.085);
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r * 0.55);
      ctx.quadraticCurveTo(r * 0.2, -r * 0.65, r * 0.42, r * 0.48);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.08, r * 0.28);
      ctx.lineTo(r * 0.44, r * 0.56);
      ctx.lineTo(r * 0.72, r * 0.18);
      ctx.stroke();
      break;
    }

    case 'chevrons': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.09);
      for (const ox of [-r * 0.32, r * 0.22]) {
        ctx.beginPath();
        ctx.moveTo(ox - r * 0.25, -r * 0.48);
        ctx.lineTo(ox + r * 0.28, 0);
        ctx.lineTo(ox - r * 0.25, r * 0.48);
        ctx.stroke();
      }
      break;
    }

    case 'calloutCircle': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.075);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.88, r * 0.56, -0.1, 0, Math.PI * 1.92);
      ctx.stroke();
      break;
    }

    case 'underline': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(3, size * 0.11);
      ctx.beginPath();
      ctx.moveTo(-r * 0.9, r * 0.12);
      ctx.quadraticCurveTo(0, -r * 0.18, r * 0.9, r * 0.08);
      ctx.stroke();
      break;
    }

    case 'target': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.055);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.92, 0);
      ctx.lineTo(r * 0.92, 0);
      ctx.moveTo(0, -r * 0.92);
      ctx.lineTo(0, r * 0.92);
      ctx.stroke();
      break;
    }

    case 'star': {
      drawStarPath(ctx, 0, 0, r * 0.86, r * (s.points > 6 ? 0.46 : 0.38), s.points || 5);
      ctx.fillStyle = main;
      ctx.fill();
      break;
    }

    case 'heart': {
      drawHeartPath(ctx, 0, 0, r * 0.82);
      ctx.fillStyle = main;
      ctx.fill();
      break;
    }

    case 'heartOutline': {
      ctx.shadowColor = main;
      ctx.shadowBlur = size * 0.16;
      drawHeartPath(ctx, 0, 0, r * 0.78);
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.08);
      ctx.stroke();
      break;
    }

    case 'frame': {
      ctx.shadowColor = main;
      ctx.shadowBlur = size * 0.16;
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.07);
      drawRounded(ctx, -r * 0.82, -r * 0.82, r * 1.64, r * 1.64, size * 0.12);
      ctx.stroke();
      break;
    }

    case 'polaroid': {
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.74, -r * 0.86, r * 1.48, r * 1.72, size * 0.05);
      ctx.fill();
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-r * 0.6, -r * 0.72, r * 1.2, r * 1.12);
      break;
    }

    case 'ring': {
      const grad = ctx.createLinearGradient(-r, -r, r, r);
      grad.addColorStop(0, main);
      grad.addColorStop(1, accent);
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(3, size * 0.13);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'poly': {
      const sides = s.sides || 6;
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides - Math.PI / 2;
        const x = Math.cos(a) * r * 0.82;
        const y = Math.sin(a) * r * 0.82;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.075);
      ctx.stroke();
      break;
    }

    case 'diamond': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.56);
      ctx.lineTo(r * 0.48, -r * 0.56);
      ctx.lineTo(r * 0.84, -r * 0.12);
      ctx.lineTo(0, r * 0.78);
      ctx.lineTo(-r * 0.84, -r * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = Math.max(1.5, size * 0.035);
      ctx.beginPath();
      ctx.moveTo(-r * 0.84, -r * 0.12);
      ctx.lineTo(r * 0.84, -r * 0.12);
      ctx.stroke();
      break;
    }

    case 'crown': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, r * 0.5);
      ctx.lineTo(-r * 0.84, -r * 0.34);
      ctx.lineTo(-r * 0.34, r * 0.06);
      ctx.lineTo(0, -r * 0.58);
      ctx.lineTo(r * 0.34, r * 0.06);
      ctx.lineTo(r * 0.84, -r * 0.34);
      ctx.lineTo(r * 0.78, r * 0.5);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'sparkle': {
      drawStarPath(ctx, 0, 0, r * 0.88, r * 0.2, 4);
      ctx.fillStyle = main;
      ctx.fill();
      break;
    }

    case 'sparkleCluster': {
      ctx.fillStyle = main;
      drawStarPath(ctx, -r * 0.14, -r * 0.06, r * 0.62, r * 0.16, 4);
      ctx.fill();
      drawStarPath(ctx, r * 0.48, -r * 0.44, r * 0.32, r * 0.09, 4);
      ctx.fill();
      drawStarPath(ctx, r * 0.42, r * 0.46, r * 0.24, r * 0.07, 4);
      ctx.fill();
      break;
    }

    case 'flame': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.88);
      ctx.bezierCurveTo(r * 0.72, -r * 0.22, r * 0.78, r * 0.68, 0, r * 0.84);
      ctx.bezierCurveTo(-r * 0.78, r * 0.68, -r * 0.72, -r * 0.22, 0, -r * 0.88);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.24);
      ctx.bezierCurveTo(r * 0.36, r * 0.1, r * 0.38, r * 0.62, 0, r * 0.72);
      ctx.bezierCurveTo(-r * 0.38, r * 0.62, -r * 0.36, r * 0.1, 0, -r * 0.24);
      ctx.fill();
      break;
    }

    case 'bolt': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(r * 0.16, -r * 0.88);
      ctx.lineTo(-r * 0.56, r * 0.08);
      ctx.lineTo(-r * 0.04, r * 0.08);
      ctx.lineTo(-r * 0.2, r * 0.88);
      ctx.lineTo(r * 0.58, -r * 0.12);
      ctx.lineTo(r * 0.06, -r * 0.12);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'shockwave': {
      ctx.strokeStyle = main;
      for (const [rad, alpha, lw] of [
        [0.84, 0.35, 0.04],
        [0.58, 0.65, 0.06],
        [0.32, 1, 0.08],
      ]) {
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(1.5, size * lw);
        ctx.beginPath();
        ctx.arc(0, 0, r * rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }

    case 'sun': {
      ctx.fillStyle = main;
      ctx.strokeStyle = main;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.07);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
        ctx.lineTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
        ctx.stroke();
      }
      break;
    }

    case 'moon': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0.5, Math.PI * 2 - 0.5);
      ctx.arc(r * 0.28, -r * 0.12, r * 0.58, Math.PI * 2 - 0.8, 0.8, true);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'cloud':
    case 'rainCloud': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(-r * 0.36, r * 0.06, r * 0.32, 0, Math.PI * 2);
      ctx.arc(0, -r * 0.16, r * 0.4, 0, Math.PI * 2);
      ctx.arc(r * 0.4, r * 0.06, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-r * 0.38, r * 0.06, r * 0.78, r * 0.3);
      if (s.kind === 'rainCloud') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = Math.max(2, size * 0.055);
        for (const dx of [-r * 0.32, 0, r * 0.32]) {
          ctx.beginPath();
          ctx.moveTo(dx, r * 0.46);
          ctx.lineTo(dx - r * 0.1, r * 0.74);
          ctx.stroke();
        }
      }
      break;
    }

    case 'party': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(-r * 0.74, r * 0.74);
      ctx.lineTo(-r * 0.22, -r * 0.32);
      ctx.lineTo(r * 0.34, r * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = accent;
      for (const [cx, cy, cr] of [
        [0.12, -0.58, 0.12],
        [0.56, -0.34, 0.1],
        [0.64, 0.12, 0.11],
        [-0.24, -0.68, 0.09],
      ]) {
        ctx.beginPath();
        ctx.arc(r * cx, r * cy, r * cr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'rec': {
      drawRounded(ctx, -r * 0.9, -r * 0.38, r * 1.8, r * 0.76, r * 0.2);
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fill();
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(-r * 0.48, 0, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 ' + size * 0.24 + 'px Consolas, monospace';
      ctx.fillText('REC', r * 0.22, 0);
      break;
    }

    case 'battery': {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, size * 0.055);
      drawRounded(ctx, -r * 0.82, -r * 0.42, r * 1.48, r * 0.84, size * 0.08);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(r * 0.68, -r * 0.18, r * 0.16, r * 0.36);
      ctx.fillStyle = main;
      ctx.fillRect(-r * 0.7, -r * 0.3, r * 1.24 * (s.level || 0.8), r * 0.6);
      break;
    }

    case 'viewfinder': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.06);
      const b = r * 0.82;
      const l = r * 0.34;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(sx * (b - l), sy * b);
        ctx.lineTo(sx * b, sy * b);
        ctx.lineTo(sx * b, sy * (b - l));
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-r * 0.18, 0);
      ctx.lineTo(r * 0.18, 0);
      ctx.moveTo(0, -r * 0.18);
      ctx.lineTo(0, r * 0.18);
      ctx.stroke();
      break;
    }

    case 'hudTag': {
      const w = size * 1.24;
      const h = size * 0.42;
      drawRounded(ctx, -w / 2, -h / 2, w, h, size * 0.06);
      ctx.fillStyle = 'rgba(8,10,14,0.78)';
      ctx.fill();
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(1.5, size * 0.032);
      ctx.stroke();
      ctx.fillStyle = main;
      ctx.font = '700 ' + size * 0.165 + 'px Consolas, monospace';
      ctx.fillText(s.label, 0, 0);
      break;
    }

    case 'afBox': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.055);
      const b = r * 0.74;
      drawRounded(ctx, -b, -b, b * 2, b * 2, size * 0.06);
      ctx.stroke();
      ctx.fillStyle = main;
      ctx.font = '700 ' + size * 0.18 + 'px Consolas, monospace';
      ctx.fillText('AF', 0, 0);
      break;
    }

    case 'signal': {
      ctx.fillStyle = main;
      for (let i = 0; i < 4; i++) {
        const bh = r * (0.38 + i * 0.34);
        drawRounded(ctx, -r * 0.72 + i * r * 0.42, r * 0.7 - bh, r * 0.26, bh, size * 0.03);
        ctx.fill();
      }
      break;
    }

    case 'lens': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.06);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(r * 0.14, -r * 0.14, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'slate': {
      ctx.fillStyle = '#18181b';
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.05);
      drawRounded(ctx, -r * 0.78, -r * 0.58, r * 1.56, r * 1.24, size * 0.08);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = main;
      ctx.fillRect(-r * 0.78, -r * 0.58, r * 1.56, r * 0.34);
      ctx.fillStyle = '#18181b';
      for (let i = -2; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * r * 0.38, -r * 0.58);
        ctx.lineTo(i * r * 0.38 + r * 0.18, -r * 0.58);
        ctx.lineTo(i * r * 0.38 + r * 0.05, -r * 0.24);
        ctx.lineTo(i * r * 0.38 - r * 0.13, -r * 0.24);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'bubble':
    case 'thought': {
      const w = size * 1.12;
      const h = size * 0.68;
      drawRounded(ctx, -w / 2, -h / 2 - size * 0.06, w, h, h * 0.42);
      ctx.fillStyle = s.bg;
      ctx.fill();
      if (s.kind === 'bubble') {
        ctx.beginPath();
        ctx.moveTo(-r * 0.25, h * 0.4);
        ctx.lineTo(-r * 0.52, r * 0.78);
        ctx.lineTo(r * 0.08, h * 0.4);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(-r * 0.36, r * 0.56, r * 0.13, 0, Math.PI * 2);
        ctx.arc(-r * 0.56, r * 0.78, r * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = s.fg;
      ctx.font = '900 ' + size * 0.22 + 'px Archivo, Impact, sans-serif';
      ctx.fillText(s.label, 0, -size * 0.05);
      break;
    }

    case 'comicBurst': {
      drawStarPath(ctx, 0, 0, r * 0.96, r * 0.62, 12);
      ctx.fillStyle = s.bg;
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = Math.max(2, size * 0.045);
      ctx.stroke();
      ctx.rotate(-0.08);
      ctx.fillStyle = s.fg;
      ctx.font = '900 ' + size * 0.24 + 'px Impact, Archivo, sans-serif';
      ctx.fillText(s.label, 0, 0);
      break;
    }

    case 'quote': {
      ctx.fillStyle = main;
      ctx.font = '900 ' + size * 0.95 + 'px Georgia, serif';
      ctx.fillText('“', 0, size * 0.22);
      break;
    }

    case 'bang': {
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.16, -r * 0.84, r * 0.32, r * 1.12, r * 0.14);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, r * 0.64, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'eqBars': {
      ctx.fillStyle = main;
      const heights = [0.45, 0.85, 0.6, 1.0, 0.52];
      heights.forEach((hf, i) => {
        const bh = r * 1.3 * hf;
        drawRounded(ctx, (i - 2) * r * 0.36 - r * 0.11, -bh / 2, r * 0.22, bh, r * 0.1);
        ctx.fill();
      });
      break;
    }

    case 'mic': {
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.28, -r * 0.8, r * 0.56, r * 0.96, r * 0.28);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, size * 0.06);
      ctx.beginPath();
      ctx.arc(0, -r * 0.1, r * 0.48, 0.15, Math.PI - 0.15);
      ctx.moveTo(0, r * 0.38);
      ctx.lineTo(0, r * 0.78);
      ctx.moveTo(-r * 0.34, r * 0.78);
      ctx.lineTo(r * 0.34, r * 0.78);
      ctx.stroke();
      break;
    }

    case 'headphones': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.09);
      ctx.beginPath();
      ctx.arc(0, r * 0.06, r * 0.66, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.8, r * 0.02, r * 0.32, r * 0.62, r * 0.14);
      ctx.fill();
      drawRounded(ctx, r * 0.48, r * 0.02, r * 0.32, r * 0.62, r * 0.14);
      ctx.fill();
      break;
    }

    case 'vinyl': {
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#52525b';
      ctx.lineWidth = Math.max(1.2, size * 0.025);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'note': {
      ctx.strokeStyle = main;
      ctx.fillStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.085);
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, r * 0.48);
      ctx.lineTo(-r * 0.2, -r * 0.62);
      ctx.lineTo(r * 0.56, -r * 0.78);
      ctx.lineTo(r * 0.56, r * 0.32);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-r * 0.38, r * 0.52, r * 0.24, r * 0.18, -0.3, 0, Math.PI * 2);
      ctx.ellipse(r * 0.38, r * 0.36, r * 0.24, r * 0.18, -0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'playCircle': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-r * 0.24, -r * 0.36);
      ctx.lineTo(-r * 0.24, r * 0.36);
      ctx.lineTo(r * 0.4, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'waveLine': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.08);
      ctx.beginPath();
      const pts = [
        [-0.85, 0],
        [-0.55, -0.36],
        [-0.25, 0.56],
        [0.05, -0.72],
        [0.35, 0.48],
        [0.62, -0.26],
        [0.85, 0],
      ];
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px * r, py * r) : ctx.lineTo(px * r, py * r)));
      ctx.stroke();
      break;
    }

    case 'gamepad': {
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.86, -r * 0.42, r * 1.72, r * 0.88, r * 0.42);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, size * 0.06);
      ctx.beginPath();
      ctx.moveTo(-r * 0.56, 0);
      ctx.lineTo(-r * 0.22, 0);
      ctx.moveTo(-r * 0.39, -r * 0.17);
      ctx.lineTo(-r * 0.39, r * 0.17);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(r * 0.32, -r * 0.1, r * 0.1, 0, Math.PI * 2);
      ctx.arc(r * 0.54, r * 0.1, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'trophy': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.72);
      ctx.lineTo(r * 0.52, -r * 0.72);
      ctx.quadraticCurveTo(r * 0.48, r * 0.16, 0, r * 0.22);
      ctx.quadraticCurveTo(-r * 0.48, r * 0.16, -r * 0.52, -r * 0.72);
      ctx.fill();
      ctx.fillRect(-r * 0.12, r * 0.18, r * 0.24, r * 0.42);
      drawRounded(ctx, -r * 0.44, r * 0.54, r * 0.88, r * 0.22, r * 0.06);
      ctx.fill();
      break;
    }

    case 'code': {
      ctx.fillStyle = main;
      ctx.font = '800 ' + size * 0.44 + 'px Consolas, monospace';
      ctx.fillText('</>', 0, 0);
      break;
    }

    case 'rocket': {
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.88);
      ctx.quadraticCurveTo(r * 0.44, -r * 0.2, r * 0.3, r * 0.44);
      ctx.lineTo(-r * 0.3, r * 0.44);
      ctx.quadraticCurveTo(-r * 0.44, -r * 0.2, 0, -r * 0.88);
      ctx.fill();
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(-r * 0.24, r * 0.44);
      ctx.lineTo(0, r * 0.86);
      ctx.lineTo(r * 0.24, r * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, -r * 0.14, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'chip': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.055);
      drawRounded(ctx, -r * 0.54, -r * 0.54, r * 1.08, r * 1.08, size * 0.08);
      ctx.stroke();
      for (const o of [-r * 0.28, 0, r * 0.28]) {
        ctx.beginPath();
        ctx.moveTo(o, -r * 0.54);
        ctx.lineTo(o, -r * 0.84);
        ctx.moveTo(o, r * 0.54);
        ctx.lineTo(o, r * 0.84);
        ctx.moveTo(-r * 0.54, o);
        ctx.lineTo(-r * 0.84, o);
        ctx.moveTo(r * 0.54, o);
        ctx.lineTo(r * 0.84, o);
        ctx.stroke();
      }
      ctx.fillStyle = main;
      ctx.font = '800 ' + size * 0.22 + 'px Consolas, monospace';
      ctx.fillText('AI', 0, 0);
      break;
    }

    case 'cursor': {
      ctx.fillStyle = main;
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.beginPath();
      ctx.moveTo(-r * 0.44, -r * 0.78);
      ctx.lineTo(-r * 0.44, r * 0.62);
      ctx.lineTo(-r * 0.06, r * 0.28);
      ctx.lineTo(r * 0.2, r * 0.78);
      ctx.lineTo(r * 0.44, r * 0.66);
      ctx.lineTo(r * 0.18, r * 0.18);
      ctx.lineTo(r * 0.62, r * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'pin': {
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.arc(0, -r * 0.22, r * 0.52, Math.PI * 0.85, Math.PI * 0.15, false);
      ctx.lineTo(0, r * 0.84);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -r * 0.22, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'plane': {
      ctx.rotate(-0.45);
      ctx.fillStyle = main;
      ctx.beginPath();
      ctx.moveTo(r * 0.86, 0);
      ctx.lineTo(-r * 0.72, -r * 0.56);
      ctx.lineTo(-r * 0.34, 0);
      ctx.lineTo(-r * 0.72, r * 0.56);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'coffee': {
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.58, -r * 0.26, r * 0.94, r * 0.94, r * 0.18);
      ctx.fill();
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2, size * 0.07);
      ctx.beginPath();
      ctx.arc(r * 0.38, r * 0.18, r * 0.24, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = Math.max(1.5, size * 0.045);
      for (const sx of [-r * 0.26, r * 0.04]) {
        ctx.beginPath();
        ctx.moveTo(sx, -r * 0.42);
        ctx.quadraticCurveTo(sx + r * 0.12, -r * 0.62, sx, -r * 0.78);
        ctx.stroke();
      }
      break;
    }

    case 'dumbbell': {
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.86, -r * 0.42, r * 0.24, r * 0.84, r * 0.08);
      ctx.fill();
      drawRounded(ctx, -r * 0.58, -r * 0.28, r * 0.18, r * 0.56, r * 0.06);
      ctx.fill();
      ctx.fillRect(-r * 0.4, -r * 0.1, r * 0.8, r * 0.2);
      drawRounded(ctx, r * 0.4, -r * 0.28, r * 0.18, r * 0.56, r * 0.06);
      ctx.fill();
      drawRounded(ctx, r * 0.62, -r * 0.42, r * 0.24, r * 0.84, r * 0.08);
      ctx.fill();
      break;
    }

    case 'clock': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.07);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r * 0.46);
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.36, r * 0.16);
      ctx.stroke();
      break;
    }

    case 'calendar': {
      ctx.fillStyle = '#f8fafc';
      drawRounded(ctx, -r * 0.74, -r * 0.64, r * 1.48, r * 1.38, size * 0.1);
      ctx.fill();
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.74, -r * 0.64, r * 1.48, r * 0.42, size * 0.1);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 ' + size * 0.34 + 'px Archivo, sans-serif';
      ctx.fillText('24', 0, r * 0.24);
      break;
    }

    case 'bag': {
      ctx.fillStyle = main;
      drawRounded(ctx, -r * 0.64, -r * 0.28, r * 1.28, r * 1.04, size * 0.1);
      ctx.fill();
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.07);
      ctx.beginPath();
      ctx.arc(0, -r * 0.28, r * 0.34, Math.PI, 0);
      ctx.stroke();
      break;
    }

    case 'plate': {
      ctx.strokeStyle = main;
      ctx.lineWidth = Math.max(2.5, size * 0.07);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    default:
      ctx.restore();
      return false;
  }

  ctx.restore();
  return true;
}

// Lightweight memoized thumbnail cache backed by a single reusable offscreen canvas.
const thumbCache = new Map();
let thumbCanvas = null;

export function stickerThumbUrl(id) {
  if (thumbCache.has(id)) return thumbCache.get(id);
  if (typeof document === 'undefined') return '';
  if (!thumbCanvas) {
    thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 96;
    thumbCanvas.height = 96;
  }
  const ctx = thumbCanvas.getContext('2d');
  ctx.clearRect(0, 0, 96, 96);
  ctx.save();
  ctx.translate(48, 48);
  const ok = drawStickerVector(ctx, id, 68);
  ctx.restore();
  const url = ok ? thumbCanvas.toDataURL('image/png') : '';
  thumbCache.set(id, url);
  return url;
}

export function clearStickerThumbCache() {
  thumbCache.clear();
  if (thumbCanvas) {
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
    thumbCanvas = null;
  }
}
