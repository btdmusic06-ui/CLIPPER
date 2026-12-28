(() => {
'use strict';

/* ==========================================================================
   Constants, DOM helpers and API layer
   ========================================================================== */
const $ = id => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const RATIOS = {
  '9:16': { w: 1080, h: 1920, label: '1080 × 1920' },
  '1:1':  { w: 1080, h: 1080, label: '1080 × 1080' },
  '16:9': { w: 1920, h: 1080, label: '1920 × 1080' },
  '4:5':  { w: 1080, h: 1350, label: '1080 × 1350' }
};
const RESOLUTION_SCALES = { '720p': 720 / 1080, '1080p': 1, '1440p': 1440 / 1080, '4k': 2 };
const VALID_RESOLUTIONS = ['720p', '1080p', '1440p', '4k'];
const VALID_FPS = [24, 30, 60];
const VALID_ENCODERS = ['auto', 'h264_nvenc', 'libx264'];
const DEFAULT_REFRAME = Object.freeze({ mode: 'auto', offset_x: 0, offset_y: 0, zoom: 1 });
const DEFAULT_AUDIO = Object.freeze({ remove_silence: false, min_silence_s: 0.7, silence_pad_s: 0.14, remove_fillers: false, denoise: false, loudnorm: false });
const DEFAULT_SAFE_ZONES = {
  '9:16': { top: 0.14, bottom: 0.22, left: 0.06, right: 0.16 },
  '4:5':  { top: 0.10, bottom: 0.16, left: 0.06, right: 0.08 },
  '1:1':  { top: 0.08, bottom: 0.14, left: 0.06, right: 0.06 },
  '16:9': { top: 0.08, bottom: 0.12, left: 0.05, right: 0.05 }
};
function resolveDims(ratio, resolution) {
  const base = RATIOS[ratio] || RATIOS['9:16'];
  const scale = RESOLUTION_SCALES[resolution] || 1;
  const w = Math.max(2, Math.floor(Math.round(base.w * scale) / 2) * 2);
  const h = Math.max(2, Math.floor(Math.round(base.h * scale) / 2) * 2);
  return { w, h, label: `${w} × ${h}` };
}
const VIEW_ORDER = ['home', 'projects', 'create', 'search', 'profile'];
const VIEW_META = {
  home:     { title: 'Home',     eyebrow: 'STUDIO / OVERVIEW' },
  projects: { title: 'Projects', eyebrow: 'WORKSPACE / PROJECTS' },
  create:   { title: 'Create',   eyebrow: 'WORKSPACE / CREATE' },
  search:   { title: 'Search',   eyebrow: 'WORKSPACE / SEARCH' },
  profile:  { title: 'Profile',  eyebrow: 'ACCOUNT / PROFILE' }
};
const DEFAULT_BRAND = Object.freeze({ style: 'karaoke', accent: '#A855F7', watermark: '', watermark_logo: false, font_size: 68, weight: 'bold', position: 'bottom' });
const CAPTION_PRESETS = [
  { id: 'boldpop', name: 'Bold Pop', desc: 'Bold style · 76px', style: 'bold', font_size: 76 },
  { id: 'kinetic', name: 'Kinetic', desc: 'Karaoke highlight · 68px', style: 'karaoke', font_size: 68 },
  { id: 'minimal', name: 'Minimal', desc: 'Clean style · 56px', style: 'clean', font_size: 56 },
  { id: 'neon', name: 'Neon', desc: 'Unavailable', disabled: true, reason: 'Backend renderer only implements karaoke, clean and bold styles.' }
];
const PALETTE = [
  { name: 'Violet', color: '#A855F7' },
  { name: 'Deep violet', color: '#7C3AED' },
  { name: 'Emerald', color: '#10B981' },
  { name: 'Amber', color: '#F59E0B' },
  { name: 'Ice', color: '#F4F4F5' }
];
const PLATFORMS = ['tiktok', 'instagram', 'youtube', 'facebook'];
const PLATFORM_LABELS = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', facebook: 'Facebook' };
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9.5 21v-6h5v6',
  projects: 'M3 7.5h7l2 2.5h9V19H3zM3 7.5V5h7l2 2.5',
  create: 'M12 5v14M5 12h14',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
  profile: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  undo: 'M9 7 4 12l5 5M4 12h9a6 6 0 0 1 6 6',
  redo: 'M15 7l5 5-5 5M20 12h-9a6 6 0 0 0-6 6',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  share: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  upload: 'M12 21V9M7 14l5-5 5 5M4 3h16',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 6l-6 6 6 6',
  check: 'M5 12l4 4L19 6',
  clip: 'M4 6h16v12H4zM8 10h8M8 14h5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'
};

function icon(name, size) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  if (size) { svg.setAttribute('width', size); svg.setAttribute('height', size); }
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', ICONS[name] || ICONS.clip);
  svg.appendChild(p);
  return svg;
}

function appendChildren(node, children) {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) appendChildren(node, child);
    else if (child instanceof Node) node.appendChild(child);
    else node.appendChild(document.createTextNode(String(child)));
  }
}

function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  const a = attrs || {};
  for (const key of Object.keys(a)) {
    const value = a[key];
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'value') node.value = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (['disabled', 'hidden', 'checked', 'selected', 'required', 'multiple', 'readOnly', 'draggable'].includes(key)) node[key] = !!value;
    else node.setAttribute(key, String(value));
  }
  appendChildren(node, Array.isArray(children) ? children : [children]);
  return node;
}

function clear(node) { if (node) node.replaceChildren(); }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

function formatTime(sec) {
  const t = Number(sec);
  if (!Number.isFinite(t) || t < 0) return '0:00';
  const whole = Math.floor(t);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
function formatSeconds(sec) {
  const t = Number(sec);
  return Number.isFinite(t) ? `${t.toFixed(2)}s` : '—';
}
function formatDuration(sec) {
  const t = Number(sec);
  if (!Number.isFinite(t) || t < 0) return '—';
  return t >= 60 ? `${Math.floor(t / 60)}m ${(t % 60).toFixed(0)}s` : `${t.toFixed(1)}s`;
}
function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / 1024 / 1024).toFixed(1)} MiB`;
}
function formatLocalDateTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso || '') : d.toLocaleString();
}
function escapeErrorDetail(data) {
  if (!data) return '';
  if (typeof data.detail === 'string') return data.detail;
  if (Array.isArray(data.detail)) return data.detail.map(d => (d && typeof d.msg === 'string' ? d.msg : 'Invalid input')).join('; ');
  return '';
}

/* Only same-origin media download routes issued by this backend are allowed. */
function safeMediaUrl(url, projectId) {
  if (typeof url !== 'string') return null;
  if (!/^\/projects\/[a-f0-9]{32}\/(?:clips\/\d{1,4}|edits\/[a-f0-9]{32})\/download$/.test(url)) return null;
  if (projectId && !url.startsWith(`/projects/${projectId}/`)) return null;
  return url;
}

async function request(path, options = {}) {
  const response = await fetch(path, { credentials: 'include', ...options });
  if (!response.ok) {
    let detail = '';
    try { detail = escapeErrorDetail(await response.json()); } catch {}
    const err = new Error(detail || `Request failed (${response.status})`);
    err.status = response.status;
    if (response.status === 401 && !path.startsWith('/auth/')) handleUnauthorized();
    throw err;
  }
  if (response.status === 204) return null;
  const type = response.headers.get('content-type') || '';
  return type.includes('application/json') ? response.json() : response.text();
}
function jsonRequest(path, method, body) {
  return request(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

function announce(message, tone) {
  const region = $('statusRegion');
  if (!region) return;
  const toast = h('div', { class: `toast${tone ? ' ' + tone : ''}`, role: 'status' }, message);
  region.appendChild(toast);
  window.setTimeout(() => toast.remove(), 4800);
}

function setMessage(node, text, tone) {
  if (!node) return;
  node.textContent = text || '';
  node.classList.toggle('error', tone === 'error');
  node.classList.toggle('ok', tone === 'ok');
}

/* ==========================================================================
   Application state
   ========================================================================== */
const app = {
  signedIn: false,
  user: null,
  view: 'home',
  health: 'checking',
  capabilities: null,
  projects: [],
  plans: [],
  projectsLoaded: false,
  plansLoaded: false,
  refreshing: false,
  refreshTimer: null,
  refreshSeq: 0,
  editor: null,
  editorLoadToken: 0,
  clipCache: new Map(),
  thumbCache: new Map(),
  thumbQueue: [],
  thumbBusy: false,
  search: { query: '', token: 0, loading: false, results: null, error: null },
  ui: { drawerOpen: false, quickOpen: false, findOpen: false, sheet: null, shortcutOpen: false, lastFocus: null }
};

/* ==========================================================================
   Routing
   ========================================================================== */
function parseHash() {
  const raw = location.hash || '#/home';
  const editor = /^#\/editor\/([a-f0-9]{32})\/(\d{1,4})$/.exec(raw);
  if (editor) return { view: 'editor', id: editor[1], index: Number(editor[2]) };
  const name = raw.replace(/^#\/?/, '').split(/[/?]/)[0];
  return { view: VIEW_ORDER.includes(name) ? name : 'home' };
}

function updateNavActive(view) {
  document.querySelectorAll('[data-nav]').forEach(btn => {
    const active = btn.dataset.nav === view && view !== 'editor';
    if (active) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
}

function updateActiveView(view) {
  app.view = view;
  document.querySelectorAll('[data-view-panel]').forEach(panel => { panel.hidden = panel.dataset.viewPanel !== view; });
  $('appShell').classList.toggle('is-editor-view', view === 'editor');
  updateNavActive(view);
  if (view === 'editor') {
    $('viewTitle').textContent = 'Editor';
    $('topEyebrow').textContent = 'STUDIO / EDITOR';
    document.title = 'Editor · CLIPPER Studio';
  } else {
    const meta = VIEW_META[view];
    $('viewTitle').textContent = meta.title;
    $('topEyebrow').textContent = meta.eyebrow;
    document.title = `${meta.title} · CLIPPER Studio`;
  }
  closeTransientPanels();
}

async function navigate(view) {
  if (!VIEW_ORDER.includes(view)) view = 'home';
  if (app.view === 'editor') pausePreview();
  const hash = `#/${view}`;
  const changed = app.view !== view || parseHash().view !== view;
  if (location.hash !== hash) history.pushState({}, '', hash);
  await route({ focus: changed });
}

async function route(opts = {}) {
  if (!app.signedIn) return;
  const target = parseHash();
  if (target.view === 'editor') {
    if (!history.state || !history.state.backHash) {
      history.replaceState({ ...(history.state || {}), backHash: app.view !== 'editor' ? (location.hash && !location.hash.startsWith('#/editor/') ? location.hash : '#/projects') : '#/projects' }, '', location.href);
    }
    if (app.editor && app.editor.projectId === target.id) {
      if (app.editor.clipIndex !== target.index) await switchEditorClip(target.index);
      updateActiveView('editor');
    } else {
      await openEditor(target.id, target.index);
    }
    return;
  }
  if (app.editor) cleanupEditor();
  const view = target.view;
  const changed = app.view !== view;
  updateActiveView(view);
  window.scrollTo(0, 0);
  renderDashboardView(view);
  if (changed && opts.focus) $('main').focus({ preventScroll: true });
  refreshData({ silent: true });
  if (view === 'search') {
    const input = $('globalSearch');
    if (input && input.value !== app.search.query) input.value = app.search.query;
    runGlobalSearch();
  }
  if (view === 'profile') refreshAccountOnly();
}

function renderDashboardView(view) {
  if (view === 'home') renderHome();
  else if (view === 'projects') renderProjects();
  else if (view === 'create') renderCreate();
  else if (view === 'search') renderSearchView();
  else if (view === 'profile') renderProfile();
  renderFindResults();
}

/* ==========================================================================
   Auth, account and live data polling
   ========================================================================== */
function updateHealthUi() {
  const ok = app.health === 'ok';
  const caps = app.capabilities;
  let detail = 'Local API online';
  if (ok && caps) {
    if (caps.nvenc && caps.nvenc.available) detail = 'Local API · NVENC GPU';
    else detail = 'Local API · CPU';
  }
  const text = ok ? detail : app.health === 'error' ? 'API unavailable' : 'Checking local API…';
  const chip = $('health');
  if (chip) { chip.textContent = text; chip.dataset.state = ok ? 'ok' : app.health === 'error' ? 'error' : ''; }
}

function capItem(ok, text) {
  return h('li', {}, h('span', { class: `dot ${ok ? 'ok' : 'off'}`, 'aria-hidden': 'true' }), h('span', { text }));
}

function applyCapabilitiesToUi() {
  const caps = app.capabilities;
  const feat = (caps && caps.features) || {};
  const ff = (caps && caps.ffmpeg) || {};
  const nvenc = (caps && caps.nvenc) || {};
  const cuda = (caps && caps.cuda) || {};
  const fw = (caps && caps.faster_whisper) || {};

  updateHealthUi();

  const homeCaps = $('homeCapsList');
  if (homeCaps) {
    clear(homeCaps);
    if (!caps) {
      homeCaps.appendChild(capItem(false, 'Capabilities not loaded yet from /api/capabilities.'));
    } else {
      const gpuLabel = cuda.gpu_name ? `${cuda.gpu_name} (${nvenc.encoder || 'h264_nvenc'})` : (nvenc.available ? 'NVENC hardware encoder' : 'CPU libx264 encoder');
      homeCaps.append(
        capItem(!!feat.auto_transcription, feat.auto_transcription ? `Local upload + automatic Faster-Whisper transcription (${fw.default_device || 'local'})` : 'Local upload (Faster-Whisper unavailable; supply transcript JSON)'),
        capItem(!!feat.url_import, feat.url_import ? 'SSRF-safe public URL import via yt-dlp' : 'URL import unavailable (yt-dlp not detected)'),
        capItem(!!feat.face_reframe, feat.face_reframe ? 'OpenCV active-speaker & face tracking reframe + live preview overlays' : 'Face tracking unavailable (manual & split reframe still available)'),
        capItem(!!feat.audio_cleanup, feat.audio_cleanup ? 'Audio cleanup: dead-air/filler removal, FFmpeg afftdn denoise, -14 LUFS loudnorm' : 'Audio cleanup filters partially unavailable'),
        capItem(!!nvenc.available || !!ff.available, `Video rendering: ${gpuLabel} · up to 4K 60fps & Batch ZIP export`),
        capItem(false, 'Not in local build: stock B-roll insertion, emoji captions, intro/outro assets, auto-posting')
      );
    }
  }

  const createCaps = $('createCapsList');
  if (createCaps && caps) {
    clear(createCaps);
    createCaps.append(
      capItem(true, 'Uploads a local video up to 4 GiB to POST /projects'),
      capItem(!!feat.url_import, feat.url_import ? 'Imports public http/https URLs via SSRF-safe yt-dlp (POST /projects/import-url)' : 'URL import disabled (yt-dlp not installed)'),
      capItem(!!feat.auto_transcription, feat.auto_transcription ? `Auto-transcribes speech locally via Faster-Whisper (${fw.default_device || 'cpu'}) — no transcript JSON required` : 'Faster-Whisper unavailable; provide optional timed transcript JSON'),
      capItem(true, 'Target clip length (auto/short/medium/long), language, and focus topic sent to backend'),
      capItem(true, 'Processing is subject to available engine capacity')
    );
  }

  // Gate import modal controls dynamically
  const urlRadio = document.querySelector('input[name="importSourceMode"][value="url"]');
  if (urlRadio) {
    const urlOk = !caps || !!feat.url_import;
    urlRadio.disabled = !urlOk;
    if (!urlOk && urlRadio.checked) {
      const fileRadio = document.querySelector('input[name="importSourceMode"][value="file"]');
      if (fileRadio) { fileRadio.checked = true; syncImportSourceMode(); }
    }
  }
  const urlNote = $('urlImportNote');
  if (urlNote && caps) {
    if (feat.url_import) {
      urlNote.className = 'muted small';
      urlNote.textContent = `SSRF-safe download via yt-dlp (${caps.yt_dlp && caps.yt_dlp.version ? caps.yt_dlp.version : 'local'}). Paste YouTube, Twitch, TikTok, Instagram, X, Vimeo, Facebook, Drive, Kick, or direct video links; private/loopback hosts are blocked.`;
    } else {
      urlNote.className = 'unavailable-note';
      urlNote.textContent = 'Unavailable: yt-dlp is not installed on this machine. Upload a local video file instead.';
    }
  }
  const asrNote = $('importAsrNote');
  if (asrNote && caps) {
    if (feat.auto_transcription) {
      asrNote.textContent = `Local processing only. Faster-Whisper (${fw.default_device === 'cuda' ? 'CUDA GPU' : 'CPU'}, model ${fw.default_model || 'small'}) transcribes automatically — no manual transcript JSON required.`;
    } else {
      asrNote.textContent = 'Faster-Whisper is unavailable on this machine; expand Advanced below to provide a timed transcript JSON.';
    }
  }

  // Gate export encoder option
  const encSelect = $('exportEncoder');
  if (encSelect && caps) {
    const nvOpt = encSelect.querySelector('option[value="h264_nvenc"]');
    if (nvOpt) nvOpt.disabled = !nvenc.available;
  }
  const encNote = $('exportEncoderNote');
  if (encNote && caps) {
    if (nvenc.available) {
      encNote.textContent = `Hardware GPU ready: ${cuda.gpu_name || 'NVIDIA GPU'} · h264_nvenc verified (automatic libx264 fallback on error).`;
    } else {
      encNote.textContent = 'NVENC hardware encoding unavailable on this machine; renders use CPU libx264.';
    }
  }

  // Gate batch ZIP button
  const batchZipBtn = $('batchZipBtn');
  if (batchZipBtn && caps) {
    batchZipBtn.disabled = feat.batch_zip_export === false;
  }

  // Gate editor controls if active
  if (app.editor) {
    syncReframeControls();
    syncAudioControls();
    updateOverlayButtonsUi();
  }
}

async function checkHealth() {
  try {
    await request('/health');
    app.health = 'ok';
  } catch (e) {
    app.health = 'error';
  }
  try {
    app.capabilities = await request('/api/capabilities');
  } catch (e) {
    app.capabilities = null;
  }
  applyCapabilitiesToUi();
}

function usagePercent(user) {
  if (!user || !Number.isFinite(user.allowance) || user.allowance <= 0) return 0;
  return clamp(Math.round((user.used / user.allowance) * 100), 0, 100);
}

function renderAccountUi() {
  const user = app.user;
  const chip = $('accountChip');
  if (chip) chip.textContent = user ? `${user.email} · ${user.free_mode !== false ? 'Free Studio' : user.plan + ' plan'}` : '';
  const side = $('sideAccount');
  if (side) {
    clear(side);
    if (user) {
      side.append(
        h('strong', { text: user.email }),
        ...(user.free_mode !== false ? [h('span', { class: 'muted', text: 'Free Studio' })] : [
          h('span', { class: 'muted', text: `${user.plan} plan · ${user.used}/${user.allowance} min used` }),
          h('span', { class: 'muted mono small', text: `${user.remaining} min remaining` })])
      );
    }
  }
  const drawer = $('drawerAccount');
  if (drawer) {
    clear(drawer);
    if (user) {
      drawer.append(
        h('strong', { text: user.email }),
        ...(user.free_mode !== false ? [h('span', { class: 'muted', text: 'Free Studio' })] : [
          h('span', { class: 'muted', text: `${user.plan} plan · ${user.used}/${user.allowance} min used` }),
          h('span', { class: 'muted mono small', text: `${user.remaining} min remaining` })])
      );
    }
  }
}

function setSignedIn(user) {
  if (user) {
    app.signedIn = true;
    app.user = user;
    $('authGate').hidden = true;
    $('appShell').hidden = false;
    renderAccountUi();
    updateHealthUi();
    startPolling();
  } else {
    app.signedIn = false;
    app.user = null;
    cleanupEditor();
    stopPolling();
    closeDrawer();
    closeTransientPanels();
    closeAnyOpenDialogs();
    app.projects = []; app.plans = []; app.projectsLoaded = false; app.plansLoaded = false;
    app.clipCache.clear();
    app.thumbCache.clear();
    app.thumbQueue.length = 0;
    app.search = { query: '', token: 0, loading: false, results: null, error: null };
    $('appShell').hidden = true;
    $('authGate').hidden = false;
    $('authform').reset();
    revealPassword(false);
    setAuthMode('signin');
    if (location.hash && location.hash !== '#/home') history.replaceState({}, '', location.pathname);
    $('authmessage').focus && $('authmessage').focus();
  }
}

function handleUnauthorized() {
  if (!app.signedIn) return;
  setSignedIn(null);
  setMessage($('authmessage'), 'Session expired or signed out. Please sign in again.', 'error');
}

async function loadMe() {
  try {
    const sess = await request('/auth/session');
    if (sess && sess.authenticated && sess.account) {
      setSignedIn(sess.account);
      return sess.account;
    }
    setSignedIn(null);
    return null;
  } catch (e) {
    setSignedIn(null);
    if (e.status !== 401) {
      setMessage($('authmessage'), `Could not reach the local API: ${e.message}`, 'error');
    }
    return null;
  }
}

function startPolling() {
  stopPolling();
  app.refreshTimer = window.setInterval(() => {
    if (!app.signedIn || document.hidden) return;
    refreshData({ silent: true });
  }, 3500);
}
function stopPolling() {
  if (app.refreshTimer) { window.clearInterval(app.refreshTimer); app.refreshTimer = null; }
}

async function refreshData(opts = {}) {
  const silent = !!opts.silent;
  if (!app.signedIn || app.refreshing) return false;
  app.refreshing = true;
  try {
    const [projectsRes, meRes, plansRes] = await Promise.all([
      request('/projects'),
      request('/auth/me'),
      request('/publishing')
    ]);
    if (!app.signedIn) return false;
    const projects = Array.isArray(projectsRes) ? projectsRes : [];
    const plans = Array.isArray(plansRes) ? plansRes : [];
    const wasLoaded = app.projectsLoaded;
    const projectsChanged = JSON.stringify(projects) !== JSON.stringify(app.projects);
    const plansChanged = JSON.stringify(plans) !== JSON.stringify(app.plans);
    const meChanged = JSON.stringify(meRes) !== JSON.stringify(app.user);
    const firstLoad = !wasLoaded;
    app.projects = projects;
    app.plans = plans;
    app.projectsLoaded = true;
    app.plansLoaded = true;
    app.lastRefreshError = null;
    app.health = 'ok';
    updateHealthUi();
    if (meChanged) {
      app.user = meRes;
      renderAccountUi();
    }
    if (app.view === 'home' && (firstLoad || projectsChanged || plansChanged || meChanged || !silent)) renderHome();
    if (app.view === 'projects' && (firstLoad || projectsChanged || plansChanged || !silent)) renderProjects();
    if (app.view === 'create' && (firstLoad || projectsChanged || !silent)) renderCreate();
    if (app.view === 'search' && (firstLoad || projectsChanged || !silent)) renderSearchView();
    if (app.view === 'profile' && (firstLoad || meChanged || projectsChanged || plansChanged || !silent)) renderProfile();
    renderFindResults();
    if (!silent && app.view === 'projects') setMessage($('projectsMessage'), 'Updated from local API.', 'ok');
    return true;
  } catch (e) {
    if (e.status === 401) return false;
    app.health = 'error';
    updateHealthUi();
    app.lastRefreshError = e.message;
    if (!silent && app.view === 'projects') setMessage($('projectsMessage'), `Could not refresh: ${e.message}`, 'error');
    if (app.view === 'home') renderHome();
    return false;
  } finally {
    app.refreshing = false;
  }
}

async function refreshAccountOnly() {
  if (!app.signedIn) return;
  try {
    const me = await request('/auth/me');
    const changed = JSON.stringify(me) !== JSON.stringify(app.user);
    app.user = me;
    if (changed) renderAccountUi();
    if (app.view === 'profile') renderProfile();
    if (changed && app.view === 'home') renderHome();
  } catch (e) {
    if (e.status !== 401) renderProfile();
  }
}

async function consumeLandingQueryAndIntent() {
  if (!app.signedIn) return false;
  const params = new URLSearchParams(location.search);
  const projectParam = params.get('project');
  if (projectParam && isValidProjectId(projectParam)) {
    const cleanUrl = `${location.pathname}${location.hash || '#/projects'}`;
    history.replaceState({}, '', cleanUrl);
    const localProj = app.projects.find(p => p.id === projectParam);
    let status = localProj ? localProj.status : null;
    if (!status) {
      try {
        const fetched = await request(`/projects/${projectParam}`);
        status = fetched && fetched.status;
      } catch {}
    }
    if (status === 'complete') {
      await enterEditor(projectParam, 1);
      return true;
    }
    await navigate('projects');
    return true;
  }

  let rawIntent = null;
  try {
    rawIntent = sessionStorage.getItem('clipper_pending_import');
    if (rawIntent) sessionStorage.removeItem('clipper_pending_import');
  } catch {}
  if (rawIntent) {
    try {
      const intent = JSON.parse(rawIntent);
      await route({ focus: false });
      openImportModal({
        url: typeof intent.url === 'string' ? intent.url : '',
        target_length: intent.target_length || 'auto',
        mode: intent.url ? 'url' : 'file'
      });
      return true;
    } catch {}
  }
  return false;
}

async function afterLogin() {
  const me = await loadMe();
  if (!me) return;
  await refreshData({ silent: true });
  applyCapabilitiesToUi();
  const handled = await consumeLandingQueryAndIntent();
  if (!handled) await route({ focus: false });
}

const MIN_PASSWORD = 12;

function setAuthNote(field, text, tone) {
  const input = $(field);
  setMessage($(`${field}Note`), text, tone);
  if (tone === 'error') input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

function updatePasswordHint() {
  if ($('auth').dataset.mode !== 'create') { setAuthNote('authPassword', ''); return; }
  const length = $('authPassword').value.length;
  const left = MIN_PASSWORD - length;
  $('authMeter').style.setProperty('--fill', Math.min(1, length / MIN_PASSWORD));
  $('authMeter').classList.toggle('is-full', left <= 0);
  if (!length) setAuthNote('authPassword', `Use at least ${MIN_PASSWORD} characters.`);
  else if (left > 0) setAuthNote('authPassword', `${left} more character${left === 1 ? '' : 's'} needed.`);
  else setAuthNote('authPassword', 'Long enough.', 'ok');
}

function revealPassword(shown) {
  $('authPassword').type = shown ? 'text' : 'password';
  $('authReveal').setAttribute('aria-pressed', String(shown));
  $('authReveal').setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
}

function setAuthMode(mode) {
  const create = mode === 'create';
  $('auth').dataset.mode = create ? 'create' : 'signin';
  $('authSignIn').setAttribute('aria-pressed', String(!create));
  $('register').setAttribute('aria-pressed', String(create));
  $('authHeading').textContent = create ? 'Create your account' : 'Welcome back';
  $('authIntro').textContent = create ? 'Your projects, clips and posts stay private to you.' : 'Sign in to open your projects and clips.';
  $('loginLabel').textContent = create ? 'Create account' : 'Sign in';
  $('authPassword').autocomplete = create ? 'new-password' : 'current-password';
  setMessage($('authmessage'), '');
  setAuthNote('authEmail', '');
  updatePasswordHint();
}

/* Shows what is wrong next to its field and returns the first field to fix, if any. */
function checkAuthFields(create) {
  const email = $('authEmail');
  const password = $('authPassword');
  let first = null;
  if (!email.value.trim()) { setAuthNote('authEmail', 'Enter your email.', 'error'); first = email; }
  else if (!email.validity.valid) { setAuthNote('authEmail', 'Enter a full email address, like you@example.com.', 'error'); first = email; }
  if (!password.value) { setAuthNote('authPassword', create ? `Choose a password of at least ${MIN_PASSWORD} characters.` : 'Enter your password.', 'error'); first = first || password; }
  else if (create && password.value.length < MIN_PASSWORD) { setAuthNote('authPassword', `Use at least ${MIN_PASSWORD} characters. You have ${password.value.length}.`, 'error'); first = first || password; }
  return first;
}

function initAuthEvents() {
  $('authSignIn').addEventListener('click', () => setAuthMode('signin'));
  $('register').addEventListener('click', () => setAuthMode('create'));
  $('authReveal').addEventListener('click', () => revealPassword($('authPassword').type === 'password'));
  $('authEmail').addEventListener('input', () => setAuthNote('authEmail', ''));
  $('authPassword').addEventListener('input', updatePasswordHint);

  $('authform').addEventListener('submit', async event => {
    event.preventDefault();
    const create = $('auth').dataset.mode === 'create';
    const message = $('authmessage');
    setMessage(message, '');
    const wrong = checkAuthFields(create);
    if (wrong) { wrong.focus(); return; }
    const credentials = { email: $('authEmail').value.trim(), password: $('authPassword').value };
    const buttons = $('auth').querySelectorAll('button');
    buttons.forEach(b => { b.disabled = true; });
    $('loginBtn').setAttribute('aria-busy', 'true');
    $('loginLabel').textContent = create ? 'Creating account…' : 'Signing in…';
    let failed = null;
    try {
      if (create) await jsonRequest('/auth/register', 'POST', credentials);
      await jsonRequest('/auth/login', 'POST', credentials);
      await afterLogin();
    } catch (err) {
      failed = err;
    } finally {
      buttons.forEach(b => { b.disabled = false; });
      $('loginBtn').removeAttribute('aria-busy');
      $('loginLabel').textContent = create ? 'Create account' : 'Sign in';
    }
    if (!failed) return;
    if (create && failed.status === 409) {
      setAuthMode('signin');
      setMessage(message, 'That email already has an account. Sign in instead.', 'error');
      $('authPassword').select();
    } else if (!create && failed.status === 401) {
      setMessage(message, 'That email and password don’t match. Check both and try again.', 'error');
      $('authPassword').select();
    } else {
      setMessage(message, failed.message, 'error');
    }
  });

  const logout = async () => {
    try { await request('/auth/logout', { method: 'POST' }); } catch (e) {}
    setSignedIn(null);
    setMessage($('authmessage'), 'Signed out.', 'ok');
    $('authform').email.focus();
  };
  $('sideLogout').addEventListener('click', logout);
  $('drawerLogout').addEventListener('click', logout);
  $('profileLogout').addEventListener('click', logout);
}

/* ==========================================================================
   Navigation: sidebar, mobile adaptive pill, drawer, quick create, bottom search
   ========================================================================== */
const NAV_ITEMS = [
  { view: 'home', label: 'Home', icon: 'home' },
  { view: 'projects', label: 'Projects', icon: 'projects' },
  { view: 'create', label: 'Create', icon: 'create' },
  { view: 'search', label: 'Search', icon: 'search' },
  { view: 'profile', label: 'Profile', icon: 'profile' }
];

function buildNav() {
  const side = $('sideNav');
  const drawer = $('drawerNav');
  const adaptive = $('adaptive');
  clear(side); clear(drawer); clear(adaptive);

  for (const item of NAV_ITEMS) {
    const sideBtn = h('button', { type: 'button', class: 'nav-link', 'data-nav': item.view, 'data-longpress': 'nav' },
      h('span', { class: 'nav-icon' }, icon(item.icon)),
      h('span', { text: item.label })
    );
    sideBtn.addEventListener('click', () => { navigate(item.view); });
    attachLongPress(sideBtn, () => shortcutItemsForNav(item.view));
    side.appendChild(sideBtn);

    const drawerBtn = h('button', { type: 'button', class: 'nav-link', 'data-nav': item.view },
      h('span', { class: 'nav-icon' }, icon(item.icon)),
      h('span', { text: item.label })
    );
    drawerBtn.addEventListener('click', () => { closeDrawer(false); navigate(item.view); });
    drawer.appendChild(drawerBtn);
  }

  for (const item of NAV_ITEMS) {
    if (item.view === 'create') continue; /* the Create FAB replaces the plain Create tab in the adaptive pill */
    if (item.view === 'search') {
      const toggle = h('button', {
        type: 'button', id: 'quickToggle', class: 'adaptive-item create-fab', 'aria-label': 'Create menu',
        'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': 'quickPanel', 'data-no-swipe': 'true'
      }, h('span', { class: 'nav-icon' }, icon('plus')), h('span', { class: 'nav-label', text: 'Create' }));
      toggle.addEventListener('click', () => {
        if (suppressClickActive()) return;
        toggleQuickPanel();
      });
      attachLongPress(toggle, () => shortcutItemsForNav('create'));
      adaptive.appendChild(toggle);
    }
    const isSearch = item.view === 'search';
    const btn = h('button', {
      type: 'button', id: isSearch ? 'findToggle' : `nav-${item.view}`, class: 'adaptive-item',
      'data-nav': item.view, 'aria-label': item.label, 'data-no-swipe': 'true',
      ...(isSearch ? { 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': 'findPanel' } : {})
    }, h('span', { class: 'nav-icon' }, icon(item.icon)), h('span', { class: 'nav-label', text: item.label }));
    btn.addEventListener('click', () => {
      if (suppressClickActive()) return;
      if (isSearch) { toggleFindPanel(); return; }
      closeTransientPanels();
      if (isSearch) {} // handled above
      if (item.view === 'search') return;
      navigate(item.view);
    });
    attachLongPress(btn, () => shortcutItemsForNav(item.view));
    adaptive.appendChild(btn);
  }
}

async function signOutCurrent() {
  try { await request('/auth/logout', { method: 'POST' }); } catch (e) {}
  setSignedIn(null);
  setMessage($('authmessage'), 'Signed out.', 'ok');
  if ($('authform').email) $('authform').email.focus();
}

function buildQuickPanel() {
  const panel = $('quickPanel');
  clear(panel);
  const entries = [
    { label: 'Upload video', icon: 'upload', run: () => { closeQuickPanel(false); openImportModal(); } },
    { label: 'Open Create view', icon: 'create', run: () => { closeQuickPanel(false); navigate('create'); } },
    { label: 'Browse projects', icon: 'projects', run: () => { closeQuickPanel(false); navigate('projects'); } },
    { label: 'Search clips & transcripts', icon: 'search', run: () => { closeQuickPanel(false); navigate('search'); window.setTimeout(() => $('globalSearch').focus(), 70); } }
  ];
  for (const entry of entries) {
    const btn = h('button', { type: 'button', role: 'menuitem' }, icon(entry.icon), h('span', { text: entry.label }));
    btn.addEventListener('click', entry.run);
    panel.appendChild(btn);
  }
}

function toggleQuickPanel() {
  if (app.ui.quickOpen) closeQuickPanel(true); else openQuickPanel();
}
function openQuickPanel() {
  closeFindPanel(false);
  closeShortcutMenu(false);
  app.ui.quickOpen = true;
  const panel = $('quickPanel');
  panel.hidden = false;
  const toggle = $('quickToggle');
  if (toggle) toggle.setAttribute('aria-expanded', 'true');
  const first = panel.querySelector('[role=menuitem]');
  if (first) first.focus();
}
function closeQuickPanel(returnFocus) {
  if (!app.ui.quickOpen && $('quickPanel').hidden) return;
  app.ui.quickOpen = false;
  $('quickPanel').hidden = true;
  const toggle = $('quickToggle');
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
  if (returnFocus && toggle && document.activeElement && $('quickPanel').contains(document.activeElement)) toggle.focus();
}

function toggleFindPanel() {
  if (app.ui.findOpen) closeFindPanel(true); else openFindPanel();
}
function openFindPanel() {
  closeQuickPanel(false);
  closeShortcutMenu(false);
  app.ui.findOpen = true;
  $('findPanel').hidden = false;
  $('findToggle').setAttribute('aria-expanded', 'true');
  renderFindResults();
  window.setTimeout(() => $('projectSearch').focus(), 20);
}
function closeFindPanel(returnFocus) {
  if (!app.ui.findOpen && $('findPanel').hidden) return;
  app.ui.findOpen = false;
  $('findPanel').hidden = true;
  const toggle = $('findToggle');
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
  if (returnFocus && toggle) toggle.focus();
}

function closeTransientPanels() {
  closeQuickPanel(false);
  closeFindPanel(false);
  closeShortcutMenu(false);
}

function renderFindResults() {
  const list = $('findResults');
  if (!list) return;
  const input = $('projectSearch');
  const q = (input ? input.value : '').trim().toLowerCase();
  clear(list);
  if (!app.projectsLoaded) {
    list.append(h('p', { class: 'find-empty', text: 'Loading projects…' }));
    return;
  }
  const matches = app.projects.filter(p => !q || p.id.toLowerCase().includes(q) || String(p.status).toLowerCase().includes(q));
  if (!matches.length) {
    list.append(h('p', { class: 'find-empty', text: app.projects.length ? 'No matching projects.' : 'No projects yet.' }));
    return;
  }
  for (const project of matches.slice(0, 6)) {
    const btn = h('button', { type: 'button' },
      h('span', { class: 'card-title', text: `Project ${project.id.slice(0, 8)}` }),
      h('span', { class: 'find-meta', text: `${String(project.status).replace('_', ' ')}${project.error ? ' — ' + project.error : ''}` })
    );
    btn.addEventListener('click', () => {
      closeFindPanel(false);
      if (project.status === 'complete') enterEditor(project.id, 1);
      else navigate('projects');
    });
    list.appendChild(btn);
  }
  if (matches.length > 6) list.append(h('p', { class: 'find-empty', text: `+${matches.length - 6} more — open full search.` }));
}

async function runFullSearchFromFind() {
  const q = $('projectSearch').value.trim();
  closeFindPanel(false);
  await navigate('search');
  $('globalSearch').value = q;
  app.search.query = q;
  runGlobalSearch();
  $('globalSearch').focus();
}

function openDrawer() {
  if (app.ui.drawerOpen) return;
  app.ui.lastFocus = document.activeElement;
  app.ui.drawerOpen = true;
  const drawer = $('navDrawer');
  const backdrop = $('drawerBackdrop');
  backdrop.hidden = false;
  void backdrop.offsetWidth;
  backdrop.classList.add('open');
  void drawer.offsetWidth;
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  $('menuBtn').setAttribute('aria-expanded', 'true');
  document.body.classList.add('drawer-open');
  window.setTimeout(() => $('drawerClose').focus(), 40);
}
function closeDrawer(returnFocus = true) {
  if (!app.ui.drawerOpen) { $('drawerBackdrop').hidden = true; $('drawerBackdrop').classList.remove('open'); $('navDrawer').classList.remove('open'); $('navDrawer').setAttribute('aria-hidden', 'true'); return; }
  app.ui.drawerOpen = false;
  const drawer = $('navDrawer');
  const backdrop = $('drawerBackdrop');
  drawer.classList.remove('open');
  backdrop.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  $('menuBtn').setAttribute('aria-expanded', 'false');
  document.body.classList.remove('drawer-open');
  window.setTimeout(() => { if (!app.ui.drawerOpen) backdrop.hidden = true; }, reduceMotion ? 0 : 260);
  if (returnFocus && $('menuBtn')) $('menuBtn').focus();
}

function trapFocus(container, event) {
  if (event.key !== 'Tab') return;
  const focusables = Array.from(container.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])'))
    .filter(el => el.offsetParent !== null || el === document.activeElement);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

/* Long-press shortcuts */
let lpSuppressUntil = 0;
function suppressClickActive() { return performance.now() < lpSuppressUntil; }

function attachLongPress(el, getItems) {
  let timer = null, startX = 0, startY = 0;
  const cancelTimer = () => {
    if (timer) { window.clearTimeout(timer); timer = null; }
    el.classList.remove('longpress-arming');
  };
  el.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('input,select,textarea,a')) return;
    cancelTimer();
    startX = event.clientX; startY = event.clientY;
    el.classList.add('longpress-arming');
    timer = window.setTimeout(() => {
      timer = null;
      el.classList.remove('longpress-arming');
      lpSuppressUntil = performance.now() + 550;
      openShortcutMenu(getItems(), el, startX, startY);
    }, 550);
  });
  el.addEventListener('pointermove', event => {
    if (timer && (Math.abs(event.clientX - startX) > 8 || Math.abs(event.clientY - startY) > 8)) cancelTimer();
  });
  el.addEventListener('pointerup', cancelTimer);
  el.addEventListener('pointercancel', cancelTimer);
  el.addEventListener('pointerleave', () => { if (timer) cancelTimer(); });
  el.addEventListener('contextmenu', event => {
    event.preventDefault();
    cancelTimer();
    lpSuppressUntil = performance.now() + 550;
    const rect = el.getBoundingClientRect();
    openShortcutMenu(getItems(), el, rect.left + rect.width / 2, rect.bottom);
  });
  el.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      cancelTimer();
      lpSuppressUntil = performance.now() + 550;
      const rect = el.getBoundingClientRect();
      openShortcutMenu(getItems(), el, rect.left + rect.width / 2, rect.bottom);
    }
  });
}

function openShortcutMenu(items, anchor, x, y) {
  const menu = $('shortcutMenu');
  closeShortcutMenu(false);
  const available = (items || []).filter(item => item && typeof item.action === 'function');
  if (!available.length) return;
  clear(menu);
  menu.appendChild(h('div', { class: 'shortcut-hint', text: 'Shortcuts' }));
  for (const item of available) {
    const btn = h('button', { type: 'button', role: 'menuitem' }, item.icon ? icon(item.icon) : null, h('span', { text: item.label }));
    btn.addEventListener('click', () => { closeShortcutMenu(false); item.action(); });
    menu.appendChild(btn);
  }
  menu.hidden = false;
  app.ui.shortcutOpen = true;
  app.ui.shortcutReturnFocus = anchor && typeof anchor.focus === 'function' ? anchor : null;
  const width = menu.offsetWidth || 230;
  const height = menu.offsetHeight || 200;
  const left = clamp(Number.isFinite(x) ? x : window.innerWidth / 2, 8, Math.max(8, window.innerWidth - width - 8));
  const top = clamp(Number.isFinite(y) ? y : window.innerHeight / 2, 8, Math.max(8, window.innerHeight - height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  const first = menu.querySelector('[role=menuitem]');
  if (first) first.focus();
}

function closeShortcutMenu(returnFocus = true) {
  const menu = $('shortcutMenu');
  if (!menu || menu.hidden) { app.ui.shortcutOpen = false; return; }
  const wasOpen = app.ui.shortcutOpen;
  app.ui.shortcutOpen = false;
  menu.hidden = true;
  clear(menu);
  if (returnFocus && wasOpen && app.ui.shortcutReturnFocus && document.body.contains(app.ui.shortcutReturnFocus)) {
    app.ui.shortcutReturnFocus.focus();
  }
  app.ui.shortcutReturnFocus = null;
}

function shortcutItemsForNav(view) {
  const items = [];
  if (view === 'home') {
    items.push({ label: 'Refresh dashboard', icon: 'sparkle', action: () => { refreshData({ silent: false }).then(ok => { if (ok) announce('Dashboard refreshed from the local API.', 'ok'); }); } });
    items.push({ label: 'Open Projects', icon: 'projects', action: () => navigate('projects') });
    items.push({ label: 'New project', icon: 'plus', action: () => openImportModal() });
  } else if (view === 'projects') {
    items.push({ label: 'Refresh projects', icon: 'sparkle', action: () => { setMessage($('projectsMessage'), 'Refreshing…'); refreshData({ silent: false }).then(ok => { if (ok) announce('Projects refreshed.', 'ok'); }); } });
    items.push({ label: 'New project', icon: 'plus', action: () => openImportModal() });
    items.push({ label: 'Open Create view', icon: 'create', action: () => navigate('create') });
  } else if (view === 'create') {
    items.push({ label: 'Upload video', icon: 'upload', action: () => openImportModal() });
    items.push({ label: 'Browse projects', icon: 'projects', action: () => navigate('projects') });
  } else if (view === 'search') {
    items.push({ label: 'Focus search field', icon: 'search', action: async () => { await navigate('search'); $('globalSearch').focus(); } });
    items.push({ label: 'Clear search', icon: 'close', action: async () => { $('globalSearch').value = ''; app.search.query = ''; await navigate('search'); runGlobalSearch(); } });
  } else if (view === 'profile') {
    items.push({ label: 'Refresh account data', icon: 'sparkle', action: () => { refreshData({ silent: false }).then(ok => { if (ok) { refreshAccountOnly(); announce('Account data refreshed.', 'ok'); } }); } });
    items.push({ label: 'Log out', icon: 'back', action: () => { $('sideLogout').click(); } });
  }
  return items;
}

/* Dashboard swipe between views + editor gesture-safe swipe back */
function initSwipeGestures() {
  const dash = { tracking: false, id: null, sx: 0, sy: 0, st: 0, horizontal: false, viewEl: null, startView: null };
  const downAllowed = event => {
    if (!app.signedIn || app.view === 'editor') return false;
    if (document.querySelector('dialog[open]') || app.ui.drawerOpen || app.ui.sheet || app.ui.quickOpen || app.ui.findOpen || app.ui.shortcutOpen) return false;
    if (event.pointerType === 'mouse' && event.button !== 0) return false;
    if (event.pointerType !== 'mouse' && event.isPrimary === false) return false;
    if (event.target.closest('input,textarea,select,button,a,label,video,canvas,[role=tab],[contenteditable],[data-no-swipe],dialog')) return false;
    return true;
  };
  $('main').addEventListener('pointerdown', event => {
    if (!downAllowed(event)) return;
    dash.tracking = true; dash.id = event.pointerId; dash.sx = event.clientX; dash.sy = event.clientY;
    dash.st = performance.now(); dash.horizontal = false; dash.startView = app.view;
    dash.viewEl = document.querySelector(`#view-${app.view}`);
  });
  window.addEventListener('pointermove', event => {
    if (!dash.tracking || event.pointerId !== dash.id) return;
    const dx = event.clientX - dash.sx, dy = event.clientY - dash.sy;
    if (!dash.horizontal) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) dash.horizontal = true;
      else if (Math.abs(dy) > 14) { dash.tracking = false; return; }
    }
    if (dash.horizontal) {
      if (event.cancelable) event.preventDefault();
      if (!reduceMotion && dash.viewEl) {
        dash.viewEl.style.transform = `translateX(${clamp(dx * 0.22, -28, 28)}px)`;
        dash.viewEl.style.opacity = String(1 - Math.min(0.18, Math.abs(dx) / 900));
      }
    }
  }, { passive: false });
  const finish = event => {
    if (!dash.tracking || event.pointerId !== dash.id) return;
    dash.tracking = false;
    const dx = event.clientX - dash.sx, dy = event.clientY - dash.sy;
    const dt = performance.now() - dash.st;
    if (dash.viewEl) { dash.viewEl.style.transform = ''; dash.viewEl.style.opacity = ''; }
    const viewEl = dash.viewEl, startView = dash.startView; dash.viewEl = null; dash.startView = null;
    if (!dash.horizontal || viewEl == null) return;
    if (Math.abs(dx) >= 72 && Math.abs(dx) > Math.abs(dy) * 1.3 && dt < 900 && app.view === startView && app.view !== 'editor') {
      const idx = VIEW_ORDER.indexOf(app.view);
      const target = dx < 0 ? idx + 1 : idx - 1;
      if (target >= 0 && target < VIEW_ORDER.length) navigate(VIEW_ORDER[target]);
    }
    dash.horizontal = false;
  };
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', event => {
    if (!dash.tracking || event.pointerId !== dash.id) return;
    dash.tracking = false; dash.horizontal = false;
    if (dash.viewEl) { dash.viewEl.style.transform = ''; dash.viewEl.style.opacity = ''; }
    dash.viewEl = null;
  });

  const back = { tracking: false, id: null, sx: 0, sy: 0, st: 0, horizontal: false };
  $('editorCommandBar').addEventListener('pointerdown', event => {
    if (app.view !== 'editor' || !app.editor) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (event.target.closest('button,select,input,a,label,[role=button]')) return;
    back.tracking = true; back.id = event.pointerId; back.sx = event.clientX; back.sy = event.clientY; back.st = performance.now(); back.horizontal = false;
  });
  window.addEventListener('pointermove', event => {
    if (!back.tracking || event.pointerId !== back.id) return;
    const dx = event.clientX - back.sx, dy = event.clientY - back.sy;
    if (!back.horizontal && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) back.horizontal = true;
    if (back.horizontal && event.cancelable) event.preventDefault();
  }, { passive: false });
  const finishBack = event => {
    if (!back.tracking || event.pointerId !== back.id) return;
    back.tracking = false;
    const dx = event.clientX - back.sx, dy = event.clientY - back.sy, dt = performance.now() - back.st;
    if (back.horizontal && dx >= 72 && Math.abs(dy) < 80 && dt < 900 && app.view === 'editor') {
      back.horizontal = false;
      exitEditor();
    }
    back.horizontal = false;
  };
  window.addEventListener('pointerup', finishBack);
  window.addEventListener('pointercancel', event => { if (back.tracking && event.pointerId === back.id) { back.tracking = false; back.horizontal = false; } });
}

function initNavigation() {
  buildNav();
  buildQuickPanel();

  $('menuBtn').addEventListener('click', openDrawer);
  $('drawerClose').addEventListener('click', () => closeDrawer(true));
  $('drawerBackdrop').addEventListener('click', () => closeDrawer(true));
  $('navDrawer').addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeDrawer(true); return; }
    trapFocus($('navDrawer'), event);
  });
  document.querySelectorAll('[data-nav]').forEach(btn => {
    if (btn.closest('#sideNav') || btn.closest('#drawerNav')) return;
    btn.addEventListener('click', () => { if (suppressClickActive()) return; });
  });
  $('sideBrand').addEventListener('click', event => { event.preventDefault(); navigate('home'); });
  if ($('mobileBrand')) $('mobileBrand').addEventListener('click', event => { event.preventDefault(); navigate('home'); });
  if ($('drawerBrand')) $('drawerBrand').addEventListener('click', event => { event.preventDefault(); closeDrawer(false); navigate('home'); });

  $('quickPanel').addEventListener('keydown', event => {
    const items = Array.from($('quickPanel').querySelectorAll('[role=menuitem]'));
    const idx = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') { event.preventDefault(); items[(idx + 1) % items.length].focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
    else if (event.key === 'Home') { event.preventDefault(); items[0].focus(); }
    else if (event.key === 'End') { event.preventDefault(); items[items.length - 1].focus(); }
    else if (event.key === 'Escape') { event.preventDefault(); closeQuickPanel(true); }
  });

  $('findClose').addEventListener('click', () => closeFindPanel(true));
  $('projectSearch').addEventListener('input', renderFindResults);
  $('projectSearch').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); runFullSearchFromFind(); }
    else if (event.key === 'Escape') { event.preventDefault(); closeFindPanel(true); }
  });
  $('findOpenFull').addEventListener('click', runFullSearchFromFind);

  $('drawerBackdrop').hidden = true;
  $('navDrawer').addEventListener('contextmenu', event => event.preventDefault());
  $('shortcutMenu').addEventListener('keydown', event => {
    const items = Array.from($('shortcutMenu').querySelectorAll('[role=menuitem]'));
    const idx = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown') { event.preventDefault(); items[(idx + 1) % items.length].focus(); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
    else if (event.key === 'Home') { event.preventDefault(); items[0].focus(); }
    else if (event.key === 'End') { event.preventDefault(); items[items.length - 1].focus(); }
    else if (event.key === 'Escape') { event.preventDefault(); closeShortcutMenu(true); }
    else if (event.key === 'Tab') { closeShortcutMenu(false); }
  });

  document.addEventListener('pointerdown', event => {
    if (app.ui.quickOpen && !event.target.closest('#quickPanel') && !event.target.closest('#quickToggle')) closeQuickPanel(false);
    if (app.ui.findOpen && !event.target.closest('#findPanel') && !event.target.closest('#findToggle')) closeFindPanel(false);
    if (app.ui.shortcutOpen && !event.target.closest('#shortcutMenu')) closeShortcutMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (app.ui.shortcutOpen) { closeShortcutMenu(true); return; }
      if (app.ui.quickOpen) { closeQuickPanel(true); return; }
      if (app.ui.findOpen) { closeFindPanel(true); return; }
      if (app.ui.drawerOpen) { closeDrawer(true); return; }
      if (app.ui.sheet) { closeEditorSheets(); return; }
    }
    if (!app.signedIn) return;
    if ((event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) && document.activeElement && document.activeElement.closest) {
      const lp = document.activeElement.closest('.adaptive-item,.nav-link,.clip-open');
      if (lp) return;
    }
  });
  window.addEventListener('resize', () => {
    closeShortcutMenu(false);
    if (window.innerWidth > 1040 && app.ui.sheet) closeEditorSheets();
  });
  window.addEventListener('scroll', () => {
    if (app.ui.shortcutOpen) closeShortcutMenu(false);
    updateScrollChrome();
  }, { passive: true });
  initSwipeGestures();
  updateScrollChrome();
}

function updateScrollChrome() {
  const y = window.scrollY || 0;
  const adaptive = $('adaptive');
  if (adaptive) {
    if (y <= 60) adaptive.classList.remove('compact');
    else if (y > lastScrollY + 10) adaptive.classList.add('compact');
    else if (y < lastScrollY - 10) adaptive.classList.remove('compact');
  }
  const topBar = $('topBar');
  if (topBar) topBar.classList.toggle('collapsed', y > 48);
  lastScrollY = y;
}
let lastScrollY = 0;

/* ==========================================================================
   Dashboard views: Home, Projects, Create, Search, Profile
   ========================================================================== */
const STATUS_LABELS = { queued: 'Queued', processing: 'Processing', complete: 'Complete', failed: 'Failed', needs_source: 'Needs source file', needs_audience: 'Needs audience', planned: 'Planned', ready_manual: 'Ready (manual)', cancelled: 'Cancelled' };
function statusPill(status) {
  return h('span', { class: 'status-pill', 'data-status': status, text: STATUS_LABELS[status] || String(status) });
}
function scoreValue(clip) {
  const v = Number.isFinite(clip.rank) ? clip.rank : Number.isFinite(clip.score) ? clip.score : null;
  return v;
}
function clipDuration(clip) { return Math.max(0, Number(clip.end) - Number(clip.start)); }
function projectCounts() {
  const counts = { total: app.projects.length, complete: 0, active: 0, failed: 0 };
  for (const p of app.projects) {
    if (p.status === 'complete') counts.complete++;
    else if (p.status === 'failed' || p.status === 'needs_source') counts.failed++;
    else counts.active++;
  }
  return counts;
}

function statCard(label, value, sub, extra) {
  return h('div', { class: 'stat-card' },
    h('span', { class: 'stat-label', text: label }),
    h('span', { class: 'stat-value', text: value }),
    h('span', { class: 'stat-sub', text: sub }),
    extra || null
  );
}

function renderHome() {
  const user = app.user;
  const counts = projectCounts();
  $('homeWelcome').textContent = user
    ? `Signed in as ${user.email} ${user.free_mode !== false ? 'in Free Studio' : 'on the ' + user.plan + ' plan'}. ${counts.total} project${counts.total === 1 ? '' : 's'} stored locally${app.lastRefreshError ? ' · last refresh failed' : ''}.`
    : 'Loading workspace…';
  const stats = $('homeStats');
  clear(stats);
  if (user && user.free_mode === false) {
    const pct = usagePercent(user);
    stats.append(statCard('Monthly usage', `${user.used} / ${user.allowance} min`, `${user.remaining} min remaining · ${user.plan} plan`,
      h('div', { class: `progress${user.remaining <= user.allowance * 0.1 ? ' warn' : ''}`, role: 'progressbar', 'aria-label': 'Monthly usage', 'aria-valuemin': '0', 'aria-valuemax': String(user.allowance), 'aria-valuenow': String(user.used) }, h('span', { style: { width: `${pct}%` } }))
    ));
  } else {
    stats.append(statCard('Studio access', 'Free', 'Subject to engine capacity'));
  }
  stats.append(statCard('Projects', String(counts.total), `${counts.complete} complete · ${counts.active} active · ${counts.failed} failed`));
  const planCount = app.plans.filter(p => p.status === 'planned' || p.status === 'ready_manual').length;
  stats.append(statCard('Manual plans', String(app.plans.length), `${planCount} awaiting manual posting · metadata only`));

  const recent = $('homeRecent');
  clear(recent);
  if (!app.projectsLoaded) {
    recent.append(h('p', { class: 'muted small', text: app.lastRefreshError ? `Could not load projects: ${app.lastRefreshError}` : 'Loading projects…' }));
    return;
  }
  if (!app.projects.length) {
    const empty = h('div', { class: 'empty-state' },
      h('img', { class: 'empty-brand-mark', src: '/assets/brand/clipper-mark.png', alt: '', width: 36, height: 36, 'aria-hidden': 'true' }),
      h('strong', { text: 'No projects yet' }),
      h('span', { text: 'Upload a local video to create your first project.' })
    );
    const btn = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'New project' });
    btn.addEventListener('click', openImportModal);
    empty.appendChild(btn);
    recent.appendChild(empty);
    return;
  }
  for (const project of app.projects.slice(0, 3)) {
    const card = h('div', { class: 'card' },
      h('div', { class: 'card-row' },
        h('div', { style: { display: 'grid', gap: '3px', minWidth: '0' } },
          h('span', { class: 'card-title', text: `Project ${project.id.slice(0, 8)}` }),
          h('span', { class: 'card-meta mono small', text: project.id })
        ),
        statusPill(project.status)
      )
    );
    if (project.error) card.appendChild(h('p', { class: 'small', style: { color: 'var(--danger)' }, text: project.error }));
    const actions = h('div', { class: 'card-actions' });
    if (project.status === 'complete') {
      const open = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Open studio' });
      open.addEventListener('click', () => enterEditor(project.id, 1));
      actions.appendChild(open);
    } else {
      const view = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'View status' });
      view.addEventListener('click', () => navigate('projects'));
      actions.appendChild(view);
    }
    card.appendChild(actions);
    recent.appendChild(card);
  }
}

function makeProjectCard(project, opts = {}) {
  const card = h('article', { class: 'card project-card', 'data-project-id': project.id });
  const head = h('div', { class: 'card-row' },
    h('div', { style: { display: 'grid', gap: '3px', minWidth: '0' } },
      h('span', { class: 'card-title', text: `Project ${project.id.slice(0, 8)}` }),
      h('span', { class: 'card-meta mono small', text: project.id })
    ),
    statusPill(project.status)
  );
  card.appendChild(head);
  if (project.error) card.appendChild(h('p', { class: 'small', style: { color: 'var(--danger)' }, text: project.error }));
  const actions = h('div', { class: 'card-actions' });
  if (project.status === 'complete') {
    const open = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Open studio' });
    open.addEventListener('click', () => {
      if (suppressClickActive()) return;
      enterEditor(project.id, 1);
    });
    attachLongPress(open, () => [
      { label: 'Open in studio', icon: 'projects', action: () => enterEditor(project.id, 1) },
      { label: 'Copy project ID', icon: 'share', action: async () => { const ok = await copyText(project.id); announce(ok ? 'Project ID copied.' : 'Could not copy project ID.', ok ? 'ok' : 'error'); } }
    ]);
    actions.appendChild(open);
  } else if (project.status === 'needs_source') {
    actions.appendChild(h('span', { class: 'small muted', text: project.error || 'Upload a video file you own or are authorized to edit.' }));
  } else if (project.status === 'failed') {
    actions.appendChild(h('span', { class: 'small muted', text: 'Processing failed. Review the error above and retry with valid local dependencies/input.' }));
  } else {
    actions.appendChild(h('span', { class: 'small muted', text: 'Auto-refreshing job status from the local API…' }));
  }
  const copyBtn = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Copy ID' });
  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(project.id);
    announce(ok ? 'Project ID copied.' : 'Could not copy project ID.', ok ? 'ok' : 'error');
  });
  actions.appendChild(copyBtn);
  card.appendChild(actions);
  return card;
}

function renderProjects() {
  const root = $('jobs');
  clear(root);
  if (!app.projectsLoaded) {
    root.appendChild(h('div', { class: 'empty-state' }, h('span', { text: app.lastRefreshError ? `Could not load projects: ${app.lastRefreshError}` : 'Loading projects…' })));
  } else if (!app.projects.length) {
    const empty = h('div', { class: 'empty-state' },
      h('img', { class: 'empty-brand-mark', src: '/assets/brand/clipper-mark.png', alt: '', width: 36, height: 36, 'aria-hidden': 'true' }),
      h('strong', { text: 'No projects yet' }),
      h('span', { text: 'Upload a local video to generate clips. Projects are private to your account.' })
    );
    const btn = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'New project' });
    btn.addEventListener('click', openImportModal);
    empty.appendChild(btn);
    root.appendChild(empty);
  } else {
    for (const project of app.projects) root.appendChild(makeProjectCard(project));
  }
  renderPlansList();
}

function renderPlansList() {
  const root = $('plansList');
  clear(root);
  if (!app.plansLoaded) { root.appendChild(h('p', { class: 'muted small', text: 'Loading publishing plans…' })); return; }
  if (!app.plans.length) { root.appendChild(h('p', { class: 'muted small', text: 'No manual publishing plans yet. Create one from the editor’s Export dialog.' })); return; }
  for (const plan of app.plans) {
    const card = h('div', { class: 'card' },
      h('div', { class: 'card-row' },
        h('span', { class: 'card-title', text: `${PLATFORM_LABELS[plan.platform] || plan.platform} · ${plan.status}` }),
        statusPill(plan.status)
      ),
      h('div', { class: 'card-meta' },
        h('span', { text: `Scheduled ${formatLocalDateTime(plan.scheduled_at)}` }),
        h('span', { text: `Project ${String(plan.project).slice(0, 8)} · Clip ${plan.clip}` })
      ),
      plan.caption ? h('p', { class: 'small muted', text: plan.caption }) : null
    );
    if ((plan.status === 'planned' || plan.status === 'needs_audience') || plan.status === 'ready_manual') {
      const cancelBtn = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Cancel plan' });
      const msg = h('p', { class: 'small form-message' });
      cancelBtn.addEventListener('click', async () => {
        cancelBtn.disabled = true;
        try {
          await request(`/publishing/${plan.id}`, { method: 'DELETE' });
          setMessage(msg, 'Plan cancelled.', 'ok');
          await refreshData({ silent: true });
          if (app.view === 'projects') renderProjects();
          announce('Publishing plan cancelled.', 'ok');
        } catch (e) {
          cancelBtn.disabled = false;
          setMessage(msg, e.message, 'error');
        }
      });
      const actions = h('div', { class: 'card-actions' }, cancelBtn);
      card.appendChild(actions);
      card.appendChild(msg);
    }
    root.appendChild(card);
  }
}

function renderCreate() {
  const root = $('createJobs');
  clear(root);
  if (!app.projectsLoaded) { root.appendChild(h('p', { class: 'muted small', text: 'Loading jobs…' })); return; }
  if (!app.projects.length) {
    const empty = h('div', { class: 'empty-state' },
      h('img', { class: 'empty-brand-mark', src: '/assets/brand/clipper-mark.png', alt: '', width: 36, height: 36, 'aria-hidden': 'true' }),
      h('strong', { text: 'No jobs yet' }),
      h('span', { text: 'Open import to upload a local video.' })
    );
    const btn = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Open import' });
    btn.addEventListener('click', openImportModal);
    empty.appendChild(btn);
    root.appendChild(empty);
    return;
  }
  for (const project of app.projects.slice(0, 8)) {
    const row = h('div', { class: 'card' },
      h('div', { class: 'card-row' },
        h('div', { style: { display: 'grid', gap: '2px', minWidth: '0' } },
          h('span', { class: 'card-title', text: `Project ${project.id.slice(0, 8)}` }),
          h('span', { class: 'card-meta mono small', text: project.id })
        ),
        statusPill(project.status)
      )
    );
    if (project.error) row.appendChild(h('p', { class: 'small', style: { color: 'var(--danger)' }, text: project.error }));
    if (project.status === 'complete') {
      const open = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Open studio' });
      open.addEventListener('click', () => enterEditor(project.id, 1));
      row.appendChild(h('div', { class: 'card-actions' }, open));
    }
    root.appendChild(row);
  }
}

/* Search */
function buildProjectMatchList(projects) {
  const stack = h('div', { class: 'stack' });
  for (const project of projects) {
    const card = h('div', { class: 'card' },
      h('div', { class: 'card-row' },
        h('div', { style: { display: 'grid', gap: '2px', minWidth: '0' } },
          h('span', { class: 'card-title', text: `Project ${project.id.slice(0, 8)}` }),
          h('span', { class: 'card-meta mono small', text: project.id })
        ),
        statusPill(project.status)
      )
    );
    if (project.error) card.appendChild(h('p', { class: 'small', style: { color: 'var(--danger)' }, text: project.error }));
    const actions = h('div', { class: 'card-actions' });
    if (project.status === 'complete') {
      const open = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Open studio' });
      open.addEventListener('click', () => enterEditor(project.id, 1));
      actions.appendChild(open);
    } else {
      actions.appendChild(h('span', { class: 'small muted', text: STATUS_LABELS[project.status] || project.status }));
    }
    card.appendChild(actions);
    stack.appendChild(card);
  }
  return stack;
}

function buildClipSearchResult(result) {
  const clip = result.clip;
  const score = scoreValue(clip);
  const metaParts = [`Clip ${result.clipIndex}`, `Project ${result.projectId.slice(0, 8)}`, formatDuration(clipDuration(clip))];
  if (score != null) metaParts.push(`heuristic ${Math.round(score)}/100`);
  const card = h('div', { class: 'card' },
    h('div', { class: 'card-row' },
      h('span', { class: 'card-title', text: `Clip ${result.clipIndex} · Project ${result.projectId.slice(0, 8)}` }),
      h('div', { class: 'card-actions' },
        (() => { const b = h('button', { class: 'btn btn-primary btn-sm', type: 'button', text: 'Open in editor' }); b.addEventListener('click', () => enterEditor(result.projectId, result.clipIndex)); return b; })()
      )
    ),
    h('div', { class: 'card-meta' }, metaParts.map(t => h('span', { text: t }))),
    result.snippet ? h('p', { class: 'small muted', text: result.snippet }) : null
  );
  return card;
}

function renderSearchView() {
  const status = $('searchStatus');
  const root = $('searchResults');
  clear(root);
  const q = (app.search.query || '').trim();
  if (!app.projectsLoaded) {
    setMessage(status, app.lastRefreshError ? `Could not load projects: ${app.lastRefreshError}` : 'Loading projects…', app.lastRefreshError ? 'error' : '');
    return;
  }
  const ql = q.toLowerCase();
  const projectMatches = app.projects.filter(p => !ql || p.id.toLowerCase().includes(ql) || String(p.status).toLowerCase().includes(ql) || (String(p.error || '').toLowerCase().includes(ql)));
  if (!q) {
    setMessage(status, `Enter at least 2 characters to search clip transcripts — ${app.projects.length} project(s) loaded.`);
    const section = h('section', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h3', { text: `All projects (${app.projects.length})` })),
      app.projects.length ? buildProjectMatchList(app.projects) : h('p', { class: 'muted small', text: 'No projects yet.' })
    );
    root.appendChild(section);
    return;
  }
  if (app.search.loading) setMessage(status, `Searching real projects and clip transcripts for “${q}”…`);
  else if (app.search.error) setMessage(status, `Search failed: ${app.search.error}`, 'error');
  else setMessage(status, `Results for “${q}” · ${projectMatches.length} matching project(s)${app.search.results ? ` · ${app.search.results.length} matching clip(s)` : ''}.`);

  const projectSection = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', { text: `Matching projects (${projectMatches.length})` })),
    projectMatches.length ? buildProjectMatchList(projectMatches) : h('p', { class: 'muted small', text: 'No project IDs, statuses or errors match this query.' })
  );
  root.appendChild(projectSection);

  const clipSection = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', { text: 'Matching clips & transcripts' }))
  );
  if (q.length < 2) {
    clipSection.appendChild(h('p', { class: 'muted small', text: 'Type at least 2 characters to search clip transcripts.' }));
  } else if (app.search.loading) {
    clipSection.appendChild(h('p', { class: 'muted small', text: 'Scanning authorized clip manifests from completed projects…' }));
  } else if (app.search.error) {
    clipSection.appendChild(h('p', { class: 'form-message error', text: app.search.error }));
  } else if (app.search.results) {
    if (!app.search.results.length) clipSection.appendChild(h('p', { class: 'muted small', text: `No clips match “${q}”.` }));
    else {
      const stack = h('div', { class: 'stack' });
      for (const result of app.search.results) stack.appendChild(buildClipSearchResult(result));
      clipSection.appendChild(stack);
    }
    if (app.search.skipped && app.search.skipped.length) {
      clipSection.appendChild(h('p', { class: 'muted small', text: `${app.search.skipped.length} completed project(s) could not be loaded for clip search.` }));
    }
  } else {
    clipSection.appendChild(h('p', { class: 'muted small', text: 'Type at least 2 characters to search clip transcripts.' }));
  }
  root.appendChild(clipSection);
}

async function runGlobalSearch() {
  const q = (app.search.query || '').trim();
  const token = ++app.search.token;
  if (!app.signedIn) return;
  if (q.length < 2) {
    app.search.loading = false; app.search.results = null; app.search.error = null; app.search.skipped = [];
    if (app.view === 'search') renderSearchView();
    return;
  }
  app.search.loading = true; app.search.error = null;
  if (app.view === 'search') renderSearchView();
  try {
    const complete = app.projects.filter(p => p.status === 'complete');
    const skipped = [];
    await Promise.all(complete.map(async project => {
      if (app.clipCache.has(project.id)) return;
      try {
        const clips = await request(`/projects/${project.id}/clips`);
        app.clipCache.set(project.id, Array.isArray(clips) ? clips : []);
      } catch (e) {
        if (e.status !== 401) skipped.push(project.id);
      }
    }));
    if (token !== app.search.token) return;
    const ql = q.toLowerCase();
    const results = [];
    for (const project of complete) {
      const clips = app.clipCache.get(project.id) || [];
      clips.forEach((clip, index) => {
        const text = (clip.words || []).map(w => w.text).join(' ').replace(/\s+/g, ' ').trim();
        const haystack = `clip ${index + 1} project ${project.id} ${text}`.toLowerCase();
        if (!haystack.includes(ql)) return;
        const textLower = text.toLowerCase();
        const pos = textLower.indexOf(ql);
        let snippet = text;
        if (pos >= 0) {
          const start = Math.max(0, pos - 60);
          const end = Math.min(text.length, pos + Math.max(90, ql.length + 70));
          snippet = `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
        }
        results.push({ projectId: project.id, clipIndex: index + 1, clip, snippet, hasTextMatch: pos >= 0 });
      });
    }
    results.sort((a, b) => (Number(b.hasTextMatch) - Number(a.hasTextMatch)) || ((scoreValue(b.clip) ?? -1) - (scoreValue(a.clip) ?? -1)));
    if (token !== app.search.token) return;
    app.search.results = results;
    app.search.skipped = skipped;
    app.search.loading = false;
    app.search.error = null;
    if (app.view === 'search') renderSearchView();
  } catch (e) {
    if (token !== app.search.token) return;
    app.search.loading = false;
    app.search.error = e.message;
    if (e.status !== 401 && app.view === 'search') renderSearchView();
  }
}

function renderProfile() {
  const root = $('profileContent');
  clear(root);
  const user = app.user;
  if (!user) { root.appendChild(h('p', { class: 'muted', text: 'Loading account…' })); return; }
  const counts = projectCounts();
  const pct = usagePercent(user);

  const account = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', { text: 'Account' }), h('span', { class: 'badge', text: 'GET /auth/me' })),
    h('dl', { class: 'detail-list' },
      h('div', {}, h('dt', { text: 'Email' }), h('dd', { text: user.email })),
      ...(user.free_mode !== false ? [h('div', {}, h('dt', { text: 'Access' }), h('dd', { text: 'Free Studio' }))] : [h('div', {}, h('dt', { text: 'Plan' }), h('dd', { text: user.plan })),
      h('div', {}, h('dt', { text: 'Used minutes' }), h('dd', { class: 'mono', text: String(user.used) })),
      h('div', {}, h('dt', { text: 'Plan allowance' }), h('dd', { class: 'mono', text: `${user.allowance} min` })),
      h('div', {}, h('dt', { text: 'Remaining' }), h('dd', { class: 'mono', text: `${user.remaining} min` }))])
    ),
    user.free_mode === false ? h('div', { style: { marginTop: '14px', display: 'grid', gap: '6px' } },
      h('div', { class: `progress${user.remaining <= user.allowance * 0.1 ? ' warn' : ''}`, role: 'progressbar', 'aria-label': 'Monthly usage', 'aria-valuemin': '0', 'aria-valuemax': String(user.allowance), 'aria-valuenow': String(user.used) }, h('span', { style: { width: `${pct}%` } })),
      h('span', { class: 'small muted', text: `${pct}% of monthly allowance used` })
    ) : null
  );

  const workspace = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', { text: 'Workspace usage' })),
    h('dl', { class: 'detail-list' },
      h('div', {}, h('dt', { text: 'Projects' }), h('dd', { class: 'mono', text: String(counts.total) })),
      h('div', {}, h('dt', { text: 'Complete' }), h('dd', { class: 'mono', text: String(counts.complete) })),
      h('div', {}, h('dt', { text: 'Active jobs' }), h('dd', { class: 'mono', text: String(counts.active) })),
      h('div', {}, h('dt', { text: 'Failed' }), h('dd', { class: 'mono', text: String(counts.failed) })),
      h('div', {}, h('dt', { text: 'Manual publishing plans' }), h('dd', { class: 'mono', text: String(app.plans.length) }))
    )
  );

  const security = h('section', { class: 'panel' },
    h('div', { class: 'panel-head' }, h('h3', { text: 'Session & local notes' })),
    h('ul', { class: 'capability-list' },
      h('li', {}, h('span', { class: 'dot ok', 'aria-hidden': 'true' }), h('span', { text: 'Session uses the HttpOnly, SameSite=Strict clipper_session cookie and is revoked on logout.' })),
      h('li', {}, h('span', { class: 'dot ok', 'aria-hidden': 'true' }), h('span', { text: 'Projects, revisions and publishing plans are checked against the owning account.' })),
      h('li', {}, h('span', { class: 'dot off', 'aria-hidden': 'true' }), h('span', { text: 'Not implemented: password reset/change, email verification, billing/checkout and an admin UI.' }))
    )
  );
  const refreshBtn = h('button', { class: 'btn btn-secondary btn-sm', type: 'button', text: 'Refresh account' });
  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    await refreshData({ silent: false });
    await refreshAccountOnly();
    refreshBtn.disabled = false;
  });
  security.appendChild(h('div', { class: 'card-actions', style: { marginTop: '12px' } }, refreshBtn));

  root.append(account, workspace, security);
}

/* Dashboard event bindings */
function initDashboardEvents() {
  $('openCreateTop').addEventListener('click', openImportModal);
  $('homeNewBtn').addEventListener('click', openImportModal);
  $('projectsNewBtn').addEventListener('click', openImportModal);
  $('createImportBtn').addEventListener('click', openImportModal);
  $('createImportBtn2').addEventListener('click', openImportModal);
  $('homeProjectsBtn').addEventListener('click', () => navigate('projects'));
  $('homeRefresh').addEventListener('click', async () => {
    const ok = await refreshData({ silent: false });
    if (ok) announce('Dashboard refreshed.', 'ok');
  });
  $('refresh').addEventListener('click', async () => {
    setMessage($('projectsMessage'), 'Refreshing…');
    await refreshData({ silent: false });
  });
  $('refreshPlans').addEventListener('click', async () => {
    await refreshData({ silent: false });
    if (app.view === 'projects') setMessage($('projectsMessage'), 'Publishing plans refreshed.', 'ok');
  });
  $('createRefresh').addEventListener('click', async () => {
    await refreshData({ silent: false });
  });

  const searchInput = $('globalSearch');
  let searchTimer = null;
  searchInput.addEventListener('input', () => {
    app.search.query = searchInput.value;
    renderSearchView();
    if (searchTimer) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => { runGlobalSearch(); }, 260);
  });
  $('globalSearch').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); if (searchTimer) window.clearTimeout(searchTimer); app.search.query = searchInput.value; runGlobalSearch(); }
  });
  $('globalSearchClear').addEventListener('click', async () => {
    searchInput.value = '';
    app.search.query = '';
    app.search.results = null;
    app.search.error = null;
    if (searchTimer) window.clearTimeout(searchTimer);
    renderSearchView();
    searchInput.focus();
  });
}

/* ==========================================================================
   Studio editor: state model, immutable revision history, save / undo / redo
   ========================================================================== */
function isValidProjectId(id) { return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id); }
function isValidRevisionId(id) { return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id); }
function originalClipDownload(projectId, clipIndex) {
  return safeMediaUrl(`/projects/${projectId}/clips/${clipIndex}/download`, projectId);
}
function normalizeBrand(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const style = ['karaoke', 'clean', 'bold'].includes(src.style) ? src.style : DEFAULT_BRAND.style;
  const accent = typeof src.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.accent) ? src.accent.toUpperCase() : DEFAULT_BRAND.accent;
  const watermark = typeof src.watermark === 'string' ? src.watermark.slice(0, 60) : '';
  const watermark_logo = !!src.watermark_logo;
  let fontSize = Number(src.font_size);
  if (!Number.isFinite(fontSize)) fontSize = DEFAULT_BRAND.font_size;
  fontSize = clamp(Math.round(fontSize), 24, 120);
  const weight = src.weight === 'regular' ? 'regular' : 'bold';
  const position = ['bottom', 'middle', 'top'].includes(src.position) ? src.position : 'bottom';
  return { style, accent, watermark, watermark_logo, font_size: fontSize, weight, position };
}
function normalizeReframe(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const mode = ['auto', 'manual', 'split'].includes(src.mode) ? src.mode : DEFAULT_REFRAME.mode;
  const ox = Number.isFinite(Number(src.offset_x)) ? clamp(Number(src.offset_x), -1, 1) : 0;
  const oy = Number.isFinite(Number(src.offset_y)) ? clamp(Number(src.offset_y), -1, 1) : 0;
  const zoom = Number.isFinite(Number(src.zoom)) ? clamp(Number(src.zoom), 1, 2) : 1;
  return {
    mode,
    offset_x: Math.round(ox * 100) / 100,
    offset_y: Math.round(oy * 100) / 100,
    zoom: Math.round(zoom * 100) / 100
  };
}
function normalizeAudio(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const minSil = Number.isFinite(Number(src.min_silence_s)) ? clamp(Number(src.min_silence_s), 0.25, 5) : DEFAULT_AUDIO.min_silence_s;
  const padSil = Number.isFinite(Number(src.silence_pad_s)) ? clamp(Number(src.silence_pad_s), 0, 0.5) : DEFAULT_AUDIO.silence_pad_s;
  return {
    remove_silence: !!src.remove_silence,
    min_silence_s: Math.round(minSil * 100) / 100,
    silence_pad_s: Math.round(padSil * 100) / 100,
    remove_fillers: !!src.remove_fillers,
    denoise: !!src.denoise,
    loudnorm: !!src.loudnorm
  };
}
function normalizeResolution(raw) {
  return VALID_RESOLUTIONS.includes(raw) ? raw : '1080p';
}
function normalizeFps(raw) {
  const n = Number(raw);
  return VALID_FPS.includes(n) ? n : null;
}
function normalizeEncoder(raw) {
  return VALID_ENCODERS.includes(raw) ? raw : 'auto';
}
function normalizeSpecWord(w) {
  if (!w || typeof w.text !== 'string') return null;
  const start = Number(w.start), end = Number(w.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { start, end, text: w.text };
}
function normalizeSpecPart(part) {
  if (!part || typeof part !== 'object') return null;
  const start = Number(part.start), end = Number(part.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !(end > start)) return null;
  const words = (Array.isArray(part.words) ? part.words : []).map(normalizeSpecWord).filter(Boolean);
  return { start, end, words };
}
function clipWords(clip) {
  if (!clip || !Array.isArray(clip.words)) return [];
  return clip.words.map(normalizeSpecWord).filter(Boolean);
}
function originalDescriptor(ed, clip) {
  const words = clipWords(clip);
  const start = Number(clip.start), end = Number(clip.end);
  return {
    revision: null,
    download: originalClipDownload(ed.projectId, ed.clipIndex),
    index: ed.clipIndex,
    ratio: '9:16',
    resolution: '1080p',
    fps: null,
    encoder: 'auto',
    actualEncoder: null,
    brand: normalizeBrand(DEFAULT_BRAND),
    reframe: normalizeReframe(DEFAULT_REFRAME),
    audio: normalizeAudio(DEFAULT_AUDIO),
    audioStats: null,
    segments: [{ start, end }],
    parts: [{ start, end, words }],
    wordsOverride: null
  };
}
/* Rebuild the per-word text override from a rendered spec without guessing:
   filtered words map, in order, onto original words that overlap the segment. */
function recoverWordsFromSpec(clip, spec) {
  const original = clipWords(clip);
  if (!original.length) return null;
  const parts = [];
  if (Array.isArray(spec && spec.parts)) {
    for (const p of spec.parts) {
      if (!p || typeof p !== 'object') continue;
      parts.push({ start: Number(p.start), end: Number(p.end), words: Array.isArray(p.words) ? p.words : [] });
    }
  } else if (spec && typeof spec === 'object') {
    parts.push({ start: Number(spec.start), end: Number(spec.end), words: Array.isArray(spec.words) ? spec.words : [] });
  }
  if (!parts.length) return null;
  const out = original.map(w => w.text);
  let applied = false;
  for (const part of parts) {
    if (!Number.isFinite(part.start) || !Number.isFinite(part.end)) continue;
    const indices = [];
    for (let i = 0; i < original.length; i++) {
      const ow = original[i];
      if (ow.end <= part.start || ow.start >= part.end) continue;
      indices.push(i);
    }
    if (part.words.length !== indices.length) continue;
    part.words.forEach((fw, j) => {
      if (fw && typeof fw.text === 'string') { out[indices[j]] = fw.text; applied = true; }
    });
  }
  if (!applied) return null;
  return out.some((text, i) => text !== original[i].text) ? out : null;
}
function descriptorFromRevision(revObj, ed, clip) {
  if (!revObj || !isValidRevisionId(revObj.revision)) return null;
  const download = safeMediaUrl(revObj.download, ed.projectId);
  const spec = revObj.spec;
  if (!download || !spec || typeof spec !== 'object') return null;
  if (spec.index !== ed.clipIndex) return null;
  let parts = [];
  let segments = [];
  let ratio = spec.ratio;
  let brandRaw = spec.brand;
  if (Array.isArray(spec.parts) && spec.parts.length) {
    for (const rawPart of spec.parts) {
      const p = normalizeSpecPart(rawPart);
      if (!p) return null;
      parts.push(p);
    }
    segments = parts.map(p => ({ start: p.start, end: p.end }));
    ratio = spec.ratio || (parts[0] && parts[0].ratio);
    brandRaw = spec.parts[0] && spec.parts[0].brand;
  } else {
    const single = normalizeSpecPart(spec);
    if (!single) return null;
    parts = [single];
    segments = [{ start: single.start, end: single.end }];
    ratio = spec.ratio;
    brandRaw = spec.brand;
  }
  if (!RATIOS[ratio]) return null;
  const firstPart = Array.isArray(spec.parts) && spec.parts.length ? spec.parts[0] : null;
  return {
    revision: revObj.revision,
    download,
    index: spec.index,
    ratio,
    resolution: normalizeResolution(spec.resolution || (firstPart && firstPart.resolution)),
    fps: normalizeFps(spec.fps ?? (firstPart && firstPart.fps)),
    encoder: normalizeEncoder(spec.requested_encoder || (firstPart && firstPart.requested_encoder) || 'auto'),
    actualEncoder: spec.encoder || (firstPart && firstPart.encoder) || null,
    brand: normalizeBrand(brandRaw),
    reframe: normalizeReframe(spec.reframe || (firstPart && firstPart.reframe)),
    audio: normalizeAudio(spec.audio || (firstPart && firstPart.audio)),
    audioStats: spec.audio_stats || (firstPart && firstPart.audio_stats) || null,
    segments,
    parts,
    wordsOverride: recoverWordsFromSpec(clip, spec)
  };
}
function descriptorToPending(entry) {
  return {
    segments: (entry.segments || []).map(s => ({ start: s.start, end: s.end })),
    ratio: entry.ratio,
    resolution: normalizeResolution(entry.resolution),
    fps: normalizeFps(entry.fps),
    encoder: normalizeEncoder(entry.encoder),
    brand: normalizeBrand(entry.brand),
    reframe: normalizeReframe(entry.reframe),
    audio: normalizeAudio(entry.audio),
    wordsOverride: entry.wordsOverride === null || entry.wordsOverride === undefined ? null : entry.wordsOverride.slice()
  };
}
function pendingSignature(pending) {
  return JSON.stringify({
    segments: pending.segments.map(s => [s.start, s.end]),
    ratio: pending.ratio,
    resolution: normalizeResolution(pending.resolution),
    fps: normalizeFps(pending.fps),
    encoder: normalizeEncoder(pending.encoder),
    brand: normalizeBrand(pending.brand),
    reframe: normalizeReframe(pending.reframe),
    audio: normalizeAudio(pending.audio),
    wordsOverride: pending.wordsOverride
  });
}
function activeEntry(ed = app.editor) {
  if (!ed || !ed.history.length) return null;
  return ed.history[ed.historyIndex] || null;
}
function isPendingDirty(ed = app.editor) {
  if (!ed) return false;
  const entry = activeEntry(ed);
  if (!entry) return false;
  return pendingSignature(ed.pending) !== pendingSignature(descriptorToPending(entry));
}
function buildClipHistory(ed) {
  const clip = ed.clips[ed.clipIndex - 1];
  const entries = [originalDescriptor(ed, clip)];
  const matching = (ed.revisions || []).filter(rev => rev && rev.spec && rev.spec.index === ed.clipIndex).slice().reverse();
  const seen = new Set();
  for (const rev of matching) {
    const descriptor = descriptorFromRevision(rev, ed, clip);
    if (!descriptor || seen.has(descriptor.revision)) continue;
    seen.add(descriptor.revision);
    entries.push(descriptor);
  }
  ed.history = entries;
  ed.historyIndex = entries.length - 1;
}
function originalWordsText(ed) {
  const clip = ed.clips[ed.clipIndex - 1];
  return clipWords(clip).map(w => w.text).join('\n');
}
function syncWordsTextFromPending(ed) {
  ed.wordsText = ed.pending.wordsOverride !== null ? ed.pending.wordsOverride.join('\n') : originalWordsText(ed);
}
function computedEntryDuration(entry) {
  if (!entry) return 0;
  return (entry.parts || []).reduce((sum, p) => sum + Math.max(0, p.end - p.start), 0);
}
function entryLabel(entry) {
  if (!entry) return '—';
  return entry.revision ? `revision ${entry.revision.slice(0, 8)}` : 'original clip';
}
function validatePending(ed) {
  const clip = ed.clips[ed.clipIndex - 1];
  const p = ed.pending;
  if (!p || !Array.isArray(p.segments) || !p.segments.length || p.segments.length > 20) {
    return { ok: false, error: 'Timeline must contain between 1 and 20 segments.' };
  }
  if (!RATIOS[p.ratio]) return { ok: false, error: 'Select a supported aspect ratio.' };
  const clipStart = Number(clip.start), clipEnd = Number(clip.end);
  let total = 0;
  for (let i = 0; i < p.segments.length; i++) {
    const s = p.segments[i];
    const start = Number(s.start), end = Number(s.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { ok: false, error: `Segment ${i + 1} has non-finite timing.` };
    if (!(start >= clipStart && start < end && end <= clipEnd)) return { ok: false, error: `Segment ${i + 1} must stay within the source clip (${formatSeconds(clipStart)}–${formatSeconds(clipEnd)}).` };
    if (end - start < 0.5) return { ok: false, error: `Segment ${i + 1} must be at least 0.50s long.` };
    total += end - start;
  }
  if (total > 120) return { ok: false, error: `Timeline is ${formatSeconds(total)}; the backend maximum is 120.00s.` };
  const brand = normalizeBrand(p.brand);
  if (!['karaoke', 'clean', 'bold'].includes(brand.style)) return { ok: false, error: 'Caption style is not supported by the renderer.' };
  if (!['regular', 'bold'].includes(brand.weight)) return { ok: false, error: 'Caption weight must be regular or bold.' };
  if (!['bottom', 'middle', 'top'].includes(brand.position)) return { ok: false, error: 'Caption position is not supported.' };
  if (!/^#[0-9a-fA-F]{6}$/.test(String(p.brand && p.brand.accent))) return { ok: false, error: 'Accent color must be a 6-digit hex color such as #A855F7.' };
  if (typeof brand.watermark !== 'string' || brand.watermark.length > 60) return { ok: false, error: 'Watermark must be 60 characters or fewer.' };
  if (!Number.isInteger(brand.font_size) || brand.font_size < 24 || brand.font_size > 120) return { ok: false, error: 'Caption font size must be a whole number from 24 to 120.' };
  if (p.wordsOverride !== null) {
    const words = clipWords(clip);
    if (!Array.isArray(p.wordsOverride)) return { ok: false, error: 'Caption text override is malformed.' };
    if (p.wordsOverride.length !== words.length) return { ok: false, error: `Caption override has ${p.wordsOverride.length} line(s); the backend requires exactly ${words.length} timed word(s).` };
    for (let i = 0; i < p.wordsOverride.length; i++) {
      if (typeof p.wordsOverride[i] !== 'string') return { ok: false, error: `Caption word ${i + 1} is not text.` };
      if (p.wordsOverride[i].length > 500) return { ok: false, error: `Caption word ${i + 1} exceeds 500 characters.` };
    }
  }
  if (!VALID_RESOLUTIONS.includes(normalizeResolution(p.resolution))) return { ok: false, error: 'Select a supported output resolution.' };
  if (p.fps !== null && p.fps !== undefined && !VALID_FPS.includes(Number(p.fps))) return { ok: false, error: 'Select a supported frame rate (24, 30, or 60 fps).' };
  if (!VALID_ENCODERS.includes(normalizeEncoder(p.encoder))) return { ok: false, error: 'Select a supported video encoder.' };
  return { ok: true, error: null };
}
function preparedWords(clip, segment, override) {
  const words = clipWords(clip);
  const out = [];
  words.forEach((w, i) => {
    if (w.end <= segment.start || w.start >= segment.end) return;
    out.push({ start: Math.max(segment.start, w.start), end: Math.min(segment.end, w.end), text: override !== null ? override[i] : w.text });
  });
  return out;
}
function updateEditorChrome() {
  const ed = app.editor;
  if (!ed) return;
  const clip = ed.clips[ed.clipIndex - 1];
  const v = validatePending(ed);
  ed.validationError = v.ok ? null : v.error;
  const dirty = isPendingDirty(ed);
  const entry = activeEntry(ed);

  const ratioSelect = $('ratioSelect');
  if (ratioSelect && ratioSelect.value !== ed.pending.ratio) ratioSelect.value = ed.pending.ratio;

  const status = $('saveStatus');
  let state = 'saved', text = 'Saved', detail = '';
  if (ed.saving) {
    state = 'saving'; text = 'Saving…'; detail = 'Rendering an immutable revision on the local server.';
  } else if (ed.saveError) {
    state = 'error'; text = 'Save error'; detail = ed.saveError;
  } else if (!v.ok && dirty) {
    state = 'error'; text = 'Invalid changes'; detail = v.error;
  } else if (dirty) {
    state = 'dirty'; text = 'Unsaved changes'; detail = 'Pending edits are not rendered yet.';
  } else if (entry && entry.revision) {
    state = 'saved'; text = `Saved · rev ${entry.revision.slice(0, 8)}`; detail = 'Showing an immutable rendered revision.';
  } else {
    state = 'saved'; text = 'Saved'; detail = 'Showing the original clip with no pending edits.';
  }
  if (status) {
    status.dataset.state = state;
    status.textContent = text;
    status.title = detail || text;
    status.setAttribute('aria-label', `Save status: ${text}. ${detail || ''}`.trim());
  }

  const saveBtn = $('saveBtn');
  if (saveBtn) {
    saveBtn.disabled = ed.saving || !dirty || !v.ok;
    saveBtn.textContent = ed.saving ? 'Saving…' : 'Save revision';
    saveBtn.title = ed.saving ? 'Saving…' : !v.ok ? v.error : !dirty ? 'No pending changes to save.' : 'Render pending edits as a new immutable revision.';
    saveBtn.setAttribute('aria-label', saveBtn.title);
  }
  const undoBtn = $('undoBtn'), redoBtn = $('redoBtn');
  if (undoBtn) {
    undoBtn.disabled = ed.saving || !(dirty || ed.historyIndex > 0);
    undoBtn.title = ed.saving ? 'Saving…' : dirty ? 'Undo pending edits (revert to active revision)' : ed.historyIndex > 0 ? 'Undo to previous immutable revision' : 'Nothing to undo';
    undoBtn.setAttribute('aria-label', undoBtn.title);
  }
  if (redoBtn) {
    redoBtn.disabled = ed.saving || dirty || ed.historyIndex >= ed.history.length - 1;
    redoBtn.title = ed.saving ? 'Saving…' : dirty ? 'Save or undo pending edits before redoing' : ed.historyIndex < ed.history.length - 1 ? 'Redo to next immutable revision' : 'Nothing to redo';
    redoBtn.setAttribute('aria-label', redoBtn.title);
  }

  const hint = $('editorHint');
  if (hint) {
    let message = '';
    let warning = false;
    if (ed.saving) { message = 'Rendering immutable revision on the local server…'; }
    else if (ed.saveError) { message = `Save failed: ${ed.saveError}`; warning = true; }
    else if (!v.ok) { message = `Cannot save: ${v.error}`; warning = true; }
    else if (dirty) { message = `Unsaved changes — Save revision renders a new immutable MP4. ${ed.notice || ''}`.trim(); }
    else if (ed.notice) { message = ed.notice; }
    else {
      const total = computedEntryDuration(entry);
      message = `Clip ${ed.clipIndex} of ${ed.clips.length} · source ${formatSeconds(clip.start)}–${formatSeconds(clip.end)} · ${formatDuration(total)} timeline · ${entryLabel(entry)}.`;
    }
    hint.textContent = message;
    hint.classList.toggle('warning', warning);
  }
}

async function openEditor(projectId, index) {
  cleanupEditor();
  if (!isValidProjectId(projectId) || !Number.isInteger(index) || index < 1) {
    announce('Invalid editor route.', 'error');
    history.replaceState({}, '', '#/projects');
    updateActiveView('projects');
    renderDashboardView('projects');
    return;
  }
  const token = ++app.editorLoadToken;
  closeTransientPanels();
  closeDrawer(false);
  $('editorProjectTitle').textContent = 'Loading project…';
  $('editorEyebrow').textContent = 'STUDIO / LOADING';
  $('editorHint').textContent = 'Loading clips and immutable revisions from the local API…';
  updateActiveView('editor');
  try {
    const [clipsRes, revisionsRes] = await Promise.all([
      request(`/projects/${projectId}/clips`),
      request(`/projects/${projectId}/revisions`)
    ]);
    if (token !== app.editorLoadToken || !app.signedIn) return;
    const clips = Array.isArray(clipsRes) ? clipsRes : [];
    if (!clips.length) throw new Error('This project has no clips.');
    if (index > clips.length) throw new Error(`Clip ${index} was not found (project has ${clips.length} clip${clips.length === 1 ? '' : 's'}).`);
    const clip = clips[index - 1];
    if (!clip || !Number.isFinite(Number(clip.start)) || !Number.isFinite(Number(clip.end)) || !(Number(clip.end) > Number(clip.start))) {
      throw new Error('Clip timing metadata is missing or invalid.');
    }
    const revisions = Array.isArray(revisionsRes) ? revisionsRes : [];
    const ed = {
      projectId, clips, revisions, clipIndex: index,
      queueSearch: '', queueSort: 'order', selected: new Set(),
      inspectorTab: 'captions',
      history: [], historyIndex: 0,
      pending: null, wordsText: '',
      saving: false, saveError: null, validationError: null, notice: '',
      lastRenderMessage: '', exportMessage: '', exportMessageTone: '',
      overlays: { face: false, safe: false, hook: false },
      tracking: null, trackingLoading: false, trackingError: null, trackingCache: new Map(),
      media: { url: null, duration: 0, ready: false, error: null, token: 0, currentTime: 0 },
      wave: { token: 0, abort: null, peaks: null, duration: 0, loading: false, error: null },
      transcriptWords: [], transcriptButtons: [], playheadMarker: null
    };
    app.editor = ed;
    app.clipCache.set(projectId, clips);
    buildClipHistory(ed);
    ed.pending = descriptorToPending(activeEntry(ed));
    syncWordsTextFromPending(ed);
    renderEditorAll();
    loadPreviewMedia();
    loadClipTracking(ed);
    updateActiveView('editor');
    document.title = `Clip ${index} · Project ${projectId.slice(0, 8)} · CLIPPER Studio`;
  } catch (e) {
    if (token !== app.editorLoadToken) return;
    app.editor = null;
    const msg = e && e.message ? e.message : 'Could not open editor.';
    announce(msg, 'error');
    history.replaceState({}, '', '#/projects');
    updateActiveView('projects');
    renderDashboardView('projects');
    refreshData({ silent: true });
  }
}

async function switchEditorClip(index) {
  const ed = app.editor;
  if (!ed) return;
  if (!Number.isInteger(index) || index < 1 || index > ed.clips.length) {
    announce('Clip not found in this project.', 'error');
    return;
  }
  if (index === ed.clipIndex) return;
  pausePreview();
  closeEditorSheets();
  ed.clipIndex = index;
  ed.saving = false; ed.saveError = null; ed.notice = '';
  ed.lastRenderMessage = ''; ed.exportMessage = ''; ed.exportMessageTone = '';
  ed.tracking = null; ed.trackingLoading = false; ed.trackingError = null;
  const backHash = history.state && history.state.backHash ? history.state.backHash : '#/projects';
  history.replaceState({ ...(history.state || {}), backHash }, '', `#/editor/${ed.projectId}/${index}`);
  buildClipHistory(ed);
  ed.pending = descriptorToPending(activeEntry(ed));
  syncWordsTextFromPending(ed);
  renderEditorAll();
  loadPreviewMedia();
  loadClipTracking(ed);
  updateActiveView('editor');
  document.title = `Clip ${index} · Project ${ed.projectId.slice(0, 8)} · CLIPPER Studio`;
}

async function enterEditor(projectId, index = 1) {
  if (!app.signedIn) return;
  const n = Number(index);
  const safeIndex = Number.isInteger(n) && n >= 1 ? n : 1;
  if (!isValidProjectId(projectId)) return;
  closeTransientPanels();
  closeDrawer(false);
  const hash = `#/editor/${projectId}/${safeIndex}`;
  if (location.hash === hash && app.editor && app.editor.projectId === projectId) { await route(); return; }
  const currentHash = location.hash;
  const backHash = currentHash && /^#\/(home|projects|create|search|profile)$/.test(currentHash) ? currentHash : '#/projects';
  history.pushState({ backHash, fromApp: true }, '', hash);
  await route();
}

function exitEditor() {
  pausePreview();
  closeEditorSheets();
  const state = history.state || {};
  const backHash = typeof state.backHash === 'string' && /^#\/(home|projects|create|search|profile)$/.test(state.backHash) ? state.backHash : '#/projects';
  if (state.fromApp) {
    history.back();
  } else {
    history.replaceState({}, '', backHash);
    route();
  }
}

function cleanupEditor() {
  app.editorLoadToken++;
  const ed = app.editor;
  app.editor = null;
  if (ed) {
    pausePreview();
    if (ed.wave.abort) { try { ed.wave.abort.abort(); } catch {} ed.wave.abort = null; }
    ed.wave.token++;
  }
  const video = $('previewVideo');
  if (video) {
    try { video.pause(); } catch {}
    video.removeAttribute('src');
    try { video.load(); } catch {}
  }
  closeEditorSheets();
  closeAnyOpenDialogs();
  const canvas = $('waveform');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.setAttribute('aria-valuenow', '0');
  }
  const ov = $('previewOverlayCanvas');
  if (ov) { ov.width = 1; ov.height = 1; ov.style.display = 'none'; }
  const empty = $('videoEmpty');
  if (empty) empty.hidden = true;
  const wfStatus = $('waveformStatus');
  if (wfStatus) { setMessage(wfStatus, 'Waiting for preview…', ''); }
  const hint = $('editorHint');
  if (hint) { hint.textContent = ''; hint.classList.remove('warning'); }
}

function serializePending(ed) {
  const pending = ed.pending;
  const segments = pending.segments.map(s => ({ start: s.start, end: s.end }));
  const brand = normalizeBrand(pending.brand);
  const reframe = normalizeReframe(pending.reframe);
  const audio = normalizeAudio(pending.audio);
  const resolution = normalizeResolution(pending.resolution);
  const fps = normalizeFps(pending.fps);
  const encoder = normalizeEncoder(pending.encoder);
  const body = {
    ratio: pending.ratio,
    resolution,
    ...(fps ? { fps } : {}),
    encoder,
    brand,
    reframe,
    audio,
    ...(pending.wordsOverride !== null ? { words: pending.wordsOverride.slice() } : {})
  };
  if (!RATIOS[pending.ratio]) throw new Error('Unsupported aspect ratio.');
  if (segments.length === 1) {
    body.start = segments[0].start;
    body.end = segments[0].end;
  } else {
    body.segments = segments;
  }
  return {
    body, segments, brand, reframe, audio, ratio: pending.ratio,
    resolution, fps, encoder,
    wordsOverride: pending.wordsOverride === null ? null : pending.wordsOverride.slice(),
    single: segments.length === 1
  };
}

async function savePending() {
  const ed = app.editor;
  if (!ed || ed.saving) return false;
  const v = validatePending(ed);
  if (!v.ok) {
    ed.validationError = v.error;
    updateEditorChrome();
    if ($('exportModal').open) renderExportModal();
    return false;
  }
  let payload;
  try { payload = serializePending(ed); } catch (e) {
    ed.saveError = e.message;
    updateEditorChrome();
    return false;
  }
  const snapshot = pendingSignature(ed.pending);
  const clip = ed.clips[ed.clipIndex - 1];
  const path = payload.single
    ? `/projects/${ed.projectId}/clips/${ed.clipIndex}/edits`
    : `/projects/${ed.projectId}/clips/${ed.clipIndex}/timeline`;
  ed.saving = true; ed.saveError = null; ed.notice = ''; ed.exportMessage = ''; ed.exportMessageTone = '';
  updateEditorChrome();
  if ($('exportModal').open) renderExportModal();
  try {
    const res = await jsonRequest(path, 'POST', payload.body);
    if (app.editor !== ed) return false;
    if (!res || !isValidRevisionId(res.revision) || !safeMediaUrl(res.download, ed.projectId)) {
      throw new Error('Server returned an invalid revision response.');
    }
    let revisions = null;
    try {
      const fetched = await request(`/projects/${ed.projectId}/revisions`);
      if (Array.isArray(fetched)) revisions = fetched;
    } catch (fetchErr) {
      if (fetchErr && fetchErr.status === 401) return false;
    }
    if (app.editor !== ed) return false;
    if (!revisions) {
      let spec;
      if (payload.single) {
        spec = {
          start: payload.segments[0].start, end: payload.segments[0].end,
          words: preparedWords(clip, payload.segments[0], payload.wordsOverride),
          ratio: payload.ratio, resolution: payload.resolution, fps: payload.fps,
          requested_encoder: payload.encoder, encoder: res.encoder || null,
          brand: payload.brand, reframe: payload.reframe, audio: payload.audio,
          audio_stats: res.audio_stats || null, index: ed.clipIndex
        };
      } else {
        spec = {
          parts: payload.segments.map(seg => ({
            start: seg.start, end: seg.end, words: preparedWords(clip, seg, payload.wordsOverride),
            ratio: payload.ratio, resolution: payload.resolution, fps: payload.fps,
            requested_encoder: payload.encoder, brand: payload.brand,
            reframe: payload.reframe, audio: payload.audio
          })),
          ratio: payload.ratio, resolution: payload.resolution, fps: payload.fps,
          requested_encoder: payload.encoder, encoder: res.encoder || null,
          reframe: payload.reframe, audio: payload.audio,
          duration: payload.segments.reduce((sum, seg) => sum + (seg.end - seg.start), 0),
          index: ed.clipIndex
        };
      }
      revisions = [{ revision: res.revision, spec, download: res.download }, ...ed.revisions.filter(r => r && r.revision !== res.revision)];
    }
    ed.revisions = revisions;
    buildClipHistory(ed);
    const idx = ed.history.findIndex(e => e.revision === res.revision);
    if (idx < 0) throw new Error('Rendered revision was not found in the project revision list.');
    ed.historyIndex = idx;
    const unchanged = pendingSignature(ed.pending) === snapshot;
    if (unchanged) {
      ed.pending = descriptorToPending(ed.history[idx]);
      syncWordsTextFromPending(ed);
    }
    ed.saving = false; ed.saveError = null;
    const encTag = res.encoder ? ` via ${res.encoder}` : '';
    const cutTag = res.audio_stats && res.audio_stats.removed_seconds > 0
      ? ` · trimmed ${Number(res.audio_stats.removed_seconds).toFixed(1)}s`
      : '';
    ed.lastRenderMessage = `Rendered immutable revision ${res.revision.slice(0, 8)}${encTag}${cutTag}.`;
    ed.notice = unchanged
      ? `Saved revision ${res.revision.slice(0, 8)}${encTag}${cutTag}.`
      : `Saved revision ${res.revision.slice(0, 8)}${encTag}; newer edits remain pending.`;
    if ($('exportModal').open) { ed.exportMessage = ed.lastRenderMessage; ed.exportMessageTone = 'ok'; }
    renderEditorAll();
    loadPreviewMedia();
    if ($('exportModal').open) renderExportModal();
    refreshData({ silent: true });
    return true;
  } catch (e) {
    if (app.editor !== ed) return false;
    ed.saving = false;
    ed.saveError = e && e.message ? e.message : 'Render failed';
    if ($('exportModal').open) { ed.exportMessage = `Render failed: ${ed.saveError}`; ed.exportMessageTone = 'error'; }
    updateEditorChrome();
    if ($('exportModal').open) renderExportModal();
    return false;
  }
}

function undoEditor() {
  const ed = app.editor;
  if (!ed || ed.saving) return;
  const dirty = isPendingDirty(ed);
  ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = '';
  if (dirty) {
    ed.pending = descriptorToPending(activeEntry(ed));
    syncWordsTextFromPending(ed);
    ed.notice = `Pending edits reverted to ${entryLabel(activeEntry(ed))}.`;
    renderEditorAll();
    if ($('exportModal').open) renderExportModal();
    return;
  }
  if (ed.historyIndex > 0) {
    ed.historyIndex--;
    ed.pending = descriptorToPending(activeEntry(ed));
    syncWordsTextFromPending(ed);
    ed.notice = `Undo: showing ${entryLabel(activeEntry(ed))}.`;
    renderEditorAll();
    loadPreviewMedia();
    if ($('exportModal').open) renderExportModal();
  }
}

function redoEditor() {
  const ed = app.editor;
  if (!ed || ed.saving) return;
  if (isPendingDirty(ed)) return;
  if (ed.historyIndex >= ed.history.length - 1) return;
  ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = '';
  ed.historyIndex++;
  ed.pending = descriptorToPending(activeEntry(ed));
  syncWordsTextFromPending(ed);
  ed.notice = `Redo: showing ${entryLabel(activeEntry(ed))}.`;
  renderEditorAll();
  loadPreviewMedia();
  if ($('exportModal').open) renderExportModal();
}

/* ==========================================================================
   Preview, transport, decoded waveform, timed transcript and timeline
   ========================================================================== */
function updatePreviewBadge() {
  const ed = app.editor;
  const entry = activeEntry(ed);
  const badge = $('previewBadge');
  if (!entry || !badge) return;
  if (entry.revision) {
    badge.textContent = `Revision ${entry.revision.slice(0, 8)}`;
    badge.title = `Rendered immutable revision ${entry.revision}`;
  } else {
    badge.textContent = 'Original clip';
    badge.title = 'Original source clip (no rendered edits)';
  }
}
function showVideoEmpty(message) {
  const box = $('videoEmpty');
  if (!box) return;
  const p = box.querySelector('p');
  if (p) p.textContent = message;
  box.hidden = false;
}
function setWaveformStatus(text, tone = '') {
  const status = $('waveformStatus');
  if (!status) return;
  status.classList.add('form-message');
  setMessage(status, text, tone);
}
function resetWaveform(ed) {
  if (ed.wave.abort) { try { ed.wave.abort.abort(); } catch {} ed.wave.abort = null; }
  ed.wave.token++;
  ed.wave.peaks = null;
  ed.wave.duration = 0;
  ed.wave.loading = false;
  ed.wave.error = null;
  drawWaveform();
}
function drawWaveform() {
  const canvas = $('waveform');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(9,9,11,.78)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, Math.round(H / 2) + 0.5);
  ctx.lineTo(W, Math.round(H / 2) + 0.5);
  ctx.stroke();
  const ed = app.editor;
  const peaks = ed && ed.wave && ed.wave.peaks;
  if (!peaks || !peaks.length) return;
  const duration = Math.max(0.0001, Number(ed.media.duration) || Number(ed.wave.duration) || 1);
  const ratio = clamp((Number(ed.media.currentTime) || 0) / duration, 0, 1);
  const playedX = ratio * W;
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#7C3AED');
  grad.addColorStop(1, '#A855F7');
  const slot = W / peaks.length;
  const barW = Math.max(1, slot - Math.max(1, slot * 0.3));
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    const amp = Math.max(Math.abs(p.min), Math.abs(p.max));
    const barH = Math.max(2, amp * (H - 10));
    const x = i * slot + (slot - barW) / 2;
    const y = (H - barH) / 2;
    ctx.fillStyle = (x + barW / 2) <= playedX ? grad : 'rgba(161,161,170,.46)';
    ctx.fillRect(x, y, barW, barH);
  }
  ctx.fillStyle = '#F4F4F5';
  ctx.fillRect(clamp(Math.round(playedX) - 1, 0, W - 2), 0, 2, H);
}
async function decodeWaveform(ed, url, token, controller) {
  try {
    const response = await fetch(url, { credentials: 'include', signal: controller.signal });
    if (!response.ok) {
      let detail = '';
      try { detail = escapeErrorDetail(await response.json()); } catch {}
      throw new Error(detail || `Request failed (${response.status})`);
    }
    const buffer = await response.arrayBuffer();
    if (app.editor !== ed || ed.wave.token !== token) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error('Web Audio API is not supported by this browser.');
    const ctx = new Ctx();
    let audioBuffer;
    try {
      audioBuffer = await ctx.decodeAudioData(buffer.slice(0));
    } finally {
      try { if (ctx.state !== 'closed') await ctx.close(); } catch {}
    }
    if (app.editor !== ed || ed.wave.token !== token) return;
    const data = audioBuffer.getChannelData(0);
    const bins = 280;
    const raw = new Array(bins);
    let maxAmp = 0;
    for (let i = 0; i < bins; i++) {
      const start = Math.floor(i * data.length / bins);
      const end = Math.max(start + 1, Math.floor((i + 1) * data.length / bins));
      let min = 0, max = 0;
      for (let j = start; j < end && j < data.length; j++) {
        const v = data[j];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      raw[i] = { min, max };
      const amp = Math.max(Math.abs(min), Math.abs(max));
      if (amp > maxAmp) maxAmp = amp;
    }
    const scale = maxAmp > 0 ? 0.94 / maxAmp : 1;
    ed.wave.peaks = raw.map(p => ({ min: p.min * scale, max: p.max * scale }));
    ed.wave.duration = audioBuffer.duration;
    ed.wave.loading = false;
    ed.wave.error = null;
    ed.wave.abort = null;
    setWaveformStatus(`Waveform decoded from preview audio · ${formatSeconds(audioBuffer.duration)}. Click the waveform or use arrow keys to seek.`, 'ok');
    drawWaveform();
    updateTransportUi();
  } catch (e) {
    if (e && (e.name === 'AbortError' || controller.signal.aborted)) return;
    if (app.editor !== ed || ed.wave.token !== token) return;
    ed.wave.loading = false;
    ed.wave.peaks = null;
    ed.wave.abort = null;
    ed.wave.error = e && e.message ? e.message : 'Audio decode failed.';
    setWaveformStatus(`Waveform unavailable: ${ed.wave.error}`, 'error');
    drawWaveform();
  }
}
function pausePreview() {
  const video = $('previewVideo');
  if (!video) return;
  if (!video.paused) { try { video.pause(); } catch {} }
}
function loadPreviewMedia() {
  const ed = app.editor;
  if (!ed) return;
  const entry = activeEntry(ed);
  if (!entry) return;
  const video = $('previewVideo');
  const url = safeMediaUrl(entry.download, ed.projectId);
  ed.media.token++;
  pausePreview();
  ed.media.url = url;
  ed.media.ready = false;
  ed.media.error = null;
  ed.media.duration = computedEntryDuration(entry);
  ed.media.currentTime = 0;
  ed.transcriptWords = computeTranscriptWords(entry);
  renderTranscript();
  updatePreviewBadge();
  resetWaveform(ed);
  drawPreviewOverlay();
  if (!url) {
    ed.media.error = 'No validated preview media route is available for this entry.';
    ed.media.duration = 0;
    if (video) { video.removeAttribute('src'); try { video.load(); } catch {} }
    showVideoEmpty('Preview unavailable: no validated media route for this entry.');
    setWaveformStatus('Waveform unavailable: no validated preview media.', 'error');
    updateTransportUi();
    renderTimeline();
    return;
  }
  if (video) {
    try { video.pause(); } catch {}
    video.src = url;
    video.load();
  }
  $('videoEmpty').hidden = true;
  ed.wave.loading = true;
  const controller = new AbortController();
  ed.wave.abort = controller;
  const waveToken = ed.wave.token;
  setWaveformStatus('Fetching preview audio to decode the real waveform…', '');
  drawWaveform();
  decodeWaveform(ed, url, waveToken, controller).catch(() => {});
  updateTransportUi();
  renderTimeline();
}
function updateTransportUi() {
  const ed = app.editor;
  if (!ed) return;
  const video = $('previewVideo');
  const duration = Math.max(0, Number(ed.media.duration) || 0);
  const rawTime = video ? Number(video.currentTime) : 0;
  const current = clamp(Number.isFinite(rawTime) ? rawTime : 0, 0, duration || 0);
  ed.media.currentTime = current;
  const timeDisplay = $('timeDisplay');
  if (timeDisplay) timeDisplay.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
  const seekBar = $('seekBar');
  const canPlay = !!(ed.media.url && ed.media.ready && !ed.media.error && duration > 0);
  if (seekBar) {
    seekBar.max = '100';
    seekBar.value = duration > 0 ? String(clamp((current / duration) * 100, 0, 100)) : '0';
    seekBar.disabled = !canPlay;
    seekBar.title = canPlay ? 'Seek within the rendered preview.' : 'Seek unavailable until preview metadata loads.';
  }
  const playBtn = $('playBtn');
  if (playBtn) {
    const playing = !!(video && !video.paused && !video.ended);
    playBtn.textContent = playing ? '⏸' : '▶';
    playBtn.setAttribute('aria-label', playing ? 'Pause preview' : 'Play preview');
    playBtn.title = canPlay ? (playing ? 'Pause preview' : 'Play preview') : 'Playback unavailable until preview metadata loads.';
    playBtn.disabled = !canPlay;
  }
  const backBtn = $('back5Btn'), fwdBtn = $('fwd5Btn');
  if (backBtn) { backBtn.disabled = !canPlay; backBtn.title = canPlay ? 'Skip back 5 seconds in the preview' : 'Seek unavailable until preview metadata loads.'; }
  if (fwdBtn) { fwdBtn.disabled = !canPlay; fwdBtn.title = canPlay ? 'Skip forward 5 seconds in the preview' : 'Seek unavailable until preview metadata loads.'; }
  const muteBtn = $('muteBtn');
  if (muteBtn) {
    const muted = !!(video && video.muted);
    muteBtn.textContent = muted ? '🔇' : '🔊';
    muteBtn.setAttribute('aria-label', muted ? 'Unmute preview' : 'Mute preview');
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    muteBtn.disabled = !(ed.media.url && ed.media.ready);
    muteBtn.title = muteBtn.disabled ? 'Audio controls become available once preview metadata loads.' : (muted ? 'Unmute preview' : 'Mute preview');
  }
  const canvas = $('waveform');
  if (canvas) {
    canvas.setAttribute('aria-valuenow', String(Math.round(duration > 0 ? (current / duration) * 100 : 0)));
    canvas.setAttribute('aria-valuetext', `${formatTime(current)} of ${formatTime(duration)}`);
    canvas.title = ed.media.url ? 'Decoded audio waveform — click or use Left/Right arrows to seek.' : 'Waveform unavailable.';
  }
  updatePlayhead(current);
  drawWaveform();
  drawPreviewOverlay();
}

/* ==========================================================================
   Engine 3: Real Tracking Metadata & Preview Overlays (Face, Safe Zone, Hook)
   ========================================================================== */
function updateOverlayButtonsUi() {
  const ed = app.editor;
  const caps = app.capabilities;
  const faceAvailable = !!(ed && ed.tracking) || !!(caps && caps.features && caps.features.face_reframe);
  const fBtn = $('overlayFace'), sBtn = $('overlaySafe'), hBtn = $('overlayHook');
  if (fBtn) {
    fBtn.disabled = !ed || !faceAvailable;
    fBtn.setAttribute('aria-pressed', ed && ed.overlays.face ? 'true' : 'false');
  }
  if (sBtn) {
    sBtn.disabled = !ed;
    sBtn.setAttribute('aria-pressed', ed && ed.overlays.safe ? 'true' : 'false');
  }
  if (hBtn) {
    hBtn.disabled = !ed;
    hBtn.setAttribute('aria-pressed', ed && ed.overlays.hook ? 'true' : 'false');
  }
  const note = $('overlayNote');
  if (!note || !ed) return;
  const clip = ed.clips[ed.clipIndex - 1];
  const tr = ed.tracking;
  const hw = (tr && tr.hook_window) || (clip && clip.hook_window) || null;
  const parts = [];
  if (ed.trackingLoading) {
    parts.push('Loading OpenCV tracking metadata…');
  } else if (tr) {
    const conf = Math.round((Number(tr.tracking_confidence) || 0) * 100);
    parts.push(`Vision: ${tr.frames_sampled || 0} frames · face conf ${conf}% · est ${tr.speaker_count_estimate || 0} speaker(s)`);
  } else if (ed.trackingError) {
    parts.push(`Face tracking unavailable (${ed.trackingError}); safe zone & hook overlays active.`);
  } else {
    parts.push('Safe zone & hook overlays ready.');
  }
  if (hw && Number.isFinite(Number(hw.end))) {
    parts.push(`Hook ${Number(hw.start || 0).toFixed(1)}–${Number(hw.end).toFixed(1)}s${hw.label ? ' (' + hw.label + ')' : ''}`);
  }
  note.className = 'small muted';
  note.textContent = parts.join(' · ');
}

async function loadClipTracking(ed, ratioOverride) {
  if (!ed) return;
  const ratio = ratioOverride || (ed.pending && ed.pending.ratio) || '9:16';
  const cacheKey = `${ed.clipIndex}:${ratio}`;
  const clip = ed.clips[ed.clipIndex - 1];
  if (ed.trackingCache.has(cacheKey)) {
    ed.tracking = ed.trackingCache.get(cacheKey);
    ed.trackingLoading = false;
    ed.trackingError = null;
    updateOverlayButtonsUi();
    syncReframeControls();
    drawPreviewOverlay();
    return;
  }
  if (clip && clip.tracking && ratio === '9:16') {
    ed.trackingCache.set(cacheKey, clip.tracking);
    ed.tracking = clip.tracking;
    ed.trackingLoading = false;
    ed.trackingError = null;
    updateOverlayButtonsUi();
    syncReframeControls();
    drawPreviewOverlay();
    return;
  }
  ed.trackingLoading = true;
  ed.trackingError = null;
  updateOverlayButtonsUi();
  syncReframeControls();
  try {
    const tr = await request(`/projects/${ed.projectId}/clips/${ed.clipIndex}/tracking?ratio=${encodeURIComponent(ratio)}`);
    if (app.editor !== ed) return;
    ed.trackingCache.set(cacheKey, tr);
    ed.tracking = tr;
    ed.trackingLoading = false;
    ed.trackingError = null;
  } catch (err) {
    if (app.editor !== ed) return;
    ed.tracking = null;
    ed.trackingLoading = false;
    ed.trackingError = err && err.message ? err.message : 'unavailable';
  }
  updateOverlayButtonsUi();
  syncReframeControls();
  drawPreviewOverlay();
}

function findTrackingKeyframe(tracking, time) {
  const kfs = tracking && Array.isArray(tracking.keyframes) ? tracking.keyframes : [];
  if (!kfs.length) return null;
  let best = kfs[0];
  let bestDist = Math.abs((Number(best.t) || 0) - time);
  for (let i = 1; i < kfs.length; i++) {
    const dist = Math.abs((Number(kfs[i].t) || 0) - time);
    if (dist < bestDist) { best = kfs[i]; bestDist = dist; }
  }
  return best;
}

function drawPreviewOverlay() {
  const canvas = $('previewOverlayCanvas');
  const video = $('previewVideo');
  const stage = $('videoStage');
  if (!canvas || !video || !stage) return;
  const ed = app.editor;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const anyActive = !!(ed && (ed.overlays.face || ed.overlays.safe || ed.overlays.hook));
  const vw = video.clientWidth || 0;
  const vh = video.clientHeight || 0;
  if (!ed || !anyActive || !ed.media.ready || vw < 20 || vh < 20) {
    canvas.width = 1;
    canvas.height = 1;
    canvas.style.display = 'none';
    return;
  }
  const stageRect = stage.getBoundingClientRect();
  const vidRect = video.getBoundingClientRect();
  const left = Math.max(0, Math.round(vidRect.left - stageRect.left));
  const top = Math.max(0, Math.round(vidRect.top - stageRect.top));
  const W = Math.round(vidRect.width);
  const H = Math.round(vidRect.height);
  canvas.style.display = 'block';
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  ctx.clearRect(0, 0, W, H);

  const clip = ed.clips[ed.clipIndex - 1];
  const tr = ed.tracking;
  const ratio = (ed.pending && ed.pending.ratio) || '9:16';
  const t = Number(ed.media.currentTime) || 0;

  // 1. Safe Zone Overlay
  if (ed.overlays.safe) {
    const sz = (tr && tr.safe_zone) || DEFAULT_SAFE_ZONES[ratio] || DEFAULT_SAFE_ZONES['9:16'];
    const sx = Math.round(W * sz.left);
    const sy = Math.round(H * sz.top);
    const sw = Math.round(W * (1 - sz.left - sz.right));
    const sh = Math.round(H * (1 - sz.top - sz.bottom));

    ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
    ctx.fillRect(0, 0, W, sy);
    ctx.fillRect(0, sy + sh, W, H - (sy + sh));
    ctx.fillRect(0, sy, sx, sh);
    ctx.fillRect(sx + sw, sy, W - (sx + sw), sh);

    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    ctx.restore();

    ctx.fillStyle = 'rgba(9, 9, 11, 0.78)';
    ctx.fillRect(sx + 6, sy + 6, 118, 20);
    ctx.fillStyle = '#FCD34D';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`SAFE ZONE · ${ratio}`, sx + 12, sy + 19);
  }

  // 2. Face Track Overlay
  if (ed.overlays.face) {
    const kf = findTrackingKeyframe(tr, t);
    const detected = !!(kf && kf.face_detected);
    if (kf && kf.box) {
      const bx = kf.box.x * W;
      const by = kf.box.y * H;
      const bw = kf.box.w * W;
      const bh = kf.box.h * H;
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fillRect(bx, by, bw, bh);
    }
    if (kf && kf.secondary_box) {
      const sb = kf.secondary_box;
      ctx.strokeStyle = '#A855F7';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sb.x * W, sb.y * H, sb.w * W, sb.h * H);
    }
    const cx = (kf ? Number(kf.center_x) : 0.5) * W;
    const cy = (kf ? Number(kf.center_y) : 0.5) * H;
    ctx.strokeStyle = detected ? '#10B981' : '#A855F7';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy); ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10); ctx.lineTo(cx, cy + 10);
    ctx.stroke();

    const conf = tr ? Math.round((Number(tr.tracking_confidence) || 0) * 100) : 0;
    const label = detected ? `FACE TRACK · ${conf}%` : `TRACK CENTER · ${conf}%`;
    ctx.fillStyle = 'rgba(9, 9, 11, 0.82)';
    ctx.fillRect(10, H - 30, 146, 20);
    ctx.fillStyle = detected ? '#34D399' : '#C084FC';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(label, 16, H - 17);
  }

  // 3. Hook Window Overlay
  if (ed.overlays.hook) {
    const hw = (tr && tr.hook_window) || (clip && clip.hook_window) || { start: 0, end: Math.min(3.5, ed.media.duration || 3.5), label: 'Opening' };
    const hStart = Number(hw.start) || 0;
    const hEnd = Math.max(hStart + 0.1, Number(hw.end) || 3.5);
    const inHook = t >= hStart && t <= hEnd;
    const dur = Math.max(0.1, Number(ed.media.duration) || hEnd);
    const barStart = clamp(hStart / dur, 0, 1) * W;
    const barW = Math.max(8, clamp((hEnd - hStart) / dur, 0, 1) * W);

    ctx.fillStyle = inHook ? 'rgba(168, 85, 247, 0.92)' : 'rgba(168, 85, 247, 0.35)';
    ctx.fillRect(barStart, 0, barW, 5);

    const scoreTxt = hw.score != null ? ` · ${Math.round(Number(hw.score))}` : '';
    const pillTxt = inHook ? `HOOK ACTIVE ${hStart.toFixed(1)}–${hEnd.toFixed(1)}s${scoreTxt}` : `HOOK ${hStart.toFixed(1)}–${hEnd.toFixed(1)}s${scoreTxt}`;
    ctx.fillStyle = inHook ? 'rgba(124, 58, 237, 0.92)' : 'rgba(9, 9, 11, 0.78)';
    ctx.fillRect(10, 10, 178, 22);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(pillTxt, 16, 24);
  }
}
function seekPreview(time) {
  const ed = app.editor;
  const video = $('previewVideo');
  if (!ed || !video) return false;
  if (!ed.media.url || !ed.media.ready) {
    ed.notice = 'Preview is not ready to seek yet. Wait for the media metadata to load.';
    updateEditorChrome();
    return false;
  }
  const duration = Math.max(0, Number(ed.media.duration) || Number(video.duration) || 0);
  if (!(duration > 0)) return false;
  const target = clamp(Number(time) || 0, 0, duration);
  try { video.currentTime = target; } catch {
    ed.notice = 'The browser could not seek this preview.';
    updateEditorChrome();
    return false;
  }
  ed.media.currentTime = target;
  updateTransportUi();
  updateActiveTranscript(target);
  return true;
}
async function togglePreviewPlay() {
  const ed = app.editor;
  const video = $('previewVideo');
  if (!ed || !video) return;
  if (!ed.media.ready || !ed.media.url) {
    ed.notice = 'Preview is not ready to play yet.';
    updateEditorChrome();
    return;
  }
  try {
    if (video.paused || video.ended) {
      if (video.ended) video.currentTime = 0;
      await video.play();
    } else {
      video.pause();
    }
  } catch (e) {
    ed.notice = `Playback failed: ${e && e.message ? e.message : 'unknown browser error'}`;
    updateEditorChrome();
  }
}
function skipPreview(delta) {
  const ed = app.editor;
  if (!ed) return;
  const video = $('previewVideo');
  const current = Number(video && video.currentTime) || 0;
  seekPreview(current + delta);
}

function computeTranscriptWords(entry) {
  if (!entry) return [];
  const out = [];
  let offset = 0;
  for (const part of entry.parts || []) {
    const dur = Math.max(0, Number(part.end) - Number(part.start));
    for (const w of part.words || []) {
      const localStart = clamp(Number(w.start) - Number(part.start), 0, dur);
      const localEnd = clamp(Number(w.end) - Number(part.start), 0, dur);
      if (Number.isFinite(localStart) && Number.isFinite(localEnd) && localEnd > localStart && typeof w.text === 'string') {
        out.push({ start: offset + localStart, end: offset + localEnd, text: w.text });
      }
    }
    offset += dur;
  }
  out.sort((a, b) => a.start - b.start || a.end - b.end);
  return out;
}
function renderTranscript() {
  const ed = app.editor;
  if (!ed) return;
  const entry = activeEntry(ed);
  const words = computeTranscriptWords(entry);
  ed.transcriptWords = words;
  ed.transcriptButtons = [];
  const list = $('transcriptList');
  const count = $('transcriptCount');
  const empty = $('transcriptEmpty');
  if (!list) return;
  clear(list);
  if (count) count.textContent = `${words.length} word${words.length === 1 ? '' : 's'}`;
  if (empty) empty.hidden = words.length > 0;
  for (const w of words) {
    const btn = h('button', {
      type: 'button', class: 'transcript-word',
      title: `${formatSeconds(w.start)}–${formatSeconds(w.end)} in the preview · click to seek`,
      'aria-label': `Seek to ${formatSeconds(w.start)}: ${w.text}`
    }, w.text);
    btn.addEventListener('click', () => {
      if (suppressClickActive()) return;
      seekPreview(w.start);
    });
    list.appendChild(btn);
    ed.transcriptButtons.push({ el: btn, start: w.start, end: w.end });
  }
  updateActiveTranscript(ed.media.currentTime || 0);
}
function updateActiveTranscript(time) {
  const ed = app.editor;
  if (!ed || !ed.transcriptButtons) return;
  const t = Number(time) || 0;
  for (const item of ed.transcriptButtons) {
    const active = t >= item.start && t < item.end;
    item.el.classList.toggle('is-active', active);
  }
}

function sourceTimeAtPlayhead(ed) {
  const entry = activeEntry(ed);
  const video = $('previewVideo');
  const clip = ed.clips[ed.clipIndex - 1];
  const t = clamp(Number(video && video.currentTime) || Number(ed.media.currentTime) || 0, 0, Math.max(0, computedEntryDuration(entry)));
  const parts = (entry && entry.parts) || [];
  let offset = 0;
  for (const part of parts) {
    const dur = Math.max(0, part.end - part.start);
    if (t <= offset + dur + 1e-9) {
      return clamp(part.start + clamp(t - offset, 0, dur), part.start, part.end);
    }
    offset += dur;
  }
  if (parts.length) return parts[parts.length - 1].end;
  return clamp(Number(clip.start) + t, Number(clip.start), Number(clip.end));
}
function notifyEditor(ed, message) {
  ed.notice = message;
  announce(message, 'error');
  updateEditorChrome();
}
function splitTimelineAtPlayhead() {
  const ed = app.editor;
  if (!ed || ed.saving) return;
  const segs = ed.pending.segments;
  if (segs.length >= 20) { notifyEditor(ed, 'Timeline supports at most 20 segments.'); return; }
  const src = sourceTimeAtPlayhead(ed);
  const idx = segs.findIndex(s => src - s.start >= 0.5 && s.end - src >= 0.5);
  if (idx < 0) {
    notifyEditor(ed, 'Move the preview playhead at least 0.50s inside a segment to split it into two valid segments.');
    return;
  }
  const s = segs[idx];
  segs.splice(idx, 1, { start: s.start, end: src }, { start: src, end: s.end });
  ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = '';
  ed.notice = `Split segment ${idx + 1} at source ${formatSeconds(src)}. Save revision renders the new timeline.`;
  renderTimeline();
  updateEditorChrome();
  if ($('exportModal').open) renderExportModal();
}
function trimTimelineSegment(index, edge) {
  const ed = app.editor;
  if (!ed || ed.saving) return;
  const segs = ed.pending.segments;
  const s = segs[index];
  if (!s) return;
  const src = sourceTimeAtPlayhead(ed);
  if (edge === 'start') {
    if (!(src > s.start && s.end - src >= 0.5)) {
      notifyEditor(ed, `Cut start: place the preview playhead inside segment ${index + 1}, at least 0.50s before its end.`);
      return;
    }
    s.start = src;
    ed.notice = `Cut segment ${index + 1} start to source ${formatSeconds(src)}.`;
  } else {
    if (!(src < s.end && src - s.start >= 0.5)) {
      notifyEditor(ed, `Cut end: place the preview playhead inside segment ${index + 1}, at least 0.50s after its start.`);
      return;
    }
    s.end = src;
    ed.notice = `Cut segment ${index + 1} end to source ${formatSeconds(src)}.`;
  }
  ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = '';
  renderTimeline();
  updateEditorChrome();
  if ($('exportModal').open) renderExportModal();
}
function removeTimelineSegment(index) {
  const ed = app.editor;
  if (!ed || ed.saving) return;
  const segs = ed.pending.segments;
  if (segs.length <= 1) { notifyEditor(ed, 'Timeline requires at least one segment.'); return; }
  if (index < 0 || index >= segs.length) return;
  segs.splice(index, 1);
  ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = '';
  ed.notice = `Removed timeline segment ${index + 1}.`;
  renderTimeline();
  updateEditorChrome();
  if ($('exportModal').open) renderExportModal();
}
function resetTimelinePending() {
  const ed = app.editor;
  if (!ed || ed.saving) return;
  const clip = ed.clips[ed.clipIndex - 1];
  ed.pending.segments = [{ start: Number(clip.start), end: Number(clip.end) }];
  ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = '';
  ed.notice = 'Timeline segments reset to the full original clip.';
  renderTimeline();
  updateEditorChrome();
  if ($('exportModal').open) renderExportModal();
}
function timelineBoundsError(ed) {
  const clip = ed.clips[ed.clipIndex - 1];
  const segs = ed.pending.segments;
  if (!segs.length || segs.length > 20) return 'Timeline must have between 1 and 20 segments.';
  const clipStart = Number(clip.start), clipEnd = Number(clip.end);
  let total = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], start = Number(s.start), end = Number(s.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !(start >= clipStart && start < end && end <= clipEnd)) {
      return `Segment ${i + 1} is outside source bounds ${formatSeconds(clipStart)}–${formatSeconds(clipEnd)}.`;
    }
    if (end - start < 0.5) return `Segment ${i + 1} is shorter than 0.50s.`;
    total += end - start;
  }
  if (total > 120) return `Total ${formatSeconds(total)} exceeds the 120.00s maximum.`;
  return null;
}
function renderTimeline() {
  const ed = app.editor;
  if (!ed) return;
  const clip = ed.clips[ed.clipIndex - 1];
  const segs = ed.pending.segments;
  const total = segs.reduce((sum, s) => sum + Math.max(0, Number(s.end) - Number(s.start)), 0);
  const track = $('timelineTrack');
  const list = $('timelineList');
  const meta = $('timelineMeta');
  if (track) {
    clear(track);
    ed.playheadMarker = null;
    segs.forEach((seg, i) => {
      const dur = Math.max(0, Number(seg.end) - Number(seg.start));
      const block = h('div', {
        class: 'timeline-block',
        style: { flexGrow: String(Math.max(dur, 0.01)), flexShrink: '1', flexBasis: '0', minWidth: '8px' },
        title: `Segment ${i + 1}: source ${formatSeconds(seg.start)} → ${formatSeconds(seg.end)} (${formatDuration(dur)})`
      }, `S${i + 1} ${formatDuration(dur)}`);
      track.appendChild(block);
    });
    const marker = h('div', { class: 'timeline-marker', 'aria-hidden': 'true' });
    track.appendChild(marker);
    ed.playheadMarker = marker;
  }
  if (list) {
    clear(list);
    const toolbar = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
      (() => {
        const b = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: 'Split at playhead' });
        b.addEventListener('click', () => { if (!suppressClickActive()) splitTimelineAtPlayhead(); });
        return b;
      })(),
      h('span', { class: 'small muted', text: 'Cuts trim using the current preview time; save renders the revision.' })
    );
    list.appendChild(toolbar);
    segs.forEach((seg, i) => {
      const dur = Number(seg.end) - Number(seg.start);
      const cutStart = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: 'Cut start here', title: `Set segment ${i + 1} start to the current preview source time` });
      cutStart.addEventListener('click', () => { if (!suppressClickActive()) trimTimelineSegment(i, 'start'); });
      const cutEnd = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: 'Cut end here', title: `Set segment ${i + 1} end to the current preview source time` });
      cutEnd.addEventListener('click', () => { if (!suppressClickActive()) trimTimelineSegment(i, 'end'); });
      const remove = h('button', {
        type: 'button', class: 'btn btn-ghost btn-sm', text: 'Remove',
        title: segs.length <= 1 ? 'Unavailable: the timeline requires at least one segment.' : `Remove segment ${i + 1}`,
        disabled: segs.length <= 1
      });
      remove.addEventListener('click', () => { if (!suppressClickActive()) removeTimelineSegment(i); });
      const row = h('div', { class: 'timeline-row' },
        h('span', { class: 'timeline-row-index', text: `#${i + 1}` }),
        h('span', { class: 'timeline-range' }, `${formatSeconds(seg.start)} → ${formatSeconds(seg.end)} `, h('small', { text: `· ${formatDuration(dur)}` })),
        h('div', { class: 'timeline-actions' }, cutStart, cutEnd, remove)
      );
      list.appendChild(row);
    });
  }
  if (meta) {
    meta.classList.add('timeline-meta');
    const err = timelineBoundsError(ed);
    meta.classList.toggle('warning', !!err);
    meta.textContent = err
      ? `${segs.length} segment${segs.length === 1 ? '' : 's'} · total ${formatSeconds(total)} · ${err}`
      : `${segs.length} segment${segs.length === 1 ? '' : 's'} · total ${formatSeconds(total)} · max 120.00s · source bounds ${formatSeconds(clip.start)}–${formatSeconds(clip.end)}`;
  }
}
function updatePlayhead(time) {
  const ed = app.editor;
  if (!ed || !ed.playheadMarker) return;
  const duration = Math.max(0.0001, Number(ed.media.duration) || computedEntryDuration(activeEntry(ed)) || 1);
  const ratio = clamp((Number(time) || 0) / duration, 0, 1);
  ed.playheadMarker.style.left = `${(ratio * 100).toFixed(3)}%`;
}
function renderEditorAll() {
  const ed = app.editor;
  if (!ed) return;
  ensureRatioOptions();
  const clip = ed.clips[ed.clipIndex - 1];
  const title = $('editorProjectTitle');
  if (title) title.textContent = `Project ${ed.projectId.slice(0, 8)}`;
  const eyebrow = $('editorEyebrow');
  if (eyebrow) eyebrow.textContent = `STUDIO / CLIP ${ed.clipIndex} OF ${ed.clips.length}`;
  renderQueue();
  ed.transcriptWords = computeTranscriptWords(activeEntry(ed));
  renderTranscript();
  renderTimeline();
  renderInspectorFromPending();
  updatePreviewBadge();
  updateEditorChrome();
}

/* ==========================================================================
   Clip queue: real client-side thumbnails, search, sort, multi-select
   ========================================================================== */
function ensureRatioOptions() {
  const sel = $('ratioSelect');
  if (!sel || sel.options.length) return;
  clear(sel);
  for (const key of Object.keys(RATIOS)) {
    sel.appendChild(h('option', { value: key }, `${key} · ${RATIOS[key].label}`));
  }
}
function formatClipScores(clip) {
  if (!clip || typeof clip !== 'object') return '';
  const parts = [];
  if (Number.isFinite(clip.score)) parts.push(`score ${Number(clip.score).toFixed(1)}`);
  if (Number.isFinite(clip.rank) && (!Number.isFinite(clip.score) || Math.abs(Number(clip.rank) - Number(clip.score)) > 0.05)) {
    parts.push(`rank ${Number(clip.rank).toFixed(1)}`);
  }
  if (Number.isFinite(clip.relevance)) parts.push(`query ${(Number(clip.relevance) * 100).toFixed(0)}%`);
  if (Number.isFinite(clip.semantic_relevance)) parts.push(`semantic ${Number(clip.semantic_relevance).toFixed(2)}`);
  return parts.length ? `Heuristic · ${parts.join(' · ')}` : '';
}
function requestThumbnail(projectId, index) {
  const key = `${projectId}:${index}`;
  let item = app.thumbCache.get(key);
  if (item) return item;
  item = { projectId, index, key, status: 'loading', url: null, error: null };
  app.thumbCache.set(key, item);
  app.thumbQueue.push(item);
  pumpThumbQueue();
  return item;
}
function applyThumbToContainer(container, item) {
  clear(container);
  if (item.status === 'ready' && item.url) {
    const img = h('img', { src: item.url, alt: '', draggable: 'false' });
    container.appendChild(img);
    container.title = `Extracted frame from clip ${item.index}`;
  } else if (item.status === 'error') {
    container.textContent = 'No frame';
    container.title = item.error || 'Clip thumbnail unavailable.';
  } else {
    container.textContent = '…';
    container.title = 'Extracting a real frame from the clip…';
  }
}
function refreshThumbDom(item) {
  const containers = document.querySelectorAll('.clip-thumb');
  containers.forEach(container => {
    if (container.dataset.thumbKey === item.key) applyThumbToContainer(container, item);
  });
}
async function loadThumbnail(item) {
  const url = originalClipDownload(item.projectId, item.index);
  if (!url) throw new Error('No validated clip media route.');
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    let detail = '';
    try { detail = escapeErrorDetail(await response.json()); } catch {}
    throw new Error(detail || `Thumbnail request failed (${response.status})`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    video.src = objectUrl;
    await new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => fail(new Error('Thumbnail frame decode timed out.')), 12000);
      const cleanup = () => {
        window.clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onMeta);
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onError);
      };
      const done = () => { if (settled) return; settled = true; cleanup(); resolve(); };
      const fail = err => { if (settled) return; settled = true; cleanup(); reject(err); };
      const onMeta = () => {
        try {
          const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
          const target = duration > 0 ? clamp(duration * 0.15, Math.min(0.01, duration / 2), Math.min(0.75, duration * 0.5)) : 0;
          video.currentTime = target;
        } catch (e) { fail(new Error('Could not seek clip for thumbnail.')); }
      };
      const onSeeked = () => done();
      const onError = () => fail(new Error('Clip video could not be decoded for a thumbnail.'));
      video.addEventListener('loadedmetadata', onMeta, { once: true });
      video.addEventListener('seeked', onSeeked, { once: true });
      video.addEventListener('error', onError, { once: true });
      try { video.load(); } catch (e) { fail(new Error('Could not load clip for thumbnail.')); }
    });
    const W = 124, H = 172;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!ctx || !vw || !vh) throw new Error('Decoded frame had no dimensions.');
    const scale = Math.max(W / vw, H / vh);
    const sw = W / scale, sh = H / scale;
    ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, W, H);
    item.url = canvas.toDataURL('image/jpeg', 0.78);
    item.status = 'ready';
    item.error = null;
  } finally {
    try { video.pause(); } catch {}
    video.removeAttribute('src');
    try { video.load(); } catch {}
    URL.revokeObjectURL(objectUrl);
  }
}
async function pumpThumbQueue() {
  if (app.thumbBusy) return;
  const item = app.thumbQueue.shift();
  if (!item) return;
  app.thumbBusy = true;
  try {
    await loadThumbnail(item);
  } catch (e) {
    item.status = 'error';
    item.url = null;
    item.error = e && e.message ? e.message : 'Thumbnail unavailable.';
  } finally {
    app.thumbBusy = false;
    refreshThumbDom(item);
    if (app.thumbQueue.length) pumpThumbQueue();
  }
}
function updateQueueSelectionUi() {
  const ed = app.editor;
  if (!ed) return;
  const count = ed.selected.size;
  const countEl = $('queueSelectedCount');
  if (countEl) countEl.textContent = `${count} selected`;
  const batchBtn = $('queueBatchBtn');
  if (batchBtn) {
    batchBtn.disabled = count === 0;
    batchBtn.title = count === 0 ? 'Select one or more clips in the queue to batch export.' : `Batch export ${count} selected clip${count === 1 ? '' : 's'}.`;
  }
  document.querySelectorAll('#clipQueueList .clip-row').forEach(row => {
    const idx = Number(row.dataset.clipIndex);
    const selected = ed.selected.has(idx);
    row.classList.toggle('is-selected', selected);
    const cb = row.querySelector('.clip-select');
    if (cb && cb.checked !== selected) cb.checked = selected;
  });
}
function toggleClipSelection(index, checked) {
  const ed = app.editor;
  if (!ed) return;
  if (checked) ed.selected.add(index); else ed.selected.delete(index);
  updateQueueSelectionUi();
}
function renderQueue() {
  const ed = app.editor;
  if (!ed) return;
  ensureRatioOptions();
  const q = (ed.queueSearch || '').trim().toLowerCase();
  const sort = ed.queueSort || 'order';
  let items = ed.clips.map((clip, idx) => ({ clip, index: idx + 1 }));
  if (q) {
    items = items.filter(({ clip, index }) => {
      const parts = [String(index), `clip ${index}`, formatSeconds(clip.start), formatSeconds(clip.end), clipWords(clip).map(w => w.text).join(' ').toLowerCase(), formatClipScores(clip).toLowerCase()];
      return parts.some(part => part.includes(q));
    });
  }
  const sorted = items.slice();
  if (sort === 'quality') {
    sorted.sort((a, b) => {
      const av = scoreValue(a.clip), bv = scoreValue(b.clip);
      if (av == null && bv == null) return a.index - b.index;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (bv - av) || (a.index - b.index);
    });
  } else if (sort === 'duration-desc') {
    sorted.sort((a, b) => (clipDuration(b.clip) - clipDuration(a.clip)) || (a.index - b.index));
  } else if (sort === 'duration-asc') {
    sorted.sort((a, b) => (clipDuration(a.clip) - clipDuration(b.clip)) || (a.index - b.index));
  }
  const list = $('clipQueueList');
  const status = $('queueStatus');
  if (!list) return;
  clear(list);
  if (status) {
    status.textContent = items.length === ed.clips.length
      ? `${ed.clips.length} clip${ed.clips.length === 1 ? '' : 's'} · active clip ${ed.clipIndex}`
      : `Showing ${items.length} of ${ed.clips.length} clip(s) matching “${ed.queueSearch.trim()}” · active clip ${ed.clipIndex}`;
  }
  if (!sorted.length) {
    list.appendChild(h('li', { class: 'clip-queue-empty', text: 'No clips in this project match your clip search.' }));
    updateQueueSelectionUi();
    return;
  }
  for (const { clip, index } of sorted) {
    const active = index === ed.clipIndex;
    const selected = ed.selected.has(index);
    const row = h('li', { class: `clip-row${active ? ' is-active' : ''}${selected ? ' is-selected' : ''}`, 'data-clip-index': String(index) });
    const wrap = h('span', { class: 'clip-select-wrap' });
    const cb = h('input', {
      type: 'checkbox', class: 'clip-select', checked: selected,
      'aria-label': `Select clip ${index} for batch export`,
      title: 'Select for batch export'
    });
    cb.addEventListener('change', () => {
      if (suppressClickActive()) { cb.checked = ed.selected.has(index); return; }
      toggleClipSelection(index, cb.checked);
    });
    wrap.appendChild(cb);
    const thumbKey = `${ed.projectId}:${index}`;
    const thumb = h('span', { class: 'clip-thumb', 'data-thumb-key': thumbKey, 'aria-hidden': 'true' });
    applyThumbToContainer(thumb, requestThumbnail(ed.projectId, index));
    const scores = formatClipScores(clip);
    const open = h('button', {
      type: 'button', class: 'clip-open',
      'aria-label': `Open clip ${index} in the studio${active ? ' (active)' : ''}`,
      'aria-current': active ? 'true' : null
    },
      thumb,
      h('span', { class: 'clip-info' },
        h('span', { class: 'clip-title' }, active ? h('span', { class: 'active-dot', 'aria-hidden': 'true' }) : null, `Clip ${index}`),
        h('span', { class: 'clip-meta', text: `${formatDuration(clipDuration(clip))} · source ${formatSeconds(clip.start)}–${formatSeconds(clip.end)}` }),
        scores ? h('span', { class: 'clip-scores', text: scores }) : null
      )
    );
    open.addEventListener('click', () => {
      if (suppressClickActive()) return;
      if (app.editor !== ed) return;
      switchEditorClip(index);
    });
    attachLongPress(open, () => [
      { label: `Open clip ${index}`, icon: 'clip', action: () => { if (app.editor === ed) switchEditorClip(index); } },
      { label: ed.selected.has(index) ? 'Deselect for batch' : 'Select for batch', icon: 'check', action: () => toggleClipSelection(index, !ed.selected.has(index)) },
      { label: 'Copy clip media link', icon: 'share', action: async () => {
        const url = originalClipDownload(ed.projectId, index);
        if (!url) return;
        const ok = await copyText(new URL(url, location.origin).href);
        announce(ok ? 'Clip media link copied.' : 'Could not copy clip media link.', ok ? 'ok' : 'error');
      } }
    ]);
    row.append(wrap, open);
    list.appendChild(row);
  }
  updateQueueSelectionUi();
}

/* ==========================================================================
   Inspector: captions, reframe/audio unavailable notes, brand controls
   ========================================================================== */
function updateCaptionPresetPressed() {
  const ed = app.editor;
  const root = $('captionPresets');
  if (!ed || !root) return;
  const brand = normalizeBrand(ed.pending.brand);
  root.querySelectorAll('.preset-card').forEach(btn => {
    if (btn.disabled) return;
    const preset = CAPTION_PRESETS.find(p => p.id === btn.dataset.preset);
    const pressed = !!preset && brand.style === preset.style && brand.font_size === preset.font_size;
    btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  });
}
function updateBrandPalettePressed() {
  const ed = app.editor;
  const root = $('brandPalette');
  if (!ed || !root) return;
  const accent = typeof ed.pending.brand.accent === 'string' ? ed.pending.brand.accent.toUpperCase() : '';
  root.querySelectorAll('.swatch').forEach(sw => {
    sw.setAttribute('aria-pressed', sw.dataset.color === accent ? 'true' : 'false');
  });
}
function syncBrandControls() {
  const ed = app.editor;
  if (!ed) return;
  const brand = normalizeBrand(ed.pending.brand);
  const rawAccent = typeof ed.pending.brand.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(ed.pending.brand.accent)
    ? ed.pending.brand.accent.toUpperCase() : brand.accent;
  const style = $('captionStyle');
  if (style) style.value = brand.style;
  document.querySelectorAll('input[name=captionWeight]').forEach(r => { r.checked = r.value === brand.weight; });
  const color = $('captionAccent');
  if (color) color.value = rawAccent.toLowerCase();
  const hex = $('captionAccentHex');
  if (hex) hex.value = rawAccent;
  const err = $('captionAccentError');
  if (err) err.hidden = true;
  const size = $('captionFontSize');
  if (size) size.value = String(brand.font_size);
  const out = $('captionFontSizeOut');
  if (out) out.textContent = String(brand.font_size);
  const pos = $('captionPosition');
  if (pos) pos.value = brand.position;
  const wm = $('brandWatermark');
  if (wm && document.activeElement !== wm) wm.value = brand.watermark;
  const wmLogo = $('brandWatermarkLogo');
  if (wmLogo) wmLogo.checked = !!brand.watermark_logo;
  updateCaptionPresetPressed();
  updateBrandPalettePressed();
}
function renderCaptionPresets() {
  const root = $('captionPresets');
  if (!root) return;
  const ed = app.editor;
  clear(root);
  if (!ed) return;
  const brand = normalizeBrand(ed.pending.brand);
  for (const preset of CAPTION_PRESETS) {
    const pressed = !preset.disabled && brand.style === preset.style && brand.font_size === preset.font_size;
    const btn = h('button', {
      type: 'button', class: 'preset-card', 'data-preset': preset.id,
      'aria-pressed': pressed ? 'true' : 'false',
      disabled: !!preset.disabled,
      title: preset.disabled ? `Unavailable: ${preset.reason}` : `${preset.name}: ${preset.desc}`
    },
      h('span', { text: preset.name }),
      h('small', { text: preset.desc }),
      preset.disabled ? h('small', { class: 'preset-reason', text: `Unavailable: ${preset.reason}` }) : null
    );
    if (!preset.disabled) {
      btn.addEventListener('click', () => {
        if (suppressClickActive()) return;
        const e = app.editor;
        if (!e || e.saving) return;
        e.pending.brand.style = preset.style;
        e.pending.brand.font_size = preset.font_size;
        e.saveError = null; e.exportMessage = ''; e.notice = `Caption preset applied: ${preset.name}.`;
        syncBrandControls();
        updateEditorChrome();
      });
    }
    root.appendChild(btn);
  }
}
function renderBrandPalette() {
  const root = $('brandPalette');
  if (!root) return;
  const ed = app.editor;
  clear(root);
  if (!ed) return;
  const accent = typeof ed.pending.brand.accent === 'string' ? ed.pending.brand.accent.toUpperCase() : '';
  for (const swatch of PALETTE) {
    const color = swatch.color.toUpperCase();
    const btn = h('button', {
      type: 'button', class: 'swatch', 'data-color': color,
      style: { background: swatch.color },
      'aria-label': `Use ${swatch.name} accent ${color}`,
      'aria-pressed': accent === color ? 'true' : 'false',
      title: `${swatch.name} ${color}`
    });
    btn.addEventListener('click', () => {
      if (suppressClickActive()) return;
      const e = app.editor;
      if (!e || e.saving) return;
      e.pending.brand.accent = color;
      e.saveError = null; e.exportMessage = ''; e.notice = `Brand accent set to ${color}.`;
      const colorInput = $('captionAccent');
      if (colorInput) colorInput.value = color.toLowerCase();
      const hexInput = $('captionAccentHex');
      if (hexInput) hexInput.value = color;
      const err = $('captionAccentError');
      if (err) err.hidden = true;
      updateBrandPalettePressed();
      updateEditorChrome();
    });
    root.appendChild(btn);
  }
}
function updateCaptionWordsStatus() {
  const ed = app.editor;
  if (!ed) return;
  const status = $('captionWordsStatus');
  if (!status) return;
  status.classList.add('form-message');
  const clip = ed.clips[ed.clipIndex - 1];
  const original = clipWords(clip).map(w => w.text);
  const countEl = $('captionWordsCount');
  if (countEl) countEl.textContent = String(original.length);
  const lines = ed.pending.wordsOverride === null ? original.slice() : ed.pending.wordsOverride;
  if (lines.length !== original.length) {
    setMessage(status, `${lines.length} line(s) entered; the backend requires exactly ${original.length} timed word(s).`, 'error');
  } else if (ed.pending.wordsOverride === null) {
    setMessage(status, `Matches the original transcript (${original.length} word${original.length === 1 ? '' : 's'}); no override will be sent.`, '');
  } else {
    setMessage(status, `Caption override ready: ${original.length} line(s) match the timed word count.`, 'ok');
  }
}
function setInspectorTab(tab, opts = {}) {
  const ed = app.editor;
  if (!ed) return;
  const allowed = ['captions', 'reframe', 'audio', 'brand'];
  const next = allowed.includes(tab) ? tab : 'captions';
  ed.inspectorTab = next;
  document.querySelectorAll('[data-inspector-tab]').forEach(btn => {
    const active = btn.dataset.inspectorTab === next;
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
    btn.tabIndex = active ? 0 : -1;
  });
  allowed.forEach(name => {
    const panel = $(`inspector-${name}`);
    if (panel) panel.hidden = name !== next;
  });
  if (opts.focus) {
    const btn = document.querySelector(`[data-inspector-tab="${next}"]`);
    if (btn) btn.focus();
  }
}
function syncReframeControls() {
  const ed = app.editor;
  if (!ed) return;
  const rf = normalizeReframe(ed.pending.reframe);
  const caps = app.capabilities;
  const canAuto = !caps || !caps.features || caps.features.face_reframe !== false;
  document.querySelectorAll('input[name="reframeMode"]').forEach(r => {
    r.checked = r.value === rf.mode;
    if (r.value === 'auto') r.disabled = !canAuto;
  });
  const ox = $('reframeOffsetX'), oy = $('reframeOffsetY'), zm = $('reframeZoom');
  const oxOut = $('reframeOffsetXOut'), oyOut = $('reframeOffsetYOut'), zmOut = $('reframeZoomOut');
  const isManual = rf.mode === 'manual';
  const isSplit = rf.mode === 'split';
  if (ox) { ox.value = String(rf.offset_x); ox.disabled = !isManual; }
  if (oy) { oy.value = String(rf.offset_y); oy.disabled = !isManual; }
  if (zm) { zm.value = String(rf.zoom); zm.disabled = isSplit; }
  if (oxOut) oxOut.textContent = rf.offset_x.toFixed(2);
  if (oyOut) oyOut.textContent = rf.offset_y.toFixed(2);
  if (zmOut) zmOut.textContent = `${rf.zoom.toFixed(2)}×`;

  const modeNote = $('reframeModeNote');
  if (modeNote) {
    if (rf.mode === 'auto') modeNote.textContent = 'Active-speaker tracking smoothly pans the crop across detected faces with hysteresis smoothing.';
    else if (rf.mode === 'manual') modeNote.textContent = 'Manual crop offset and zoom lock the viewport for the rendered export.';
    else modeNote.textContent = 'Split-screen stacks top/bottom panels for vertical ratios (9:16, 4:5, 1:1).';
  }

  const tele = $('reframeTelemetryBody');
  if (tele) {
    const clip = ed.clips[ed.clipIndex - 1];
    const tr = ed.tracking;
    const sub = clip && clip.subscores ? clip.subscores : null;
    clear(tele);
    const grid = h('div', { class: 'telemetry-grid' });
    if (ed.trackingLoading) {
      tele.textContent = 'Analyzing frames with OpenCV…';
    } else {
      if (tr) {
        const conf = Math.round((Number(tr.tracking_confidence) || 0) * 100);
        grid.append(
          h('span', {}, 'Detector ', h('strong', { text: 'OpenCV' })),
          h('span', {}, 'Confidence ', h('strong', { text: `${conf}%` })),
          h('span', {}, 'Sampled ', h('strong', { text: `${tr.frames_sampled || 0}f` })),
          h('span', {}, 'Speakers ', h('strong', { text: String(tr.speaker_count_estimate || 0) }))
        );
      } else {
        grid.append(h('span', {}, 'Tracking ', h('strong', { text: ed.trackingError || 'Pending' })));
      }
      if (sub) {
        for (const k of ['hook', 'story', 'pacing', 'clarity', 'visual']) {
          if (sub[k] != null) grid.append(h('span', {}, `${k} `, h('strong', { text: `${Math.round(Number(sub[k]))}` })));
        }
      }
      tele.appendChild(grid);
      if (clip && Array.isArray(clip.reasons) && clip.reasons.length) {
        tele.appendChild(h('p', { class: 'small muted', style: { marginTop: '6px' }, text: clip.reasons.slice(0, 3).join(' · ') }));
      }
    }
  }
}

function syncAudioControls() {
  const ed = app.editor;
  if (!ed) return;
  const au = normalizeAudio(ed.pending.audio);
  const caps = app.capabilities;
  const ff = (caps && caps.ffmpeg) || {};
  const hasFf = !caps || ff.available !== false;
  const hasAfftdn = !caps || ff.afftdn !== false;
  const hasLoudnorm = !caps || ff.loudnorm !== false;

  const remSil = $('audioRemoveSilence');
  const minSil = $('audioMinSilence');
  const padSil = $('audioSilencePad');
  const remFill = $('audioRemoveFillers');
  const denoise = $('audioDenoise');
  const loud = $('audioLoudnorm');
  const fillerBtn = $('removeFillerBtn');

  if (remSil) { remSil.checked = au.remove_silence; remSil.disabled = !hasFf; }
  if (minSil) { minSil.value = String(au.min_silence_s); minSil.disabled = !hasFf || !au.remove_silence; }
  if (padSil) { padSil.value = String(au.silence_pad_s); padSil.disabled = !hasFf || !au.remove_silence; }
  if ($('audioMinSilenceOut')) $('audioMinSilenceOut').textContent = `${au.min_silence_s.toFixed(2)}s`;
  if ($('audioSilencePadOut')) $('audioSilencePadOut').textContent = `${au.silence_pad_s.toFixed(2)}s`;
  if (remFill) { remFill.checked = au.remove_fillers; remFill.disabled = !hasFf; }
  if (denoise) { denoise.checked = au.denoise; denoise.disabled = !hasAfftdn; }
  if (loud) { loud.checked = au.loudnorm; loud.disabled = !hasLoudnorm; }
  if (fillerBtn) {
    fillerBtn.disabled = !hasFf;
    fillerBtn.setAttribute('aria-pressed', au.remove_fillers ? 'true' : 'false');
    fillerBtn.textContent = au.remove_fillers ? 'Filler removal: ON' : 'Remove filler words';
  }
  const fillerNote = $('fillerNote');
  if (fillerNote) {
    fillerNote.className = 'small muted';
    fillerNote.textContent = au.remove_fillers
      ? 'Filler words (um, uh, erm, …) will be cut with cumulative caption remapping when you save a revision.'
      : 'Enables backend filler-word cutting and cumulative caption remapping on Save revision.';
  }

  const statsNote = $('audioStatsNote');
  if (statsNote) {
    const entry = activeEntry(ed);
    if (entry && entry.audioStats && entry.audioStats.removed_seconds > 0) {
      const s = entry.audioStats;
      statsNote.textContent = `Active revision cut ${Number(s.removed_seconds).toFixed(2)}s across ${s.segment_count} segment(s) (${s.removed_fillers || 0} filler(s) removed).`;
    } else {
      const enabled = [];
      if (au.remove_silence) enabled.push(`dead-air ≥${au.min_silence_s.toFixed(2)}s`);
      if (au.remove_fillers) enabled.push('filler removal');
      if (au.denoise) enabled.push('afftdn denoise');
      if (au.loudnorm) enabled.push('-14 LUFS loudnorm');
      statsNote.textContent = enabled.length
        ? `Pending audio pipeline: ${enabled.join(' + ')}. Save revision to render.`
        : 'Audio cleanup filters and cumulative caption remapping apply when you save a revision.';
    }
  }
}

function renderInspectorFromPending() {
  const ed = app.editor;
  if (!ed) return;
  const brand = normalizeBrand(ed.pending.brand);
  const wm = $('brandWatermark');
  if (wm) wm.value = brand.watermark;
  const wmLogo = $('brandWatermarkLogo');
  if (wmLogo) wmLogo.checked = !!brand.watermark_logo;
  const words = $('captionWords');
  if (words) words.value = ed.wordsText;
  const emoji = $('captionEmoji');
  if (emoji) emoji.checked = false;
  const err = $('captionAccentError');
  if (err) err.hidden = true;
  syncBrandControls();
  syncReframeControls();
  syncAudioControls();
  updateOverlayButtonsUi();
  renderCaptionPresets();
  renderBrandPalette();
  updateCaptionWordsStatus();
  setInspectorTab(ed.inspectorTab || 'captions', { focus: false });
}

/* ==========================================================================
   Editor events, transport bindings and mobile drawers
   ========================================================================== */
function closeEditorSheets(returnFocus = true) {
  const which = app.ui.sheet;
  const queuePanel = $('clipQueuePanel');
  const inspectorPanel = $('inspectorPanel');
  [queuePanel, inspectorPanel].forEach(panel => {
    if (!panel) return;
    panel.classList.remove('open');
    panel.removeAttribute('role');
    panel.removeAttribute('aria-modal');
  });
  const openQueue = $('openQueueBtn');
  const openInspector = $('openInspectorBtn');
  if (openQueue) openQueue.setAttribute('aria-expanded', 'false');
  if (openInspector) openInspector.setAttribute('aria-expanded', 'false');
  const backdrop = $('sheetBackdrop');
  if (backdrop) { backdrop.classList.remove('open'); backdrop.hidden = true; }
  document.body.classList.remove('sheet-open');
  app.ui.sheet = null;
  if (returnFocus && which) {
    const target = which === 'queue' ? openQueue : openInspector;
    if (target && target.offsetParent !== null) target.focus();
  }
}
function openEditorSheet(which) {
  if (!app.editor || (which !== 'queue' && which !== 'inspector')) return;
  closeTransientPanels();
  closeEditorSheets(false);
  app.ui.sheet = which;
  const panel = which === 'queue' ? $('clipQueuePanel') : $('inspectorPanel');
  const backdrop = $('sheetBackdrop');
  if (panel) {
    panel.classList.add('open');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
  }
  document.body.classList.add('sheet-open');
  if (backdrop) {
    backdrop.hidden = false;
    void backdrop.offsetWidth;
    backdrop.classList.add('open');
  }
  const openBtn = which === 'queue' ? $('openQueueBtn') : $('openInspectorBtn');
  if (openBtn) openBtn.setAttribute('aria-expanded', 'true');
  window.setTimeout(() => {
    if (app.ui.sheet !== which) return;
    const closer = which === 'queue' ? $('closeQueueBtn') : $('closeInspectorBtn');
    if (closer) closer.focus();
  }, reduceMotion ? 0 : 40);
}
function closeAnyOpenDialogs() {
  document.querySelectorAll('dialog[open]').forEach(dialog => {
    try { dialog.close(); } catch {}
  });
}
function commitBrandAccent(accent) {
  const ed = app.editor;
  if (!ed) return;
  const color = accent.toUpperCase();
  ed.pending.brand.accent = color;
  ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = ''; ed.notice = '';
  const colorInput = $('captionAccent');
  if (colorInput) colorInput.value = color.toLowerCase();
  const hexInput = $('captionAccentHex');
  if (hexInput) hexInput.value = color;
  const err = $('captionAccentError');
  if (err) err.hidden = true;
  updateBrandPalettePressed();
  updateEditorChrome();
}
function initEditorEvents() {
  ensureRatioOptions();
  const undoBtn = $('undoBtn'), redoBtn = $('redoBtn');
  if (undoBtn && !undoBtn.firstChild) undoBtn.appendChild(icon('undo'));
  if (redoBtn && !redoBtn.firstChild) redoBtn.appendChild(icon('redo'));
  const wfStatus = $('waveformStatus');
  if (wfStatus) wfStatus.classList.add('form-message');

  $('editorBack').addEventListener('click', exitEditor);
  $('ratioSelect').addEventListener('change', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    ed.pending.ratio = event.currentTarget.value;
    ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
    loadClipTracking(ed, ed.pending.ratio);
    updateEditorChrome();
  });
  undoBtn.addEventListener('click', () => { if (!suppressClickActive()) undoEditor(); });
  redoBtn.addEventListener('click', () => { if (!suppressClickActive()) redoEditor(); });
  $('saveBtn').addEventListener('click', () => { if (!suppressClickActive()) savePending(); });
  $('shareBtn').addEventListener('click', async () => {
    const ed = app.editor;
    if (!ed) return;
    const link = new URL(`#/editor/${ed.projectId}/${ed.clipIndex}`, location.href).href;
    const ok = await copyText(link);
    announce(ok ? 'Editor link copied.' : 'Could not copy editor link.', ok ? 'ok' : 'error');
  });
  $('exportBtn').addEventListener('click', () => { if (!suppressClickActive()) openExportModal(); });
  $('batchBtn').addEventListener('click', () => {
    if (suppressClickActive()) return;
    const ed = app.editor;
    if (!ed) return;
    const indices = ed.selected.size ? Array.from(ed.selected).sort((a, b) => a - b) : ed.clips.map((_, i) => i + 1);
    openBatchModal(indices);
  });

  const video = $('previewVideo');
  video.addEventListener('loadedmetadata', () => {
    const ed = app.editor;
    if (!ed || !video.getAttribute('src') || !ed.media.url) return;
    const d = Number(video.duration);
    if (Number.isFinite(d) && d > 0) ed.media.duration = d;
    ed.media.ready = true;
    ed.media.error = null;
    ed.media.currentTime = clamp(Number(video.currentTime) || 0, 0, ed.media.duration || 0);
    $('videoEmpty').hidden = true;
    updateTransportUi();
    updateActiveTranscript(ed.media.currentTime);
  });
  video.addEventListener('durationchange', () => {
    const ed = app.editor;
    if (!ed || !ed.media.ready || !video.getAttribute('src')) return;
    const d = Number(video.duration);
    if (Number.isFinite(d) && d > 0) ed.media.duration = d;
    updateTransportUi();
  });
  const syncFromVideo = () => {
    const ed = app.editor;
    if (!ed || !video.getAttribute('src')) return;
    const t = Number(video.currentTime) || 0;
    ed.media.currentTime = t;
    updateTransportUi();
    updateActiveTranscript(t);
  };
  video.addEventListener('timeupdate', syncFromVideo);
  video.addEventListener('seeked', syncFromVideo);
  video.addEventListener('play', updateTransportUi);
  video.addEventListener('pause', updateTransportUi);
  video.addEventListener('ended', updateTransportUi);
  video.addEventListener('error', () => {
    const ed = app.editor;
    if (!ed || !ed.media.url || !video.getAttribute('src')) return;
    ed.media.ready = false;
    ed.media.error = 'Preview media failed to load.';
    showVideoEmpty('Preview unavailable: the rendered media could not be loaded.');
    updateTransportUi();
  });
  $('playBtn').addEventListener('click', () => { if (!suppressClickActive()) togglePreviewPlay(); });
  $('back5Btn').addEventListener('click', () => { if (!suppressClickActive()) skipPreview(-5); });
  $('fwd5Btn').addEventListener('click', () => { if (!suppressClickActive()) skipPreview(5); });
  $('seekBar').addEventListener('input', event => {
    const ed = app.editor;
    if (!ed || !ed.media.ready) return;
    const duration = Number(ed.media.duration) || 0;
    const ratio = clamp(Number(event.currentTarget.value) / 100, 0, 1);
    seekPreview(ratio * duration);
  });
  $('muteBtn').addEventListener('click', () => {
    const ed = app.editor;
    if (!ed || !ed.media.url) return;
    video.muted = !video.muted;
    updateTransportUi();
  });
  const waveform = $('waveform');
  waveform.addEventListener('click', event => {
    const ed = app.editor;
    if (!ed || !ed.media.url) return;
    const rect = waveform.getBoundingClientRect();
    if (!(rect.width > 0)) return;
    const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    const duration = Number(ed.media.duration) || computedEntryDuration(activeEntry(ed));
    if (duration > 0) seekPreview(ratio * duration);
  });
  waveform.addEventListener('keydown', event => {
    const ed = app.editor;
    if (!ed) return;
    const duration = Number(ed.media.duration) || 0;
    const current = Number(video.currentTime) || 0;
    let target = null;
    if (event.key === 'ArrowLeft') target = current - (event.shiftKey ? 5 : 1);
    else if (event.key === 'ArrowRight') target = current + (event.shiftKey ? 5 : 1);
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = duration;
    else if (event.key === 'PageUp') target = current + 5;
    else if (event.key === 'PageDown') target = current - 5;
    if (target === null) return;
    event.preventDefault();
    seekPreview(target);
  });

  $('openQueueBtn').addEventListener('click', () => { if (!suppressClickActive()) openEditorSheet('queue'); });
  $('openInspectorBtn').addEventListener('click', () => { if (!suppressClickActive()) openEditorSheet('inspector'); });
  $('closeQueueBtn').addEventListener('click', () => closeEditorSheets());
  $('closeInspectorBtn').addEventListener('click', () => closeEditorSheets());
  $('sheetBackdrop').addEventListener('click', () => closeEditorSheets());
  $('openQueueBtn').setAttribute('aria-controls', 'clipQueuePanel');
  $('openQueueBtn').setAttribute('aria-expanded', 'false');
  $('openInspectorBtn').setAttribute('aria-controls', 'inspectorPanel');
  $('openInspectorBtn').setAttribute('aria-expanded', 'false');

  $('clipSearch').addEventListener('input', event => {
    const ed = app.editor;
    if (!ed) return;
    ed.queueSearch = event.currentTarget.value;
    renderQueue();
  });
  $('clipSort').addEventListener('change', event => {
    const ed = app.editor;
    if (!ed) return;
    ed.queueSort = event.currentTarget.value;
    renderQueue();
  });
  $('queueBatchBtn').addEventListener('click', () => {
    if (suppressClickActive()) return;
    const ed = app.editor;
    if (!ed || !ed.selected.size) return;
    openBatchModal(Array.from(ed.selected).sort((a, b) => a - b));
  });
  $('timelineResetBtn').addEventListener('click', () => { if (!suppressClickActive()) resetTimelinePending(); });

  // Preview overlay toggle buttons
  const bindOverlayBtn = (id, key) => {
    const btn = $(id);
    if (!btn) return;
    btn.addEventListener('click', () => {
      const ed = app.editor;
      if (!ed || btn.disabled) return;
      ed.overlays[key] = !ed.overlays[key];
      updateOverlayButtonsUi();
      drawPreviewOverlay();
    });
  };
  bindOverlayBtn('overlayFace', 'face');
  bindOverlayBtn('overlaySafe', 'safe');
  bindOverlayBtn('overlayHook', 'hook');
  window.addEventListener('resize', () => { if (app.editor) drawPreviewOverlay(); });

  // Reframe inspector controls
  document.querySelectorAll('input[name="reframeMode"]').forEach(radio => {
    radio.addEventListener('change', () => {
      const ed = app.editor;
      if (!ed || ed.saving || !radio.checked) return;
      ed.pending.reframe.mode = radio.value;
      ed.saveError = null; ed.exportMessage = ''; ed.notice = `Reframe mode set to ${radio.value}.`;
      syncReframeControls();
      updateEditorChrome();
    });
  });
  if ($('reframeOffsetX')) {
    $('reframeOffsetX').addEventListener('input', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.reframe.offset_x = clamp(Number(event.currentTarget.value) || 0, -1, 1);
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncReframeControls();
      updateEditorChrome();
    });
  }
  if ($('reframeOffsetY')) {
    $('reframeOffsetY').addEventListener('input', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.reframe.offset_y = clamp(Number(event.currentTarget.value) || 0, -1, 1);
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncReframeControls();
      updateEditorChrome();
    });
  }
  if ($('reframeZoom')) {
    $('reframeZoom').addEventListener('input', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.reframe.zoom = clamp(Number(event.currentTarget.value) || 1, 1, 2);
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncReframeControls();
      updateEditorChrome();
    });
  }
  if ($('reframeResetBtn')) {
    $('reframeResetBtn').addEventListener('click', () => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.reframe = normalizeReframe(DEFAULT_REFRAME);
      ed.saveError = null; ed.exportMessage = ''; ed.notice = 'Reframe settings reset to auto tracking.';
      syncReframeControls();
      updateEditorChrome();
    });
  }

  // Audio inspector controls & timeline filler toggle
  if ($('audioRemoveSilence')) {
    $('audioRemoveSilence').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.audio.remove_silence = !!event.currentTarget.checked;
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncAudioControls();
      updateEditorChrome();
    });
  }
  if ($('audioMinSilence')) {
    $('audioMinSilence').addEventListener('input', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.audio.min_silence_s = clamp(Number(event.currentTarget.value) || 0.7, 0.25, 5);
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncAudioControls();
      updateEditorChrome();
    });
  }
  if ($('audioSilencePad')) {
    $('audioSilencePad').addEventListener('input', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.audio.silence_pad_s = clamp(Number(event.currentTarget.value) || 0.14, 0, 0.5);
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncAudioControls();
      updateEditorChrome();
    });
  }
  if ($('audioRemoveFillers')) {
    $('audioRemoveFillers').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.audio.remove_fillers = !!event.currentTarget.checked;
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncAudioControls();
      updateEditorChrome();
    });
  }
  if ($('removeFillerBtn')) {
    $('removeFillerBtn').addEventListener('click', () => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.audio.remove_fillers = !ed.pending.audio.remove_fillers;
      ed.saveError = null; ed.exportMessage = '';
      ed.notice = ed.pending.audio.remove_fillers ? 'Filler-word removal enabled for next revision.' : 'Filler-word removal disabled.';
      syncAudioControls();
      updateEditorChrome();
    });
  }
  if ($('audioDenoise')) {
    $('audioDenoise').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.audio.denoise = !!event.currentTarget.checked;
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncAudioControls();
      updateEditorChrome();
    });
  }
  if ($('audioLoudnorm')) {
    $('audioLoudnorm').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.audio.loudnorm = !!event.currentTarget.checked;
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      syncAudioControls();
      updateEditorChrome();
    });
  }

  const tabs = Array.from(document.querySelectorAll('[data-inspector-tab]'));
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      if (suppressClickActive()) return;
      setInspectorTab(tab.dataset.inspectorTab, { focus: false });
    });
    tab.addEventListener('keydown', event => {
      let next = -1;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      if (next < 0) return;
      event.preventDefault();
      setInspectorTab(tabs[next].dataset.inspectorTab, { focus: true });
    });
  });

  $('captionStyle').addEventListener('change', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    ed.pending.brand.style = event.currentTarget.value;
    ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
    updateCaptionPresetPressed();
    updateEditorChrome();
  });
  document.querySelectorAll('input[name="captionWeight"]').forEach(radio => {
    radio.addEventListener('change', () => {
      const ed = app.editor;
      if (!ed || ed.saving || !radio.checked) return;
      ed.pending.brand.weight = radio.value;
      ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
      updateEditorChrome();
    });
  });
  $('captionAccent').addEventListener('input', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    const value = event.currentTarget.value;
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      const hex = $('captionAccentHex');
      if (hex) hex.value = value.toUpperCase();
      commitBrandAccent(value);
    }
  });
  $('captionAccentHex').addEventListener('input', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    const value = event.currentTarget.value.trim();
    const err = $('captionAccentError');
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      commitBrandAccent(value);
    } else if (err) {
      err.hidden = false;
    }
  });
  $('captionAccentHex').addEventListener('blur', () => {
    const ed = app.editor;
    if (!ed) return;
    const input = $('captionAccentHex');
    const err = $('captionAccentError');
    if (!/^#[0-9a-fA-F]{6}$/.test(input.value.trim())) {
      const brand = normalizeBrand(ed.pending.brand);
      input.value = brand.accent;
      const color = $('captionAccent');
      if (color) color.value = brand.accent.toLowerCase();
      if (err) err.hidden = true;
    }
  });
  $('captionFontSize').addEventListener('input', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    const value = clamp(Math.round(Number(event.currentTarget.value)), 24, 120);
    ed.pending.brand.font_size = value;
    const out = $('captionFontSizeOut');
    if (out) out.textContent = String(value);
    ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
    updateCaptionPresetPressed();
    updateEditorChrome();
  });
  $('captionPosition').addEventListener('change', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    ed.pending.brand.position = event.currentTarget.value;
    ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
    updateEditorChrome();
  });
  $('captionWords').addEventListener('input', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    ed.wordsText = event.currentTarget.value;
    const clip = ed.clips[ed.clipIndex - 1];
    const original = clipWords(clip).map(w => w.text);
    const lines = ed.wordsText === '' ? [] : ed.wordsText.replace(/\r/g, '').split('\n');
    const same = lines.length === original.length && lines.every((text, i) => text === original[i]);
    ed.pending.wordsOverride = same ? null : lines;
    ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
    updateCaptionWordsStatus();
    updateEditorChrome();
  });
  $('resetWordsBtn').addEventListener('click', () => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    const original = originalWordsText(ed);
    ed.wordsText = original;
    ed.pending.wordsOverride = null;
    ed.saveError = null; ed.exportMessage = ''; ed.notice = 'Caption words reset to the original transcript.';
    const textarea = $('captionWords');
    if (textarea) textarea.value = original;
    updateCaptionWordsStatus();
    updateEditorChrome();
  });
  $('brandWatermark').addEventListener('input', event => {
    const ed = app.editor;
    if (!ed || ed.saving) return;
    const input = event.currentTarget;
    if (input.value.length > 60) input.value = input.value.slice(0, 60);
    ed.pending.brand.watermark = input.value;
    ed.saveError = null; ed.exportMessage = ''; ed.notice = '';
    updateEditorChrome();
  });
  if ($('brandWatermarkLogo')) {
    $('brandWatermarkLogo').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.brand.watermark_logo = !!event.currentTarget.checked;
      ed.saveError = null; ed.exportMessage = '';
      ed.notice = ed.pending.brand.watermark_logo ? 'Official Clipper brandmark overlay enabled.' : 'Official Clipper brandmark overlay disabled.';
      updateEditorChrome();
    });
  }
  document.querySelectorAll('[data-watermark-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      const val = btn.dataset.watermarkPreset || '';
      ed.pending.brand.watermark = val;
      const input = $('brandWatermark');
      if (input) input.value = val;
      ed.saveError = null; ed.exportMessage = '';
      ed.notice = val ? `Watermark text set to "${val}".` : 'Watermark text cleared.';
      updateEditorChrome();
    });
  });
}

/* ==========================================================================
   Dialogs: real import upload, export/revisions, manual plans, batch files
   ========================================================================== */
function openDialog(dialog) {
  if (!dialog || dialog.open) return;
  closeAnyOpenDialogs();
  if (typeof dialog.showModal === 'function') {
    try { dialog.showModal(); return; } catch {}
  }
  dialog.setAttribute('open', '');
}
function closeDialog(dialog) {
  if (!dialog) return;
  if (dialog.open && typeof dialog.close === 'function') {
    try { dialog.close(); return; } catch {}
  }
  dialog.removeAttribute('open');
}

function getImportSourceMode() {
  const checked = document.querySelector('input[name="importSourceMode"]:checked');
  return checked && checked.value === 'url' ? 'url' : 'file';
}

function syncImportSourceMode() {
  const mode = getImportSourceMode();
  const fileGroup = $('importFileGroup');
  const urlGroup = $('importUrlGroup');
  const submit = $('importSubmit');
  if (fileGroup) fileGroup.hidden = mode !== 'file';
  if (urlGroup) urlGroup.hidden = mode !== 'url';
  if (submit) submit.textContent = mode === 'url' ? 'Import URL & process' : 'Upload & process';
}

function openImportModal(prefill = {}) {
  if (!app.signedIn) return;
  closeTransientPanels();
  closeDrawer(false);
  const form = $('importForm');
  if (form) form.reset();
  const mode = prefill && prefill.mode === 'url' ? 'url' : 'file';
  const radio = document.querySelector(`input[name="importSourceMode"][value="${mode}"]`);
  if (radio && !radio.disabled) radio.checked = true;
  if (prefill && typeof prefill.url === 'string' && $('importUrl')) {
    $('importUrl').value = prefill.url;
  }
  if (prefill && prefill.target_length && $('importLength')) {
    $('importLength').value = prefill.target_length;
  }
  syncImportSourceMode();
  applyCapabilitiesToUi();
  setMessage($('importMessage'), '', '');
  const submit = $('importSubmit');
  if (submit) submit.disabled = false;
  openDialog($('importModal'));
  window.setTimeout(() => {
    const focusEl = getImportSourceMode() === 'url' ? $('importUrl') : $('importVideo');
    if (focusEl) focusEl.focus();
  }, reduceMotion ? 0 : 30);
}

async function submitImport() {
  if (!app.signedIn) return;
  const form = $('importForm');
  const submit = $('importSubmit');
  const msg = $('importMessage');
  const mode = getImportSourceMode();
  const query = $('importQuery').value.trim();
  const targetLength = $('importLength') ? $('importLength').value || 'auto' : 'auto';
  const language = $('importLanguage') ? $('importLanguage').value.trim() : '';
  const transcriptText = $('importTranscript').value.trim();

  if (query.length > 1000) {
    setMessage(msg, 'Focus topic must be 1000 characters or fewer.', 'error');
    return;
  }

  let reqPromise;
  if (mode === 'url') {
    const urlInput = $('importUrl');
    const urlVal = urlInput ? urlInput.value.trim() : '';
    if (!urlVal || !/^https?:\/\//i.test(urlVal)) {
      setMessage(msg, 'Enter a valid public http:// or https:// video URL.', 'error');
      if (urlInput) urlInput.focus();
      return;
    }
    submit.disabled = true;
    submit.textContent = 'Importing URL…';
    setMessage(msg, 'Validating URL and reading video info via local yt-dlp…', '');
    if (transcriptText) {
      const fd = new FormData();
      fd.append('url', urlVal);
      fd.append('query', query);
      fd.append('target_length', targetLength);
      if (language) fd.append('language', language);
      fd.append('transcript', transcriptText);
      reqPromise = request('/projects', { method: 'POST', body: fd });
    } else {
      reqPromise = jsonRequest('/projects/import-url', 'POST', {
        url: urlVal,
        query,
        language: language || null,
        target_length: targetLength
      });
    }
  } else {
    const fileInput = $('importVideo');
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      setMessage(msg, 'Choose a local video file to upload.', 'error');
      fileInput.focus();
      return;
    }
    if (file.size === 0) {
      setMessage(msg, 'The selected video file is empty.', 'error');
      fileInput.focus();
      return;
    }
    if (file.size > 500 * 1024 * 1024) {
      setMessage(msg, 'The selected video exceeds the 4 GiB upload limit.', 'error');
      return;
    }
    const fd = new FormData();
    fd.append('video', file, file.name);
    fd.append('query', query);
    fd.append('target_length', targetLength);
    if (language) fd.append('language', language);
    if (transcriptText) fd.append('transcript', transcriptText);
    submit.disabled = true;
    submit.textContent = 'Uploading…';
    setMessage(msg, 'Uploading local video to the backend… Faster-Whisper will transcribe automatically.', '');
    reqPromise = request('/projects', { method: 'POST', body: fd });
  }

  try {
    const result = await reqPromise;
    if (!app.signedIn) return;
    if (!result || !isValidProjectId(result.id)) throw new Error('Server returned an invalid project id.');
    closeDialog($('importModal'));
    if (form) form.reset();
    const billed = Number.isFinite(result.billed_minutes) ? ` · billed ${result.billed_minutes} min` : '';
    announce(`Project ${result.id.slice(0, 8)} accepted${billed}. Processing status will update from the local API.`, 'ok');
    await refreshData({ silent: true });
    if (app.view !== 'projects') await navigate('projects');
    else renderProjects();
  } catch (e) {
    setMessage(msg, e && e.message ? e.message : 'Import failed.', 'error');
  } finally {
    submit.disabled = false;
    syncImportSourceMode();
  }
}

const RATIO_NAMES = { '9:16': 'Vertical', '1:1': 'Square', '16:9': 'Landscape', '4:5': 'Portrait feed' };
function updateExportPlatformButtons() {
  const root = $('exportPlatformNote');
  const select = $('publishPlatform');
  if (!root || !select) return;
  root.querySelectorAll('.platform-btn').forEach(btn => {
    const active = btn.dataset.platform === select.value;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}
function renderExportPlans() {
  const root = $('exportPlans');
  if (!root) return;
  const ed = app.editor;
  clear(root);
  if (!ed) return;
  const plans = (app.plans || []).filter(plan => plan && plan.project === ed.projectId && Number(plan.clip) === ed.clipIndex);
  if (!plans.length) {
    root.appendChild(h('p', { class: 'muted small', text: 'No manual publishing plans saved for this clip yet. Plans are local metadata; nothing is posted externally.' }));
    return;
  }
  for (const plan of plans) {
    const card = h('div', { class: 'card' },
      h('div', { class: 'card-row' },
        h('span', { class: 'card-title', text: `${PLATFORM_LABELS[plan.platform] || plan.platform} · ${plan.status}` }),
        statusPill(plan.status)
      ),
      h('div', { class: 'card-meta' },
        h('span', { text: `Scheduled ${formatLocalDateTime(plan.scheduled_at)}` }),
        h('span', { class: 'mono', text: `Plan ${String(plan.id || '').slice(0, 8)}` })
      ),
      plan.caption ? h('p', { class: 'small muted', text: plan.caption }) : null
    );
    if ((plan.status === 'planned' || plan.status === 'needs_audience') || plan.status === 'ready_manual') {
      const cancelBtn = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: 'Cancel plan' });
      cancelBtn.addEventListener('click', async () => {
        if (!app.editor) return;
        cancelBtn.disabled = true;
        try {
          await request(`/publishing/${encodeURIComponent(plan.id)}`, { method: 'DELETE' });
          setMessage($('publishMessage'), 'Manual publishing plan cancelled.', 'ok');
          await refreshData({ silent: true });
          if (app.editor) renderExportPlans();
        } catch (e) {
          cancelBtn.disabled = false;
          setMessage($('publishMessage'), e.message || 'Could not cancel plan.', 'error');
        }
      });
      card.appendChild(h('div', { class: 'card-actions' }, cancelBtn));
    }
    root.appendChild(card);
  }
}
function renderExportRevisions() {
  const root = $('exportRevisionList');
  if (!root) return;
  const ed = app.editor;
  clear(root);
  if (!ed) return;
  const revisions = (ed.revisions || []).filter(rev => rev && isValidRevisionId(rev.revision));
  if (!revisions.length) {
    root.appendChild(h('p', { class: 'muted small', text: 'No rendered revisions yet. Save or render pending changes to create one.' }));
    return;
  }
  const active = activeEntry(ed);
  for (const rev of revisions) {
    const spec = rev.spec && typeof rev.spec === 'object' ? rev.spec : {};
    const idx = Number.isInteger(spec.index) ? spec.index : null;
    const parts = Array.isArray(spec.parts) ? spec.parts : (Number.isFinite(Number(spec.start)) && Number.isFinite(Number(spec.end)) ? [{ start: spec.start, end: spec.end }] : []);
    const duration = parts.reduce((sum, part) => sum + Math.max(0, Number(part.end) - Number(part.start)), 0);
    const current = !!(active && active.revision === rev.revision);
    const url = safeMediaUrl(rev.download, ed.projectId);
    const encTxt = spec.encoder ? ` · ${spec.encoder}` : '';
    const resTxt = spec.resolution ? ` · ${spec.resolution}` : '';
    const meta = h('div', { class: 'rev-meta' },
      h('span', { text: `Revision ${rev.revision.slice(0, 8)} · Clip ${idx === null ? 'unknown' : idx} · ${RATIOS[spec.ratio] ? spec.ratio : 'unknown ratio'}${resTxt}${encTxt} · ${formatDuration(duration)}` }),
      h('span', { class: 'small muted mono', text: rev.revision })
    );
    const actions = h('div', { class: 'card-actions' });
    if (current) actions.appendChild(h('span', { class: 'rev-current-tag', text: 'CURRENT' }));
    if (url) {
      const a = h('a', {
        class: 'btn btn-secondary btn-sm', href: url,
        download: `clipper-${ed.projectId.slice(0, 8)}-clip-${idx === null ? 'x' : idx}-rev-${rev.revision.slice(0, 8)}.mp4`,
        text: 'Download MP4', title: `Download immutable revision ${rev.revision}`
      });
      actions.appendChild(a);
    } else {
      actions.appendChild(h('span', { class: 'small muted', text: 'Download unavailable' }));
    }
    if (idx === ed.clipIndex && !current) {
      const historyIndex = ed.history.findIndex(item => item.revision === rev.revision);
      if (historyIndex >= 0) {
        const previewBtn = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: 'Preview' });
        previewBtn.addEventListener('click', () => {
          const e = app.editor;
          if (!e || e.saving) return;
          if (isPendingDirty(e)) {
            e.notice = 'Save or undo pending changes before previewing another revision.';
            announce(e.notice, 'error');
            updateEditorChrome();
            return;
          }
          e.historyIndex = historyIndex;
          e.pending = descriptorToPending(activeEntry(e));
          syncWordsTextFromPending(e);
          e.saveError = null; e.exportMessage = ''; e.exportMessageTone = '';
          e.notice = `Previewing immutable ${entryLabel(activeEntry(e))}.`;
          renderEditorAll();
          loadPreviewMedia();
          renderExportModal();
        });
        actions.appendChild(previewBtn);
      }
    }
    root.appendChild(h('div', { class: `revision-item${current ? ' rev-current' : ''}` }, meta, actions));
  }
}
function renderExportModal() {
  const ed = app.editor;
  if (!ed) return;
  const entry = activeEntry(ed);
  const clip = ed.clips[ed.clipIndex - 1];
  const dirty = isPendingDirty(ed);
  const validation = validatePending(ed);
  const info = $('exportCurrentInfo');
  if (info) {
    if (entry && entry.revision) {
      const brand = normalizeBrand(entry.brand);
      const encMeta = entry.actualEncoder ? ` · ${entry.actualEncoder}` : '';
      const resMeta = entry.resolution ? ` · ${entry.resolution}` : '';
      info.textContent = `Active revision ${entry.revision.slice(0, 8)} · clip ${ed.clipIndex} · ${formatDuration(computedEntryDuration(entry))} · ${entry.ratio}${resMeta}${encMeta} · ${brand.style}/${brand.weight}/${brand.position}.`;
    } else {
      info.textContent = `Original clip ${ed.clipIndex} of ${ed.clips.length} · source ${formatSeconds(clip.start)}–${formatSeconds(clip.end)} · no rendered revision is active.`;
    }
  }
  const renderBtn = $('exportRenderBtn');
  if (renderBtn) {
    renderBtn.disabled = ed.saving || !validation.ok;
    renderBtn.textContent = ed.saving ? 'Rendering…' : dirty ? 'Render pending changes' : 'Render current settings as new revision';
    renderBtn.title = ed.saving ? 'Rendering immutable revision…' : !validation.ok ? validation.error : dirty ? 'POST the pending edits to the render endpoint' : 'POST current settings to create another immutable revision';
  }
  const link = $('exportDownloadLink');
  if (link) {
    const url = entry ? safeMediaUrl(entry.download, ed.projectId) : null;
    if (url) {
      link.href = url;
      link.hidden = false;
      link.download = `clipper-${ed.projectId.slice(0, 8)}-clip-${ed.clipIndex}${entry.revision ? '-rev-' + entry.revision.slice(0, 8) : '-original'}.mp4`;
      link.textContent = entry.revision ? 'Download rendered MP4' : 'Download original clip';
      link.title = url;
    } else {
      link.hidden = true;
      link.removeAttribute('href');
      link.removeAttribute('download');
      link.textContent = 'Download unavailable';
    }
  }
  const originalNote = $('exportOriginalNote');
  if (originalNote) {
    originalNote.textContent = entry && entry.revision
      ? 'Immutable rendered MP4 from the authenticated revision route.'
      : 'Original source clip; render to create an immutable revision.';
  }
  const renderMessage = $('exportRenderMessage');
  if (renderMessage) {
    if (ed.exportMessage) setMessage(renderMessage, ed.exportMessage, ed.exportMessageTone || '');
    else if (ed.saveError) setMessage(renderMessage, `Render failed: ${ed.saveError}`, 'error');
    else if (!validation.ok) setMessage(renderMessage, `Cannot render: ${validation.error}`, 'error');
    else if (ed.saving) setMessage(renderMessage, 'Rendering immutable revision on the server…', '');
    else if (dirty) setMessage(renderMessage, 'Pending changes are not rendered yet. Use “Render pending changes” to create a revision.', '');
    else if (entry && entry.revision) setMessage(renderMessage, `Active revision ${entry.revision.slice(0, 8)} is rendered and downloadable.`, '');
    else setMessage(renderMessage, 'Showing the original clip; render to create an immutable MP4 revision.', '');
  }
  const resolutions = $('exportResolutions');
  const activeRes = normalizeResolution(ed.pending.resolution);
  if (resolutions) {
    clear(resolutions);
    for (const key of Object.keys(RATIOS)) {
      const dims = resolveDims(key, activeRes);
      const btn = h('button', {
        type: 'button', class: 'resolution-btn', 'data-ratio': key,
        'aria-pressed': ed.pending.ratio === key ? 'true' : 'false',
        'aria-label': `Use ${key} ${RATIO_NAMES[key]} output ${dims.label}`
      },
        h('span', { text: `${key} · ${RATIO_NAMES[key]}` }),
        h('small', { text: `${dims.label} px` })
      );
      btn.addEventListener('click', () => {
        const e = app.editor;
        if (!e || e.saving) return;
        e.pending.ratio = key;
        e.saveError = null; e.exportMessage = ''; e.exportMessageTone = ''; e.notice = '';
        loadClipTracking(e, key);
        updateEditorChrome();
        renderExportModal();
      });
      resolutions.appendChild(btn);
    }
  }
  const resSel = $('exportResolution');
  if (resSel) resSel.value = activeRes;
  const fpsSel = $('exportFps');
  if (fpsSel) fpsSel.value = ed.pending.fps ? String(ed.pending.fps) : '';
  const encSel = $('exportEncoder');
  if (encSel) encSel.value = normalizeEncoder(ed.pending.encoder);
  applyCapabilitiesToUi();
  const platformRoot = $('exportPlatformNote');
  const platformSelect = $('publishPlatform');
  if (platformRoot && platformSelect) {
    clear(platformRoot);
    for (const platform of PLATFORMS) {
      const btn = h('button', {
        type: 'button', class: 'platform-btn', 'data-platform': platform,
        'aria-pressed': platformSelect.value === platform ? 'true' : 'false',
        'aria-label': `Select ${PLATFORM_LABELS[platform]} for the manual publishing plan (not a render preset)`
      }, PLATFORM_LABELS[platform]);
      btn.addEventListener('click', () => {
        platformSelect.value = platform;
        updateExportPlatformButtons();
      });
      platformRoot.appendChild(btn);
    }
  }
  renderExportPlans();
  renderExportRevisions();
}
function openExportModal() {
  const ed = app.editor;
  if (!ed) return;
  closeTransientPanels();
  ed.exportMessage = ''; ed.exportMessageTone = '';
  const dateInput = $('publishDate');
  if (dateInput) {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    dateInput.min = local;
  }
  renderExportModal();
  openDialog($('exportModal'));
}
async function submitPublishPlan(event) {
  event.preventDefault();
  const ed = app.editor;
  if (!ed) return;
  const msg = $('publishMessage');
  const btn = $('savePlanBtn');
  const platform = $('publishPlatform').value;
  if (!PLATFORMS.includes(platform)) {
    setMessage(msg, 'Select a supported manual publishing platform.', 'error');
    return;
  }
  const audience = $('publishAudience').value;
  if (platform === 'youtube' && !['yes', 'no'].includes(audience)) {
    setMessage(msg, 'Choose whether this YouTube video is made for kids or not made for kids.', 'error');
    $('publishAudience').focus();
    return;
  }
  const localValue = $('publishDate').value;
  if (!localValue) {
    setMessage(msg, 'Choose a scheduled date and time.', 'error');
    $('publishDate').focus();
    return;
  }
  const when = new Date(localValue);
  if (Number.isNaN(when.getTime())) {
    setMessage(msg, 'Enter a valid scheduled date and time.', 'error');
    return;
  }
  if (when.getTime() <= Date.now()) {
    setMessage(msg, 'Scheduled time must be in the future (the backend stores a timezone-aware timestamp).', 'error');
    return;
  }
  const caption = $('publishCaption').value;
  if (caption.length > 2200) {
    setMessage(msg, 'Caption exceeds 2200 characters.', 'error');
    return;
  }
  btn.disabled = true;
  setMessage(msg, 'Saving manual publishing plan…', '');
  try {
    await jsonRequest(`/projects/${ed.projectId}/clips/${ed.clipIndex}/publishing`, 'POST', {
      platform, caption, scheduled_at: when.toISOString(),
      ...(platform === 'youtube' ? { made_for_kids: audience === 'yes' } : {})
    });
    if (app.editor !== ed) return;
    $('publishAudience').value = '';
    setMessage(msg, `Manual publishing plan saved for ${PLATFORM_LABELS[platform]}. Nothing was posted to any external service.`, 'ok');
    await refreshData({ silent: true });
    if (app.editor === ed) renderExportPlans();
  } catch (e) {
    setMessage(msg, e && e.message ? e.message : 'Could not save publishing plan.', 'error');
  } finally {
    btn.disabled = false;
  }
}
async function loadPublishCopy() {
  const ed = app.editor;
  if (!ed) return;
  const btn = $('loadCopyBtn');
  const msg = $('publishMessage');
  btn.disabled = true;
  setMessage(msg, 'Loading caption suggestion from the clip transcript…', '');
  try {
    const copy = await request(`/projects/${ed.projectId}/clips/${ed.clipIndex}/social-copy`);
    if (app.editor !== ed) return;
    const caption = String(copy && copy.caption ? copy.caption : '').trim();
    const tags = Array.isArray(copy && copy.hashtags) ? copy.hashtags.map(tag => String(tag)).filter(Boolean) : [];
    const next = [caption, ...tags].filter(Boolean).join(' ').trim().slice(0, 2200);
    if (!next) {
      setMessage(msg, 'This clip has no transcript words for a caption suggestion.', 'error');
      return;
    }
    $('publishCaption').value = next;
    setMessage(msg, 'Loaded a caption suggestion from the real clip transcript (editable).', 'ok');
  } catch (e) {
    setMessage(msg, e && e.message ? e.message : 'Could not load caption suggestion.', 'error');
  } finally {
    btn.disabled = false;
  }
}

function openBatchModal(indices) {
  const ed = app.editor;
  if (!ed) return;
  const unique = Array.from(new Set((indices || []).map(Number).filter(i => Number.isInteger(i) && i >= 1 && i <= ed.clips.length))).sort((a, b) => a - b);
  if (!unique.length) {
    announce('Select at least one clip to batch export.', 'error');
    return;
  }
  closeTransientPanels();
  const dialog = $('batchModal');
  dialog.dataset.projectId = ed.projectId;
  const root = $('batchList');
  clear(root);
  for (const index of unique) {
    const clip = ed.clips[index - 1];
    if (!clip) continue;
    const revisions = (ed.revisions || [])
      .filter(rev => rev && isValidRevisionId(rev.revision) && rev.spec && rev.spec.index === index)
      .map(rev => ({ rev, url: safeMediaUrl(rev.download, ed.projectId) }))
      .filter(item => item.url);
    const latest = revisions.length ? revisions[0] : null;
    const original = originalClipDownload(ed.projectId, index);
    const url = latest ? latest.url : original;
    if (!url) continue;
    const label = latest ? `Clip ${index} · latest rendered revision ${latest.rev.revision.slice(0, 8)}` : `Clip ${index} · original clip`;
    const checkbox = h('input', {
      type: 'checkbox', checked: true,
      'data-batch-url': url, 'data-batch-index': String(index),
      'aria-label': `Include clip ${index} in batch export`
    });
    const meta = h('span', { class: 'rev-meta' },
      h('span', { text: label }),
      h('span', { text: `${formatDuration(clipDuration(clip))} · source ${formatSeconds(clip.start)}–${formatSeconds(clip.end)} · authenticated download route` })
    );
    root.appendChild(h('div', { class: 'batch-item' }, h('label', {}, checkbox, meta)));
  }
  if (!root.children.length) root.appendChild(h('p', { class: 'muted small', text: 'No validated downloadable clips are available for this selection.' }));
  setMessage($('batchMessage'), '', '');
  openDialog(dialog);
}
function downloadBatchSelected() {
  const dialog = $('batchModal');
  const msg = $('batchMessage');
  const projectId = dialog.dataset.projectId;
  if (!isValidProjectId(projectId)) {
    setMessage(msg, 'Open a project editor before requesting batch downloads.', 'error');
    return;
  }
  const checks = Array.from(document.querySelectorAll('#batchList input[type="checkbox"]:checked'));
  if (!checks.length) {
    setMessage(msg, 'Select at least one clip file to download.', 'error');
    return;
  }
  let started = 0;
  const problems = [];
  for (const cb of checks) {
    const url = safeMediaUrl(cb.dataset.batchUrl, projectId);
    const index = Number(cb.dataset.batchIndex);
    if (!url || !Number.isInteger(index) || index < 1) {
      problems.push(`Clip ${cb.dataset.batchIndex || '?'} had an invalid download route.`);
      continue;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = `clipper-${projectId.slice(0, 8)}-clip-${index}.mp4`;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    started++;
  }
  if (!started) {
    setMessage(msg, problems.length ? `No downloads started: ${problems[0]}` : 'No downloads started.', 'error');
    return;
  }
  const extra = problems.length ? ` ${problems.length} item(s) skipped: ${problems[0]}` : '';
  setMessage(msg, `Triggered ${started} authenticated download${started === 1 ? '' : 's'}.${extra}`, problems.length ? 'error' : 'ok');
}

async function downloadBatchZip() {
  const dialog = $('batchModal');
  const msg = $('batchMessage');
  const zipBtn = $('batchZipBtn');
  const projectId = dialog.dataset.projectId;
  if (!isValidProjectId(projectId)) {
    setMessage(msg, 'Open a project editor before exporting a ZIP archive.', 'error');
    return;
  }
  const checks = Array.from(document.querySelectorAll('#batchList input[type="checkbox"]:checked'));
  const clips = checks.map(cb => Number(cb.dataset.batchIndex)).filter(i => Number.isInteger(i) && i >= 1);
  if (!clips.length) {
    setMessage(msg, 'Select at least one clip to include in the ZIP archive.', 'error');
    return;
  }
  const preferLatest = !$('batchPreferLatest') || !!$('batchPreferLatest').checked;
  if (zipBtn) { zipBtn.disabled = true; zipBtn.textContent = 'Building ZIP…'; }
  setMessage(msg, `Building server-side ZIP archive for ${clips.length} clip(s)…`, '');
  try {
    const resp = await fetch(`/projects/${projectId}/export-zip`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clips, prefer_latest_revision: preferLatest })
    });
    if (!resp.ok) {
      let detail = '';
      try { detail = escapeErrorDetail(await resp.json()); } catch {}
      if (resp.status === 401) handleUnauthorized();
      throw new Error(detail || `ZIP export failed (${resp.status})`);
    }
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `clipper-${projectId.slice(0, 8)}.zip`;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 10000);
    setMessage(msg, `Downloaded clipper-${projectId.slice(0, 8)}.zip (${formatBytes(blob.size)}, ${clips.length} clip${clips.length === 1 ? '' : 's'} + manifest.json).`, 'ok');
  } catch (e) {
    setMessage(msg, e && e.message ? e.message : 'ZIP export failed.', 'error');
  } finally {
    if (zipBtn) { zipBtn.disabled = false; zipBtn.textContent = 'Download ZIP archive'; }
  }
}

function initDialogEvents() {
  document.querySelectorAll('[data-close-dialog]').forEach(btn => {
    btn.addEventListener('click', () => closeDialog(btn.closest('dialog')));
  });
  document.querySelectorAll('dialog.app-dialog').forEach(dialog => {
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside) closeDialog(dialog);
    });
    dialog.addEventListener('close', () => {
      const ed = app.editor;
      if (ed) { ed.exportMessage = ''; ed.exportMessageTone = ''; }
      setMessage($('batchMessage'), '', '');
    });
  });
  document.querySelectorAll('input[name="importSourceMode"]').forEach(radio => {
    radio.addEventListener('change', syncImportSourceMode);
  });
  $('importForm').addEventListener('submit', event => { event.preventDefault(); submitImport(); });
  $('exportRenderBtn').addEventListener('click', async () => {
    if (suppressClickActive()) return;
    const ok = await savePending();
    const ed = app.editor;
    if (ed && ok) { ed.exportMessage = ed.lastRenderMessage; ed.exportMessageTone = 'ok'; }
    if (app.editor) renderExportModal();
  });
  if ($('exportResolution')) {
    $('exportResolution').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.resolution = normalizeResolution(event.currentTarget.value);
      ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = ''; ed.notice = '';
      updateEditorChrome();
      renderExportModal();
    });
  }
  if ($('exportFps')) {
    $('exportFps').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.fps = normalizeFps(event.currentTarget.value);
      ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = ''; ed.notice = '';
      updateEditorChrome();
    });
  }
  if ($('exportEncoder')) {
    $('exportEncoder').addEventListener('change', event => {
      const ed = app.editor;
      if (!ed || ed.saving) return;
      ed.pending.encoder = normalizeEncoder(event.currentTarget.value);
      ed.saveError = null; ed.exportMessage = ''; ed.exportMessageTone = ''; ed.notice = '';
      updateEditorChrome();
    });
  }
  $('publishForm').addEventListener('submit', submitPublishPlan);
  $('loadCopyBtn').addEventListener('click', () => { if (!suppressClickActive()) loadPublishCopy(); });
  $('publishPlatform').addEventListener('change', updateExportPlatformButtons);
  $('batchDownloadBtn').addEventListener('click', () => { if (!suppressClickActive()) downloadBatchSelected(); });
  if ($('batchZipBtn')) {
    $('batchZipBtn').addEventListener('click', () => { if (!suppressClickActive()) downloadBatchZip(); });
  }
  /* Only keep genuinely unsupported caption emoji checkbox disabled. */
  if ($('captionEmoji')) $('captionEmoji').disabled = true;
}

/* ==========================================================================
   Boot
   ========================================================================== */
async function init() {
  const menuBtn = $('menuBtn');
  if (menuBtn && !menuBtn.firstChild) menuBtn.appendChild(icon('menu'));
  initAuthEvents();
  initNavigation();
  initDashboardEvents();
  initEditorEvents();
  initDialogEvents();
  updateHealthUi();

  let routeTimer = null;
  const scheduleRoute = () => {
    if (routeTimer !== null) return;
    routeTimer = window.setTimeout(() => { routeTimer = null; route(); }, 0);
  };
  window.addEventListener('popstate', scheduleRoute);
  window.addEventListener('hashchange', scheduleRoute);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && app.signedIn) refreshData({ silent: true });
  });

  await checkHealth();
  const me = await loadMe();
  if (me) {
    await refreshData({ silent: true });
    applyCapabilitiesToUi();
    const handled = await consumeLandingQueryAndIntent();
    if (!handled) await route({ focus: false });
  }
}
init();

})();
