#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REMOTION_COMPOSITIONS = [
  {
    id: 'KineticTitle',
    engine: 'remotion',
    label: 'Kinetic Title Card',
    description: 'Animated title / hook opener with CLIPEX brand gradient and spring typography.',
    default_props: {
      title: 'CLIPEX STUDIO',
      subtitle: 'Autonomous Motion Graphics',
      badge: 'CLIPEX',
      accent: '#38BDF8',
      secondaryAccent: '#A855F7',
    },
  },
  {
    id: 'FacelessScene',
    engine: 'remotion',
    label: 'Faceless Motion Scene',
    description: 'Animated motion-graphics scene with kinetic text, dynamic background, and progress bar.',
    default_props: {
      headline: 'Why Great Hooks Win Attention',
      body: 'Kinetic pacing, bold typography, and razor-sharp visual rhythm.',
      accent: '#FF6B2B',
      secondaryAccent: '#38BDF8',
      sceneIndex: 1,
      totalScenes: 1,
    },
  },
  {
    id: 'KineticCaptionCard',
    engine: 'remotion',
    label: 'Kinetic Caption Card',
    description: 'Word-timed animated caption card with active word highlight pop.',
    default_props: {
      title: 'KINETIC CAPTIONS',
      accent: '#38BDF8',
      highlightColor: '#FF6B2B',
    },
  },
];

const HYPERFRAMES_TEMPLATES = [
  {
    id: 'kinetic-opener',
    engine: 'hyperframes',
    label: 'Kinetic Opener',
    description: 'HTML/CSS/GSAP animated title opener with CLIPEX brand palette.',
    default_props: {
      badge: 'CLIPEX',
      title: 'CLIPEX STUDIO',
      subtitle: 'Autonomous Motion Graphics',
      accent: '#38BDF8',
      secondaryAccent: '#A855F7',
    },
  },
  {
    id: 'lower-third-card',
    engine: 'hyperframes',
    label: 'Lower Third Card',
    description: 'Animated speaker/brand lower-third overlay card with GSAP slide-in.',
    default_props: {
      badge: 'SPEAKER',
      title: 'Meshack Osei',
      subtitle: 'Founder, CLIPEX Studio',
      accent: '#FF6B2B',
    },
  },
  {
    id: 'stat-callout',
    engine: 'hyperframes',
    label: 'Stat Callout',
    description: 'High-impact metric callout card with spring pop animation.',
    default_props: {
      metric: '10x',
      title: 'Faster Motion Exports',
      subtitle: 'Powered by CLIPEX + HyperFrames',
      accent: '#A855F7',
    },
  },
];

function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function findChromeExecutable() {
  const candidates = [
    process.env.CLIPEX_CHROME_PATH,
    process.env.CHROME_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(os.homedir(), 'AppData', 'Local', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        return p;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function readPkgVersion(pkgName) {
  try {
    const pkg = require(`${pkgName}/package.json`);
    return pkg.version || null;
  } catch {
    return null;
  }
}

function getHyperframesBin() {
  const binPath = path.join(__dirname, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
  return fs.existsSync(binPath) ? binPath : null;
}

function probe() {
  const chromePath = findChromeExecutable();
  const remotionVer = readPkgVersion('remotion');
  const rendererVer = readPkgVersion('@remotion/renderer');
  const bundlerVer = readPkgVersion('@remotion/bundler');
  const hfVer = readPkgVersion('hyperframes');
  const hfBin = getHyperframesBin();

  const remotionInstalled = Boolean(remotionVer && rendererVer && bundlerVer);
  const remotionAvailable = Boolean(remotionInstalled && chromePath);
  const hfInstalled = Boolean(hfVer && hfBin);
  const hfAvailable = Boolean(hfInstalled && chromePath);

  return {
    node: {
      available: true,
      version: process.version,
    },
    chrome: {
      available: Boolean(chromePath),
      path: chromePath,
    },
    engines: {
      remotion: {
        available: remotionAvailable,
        installed: remotionInstalled,
        version: remotionVer,
        reason: !remotionInstalled
          ? 'Remotion packages not installed in render-workers/'
          : !chromePath
            ? 'Chrome/Chromium executable not found'
            : null,
        templates: REMOTION_COMPOSITIONS,
      },
      hyperframes: {
        available: hfAvailable,
        installed: hfInstalled,
        version: hfVer,
        reason: !hfInstalled
          ? 'HyperFrames package not installed in render-workers/'
          : !chromePath
            ? 'Chrome/Chromium executable not found'
            : null,
        templates: HYPERFRAMES_TEMPLATES,
      },
    },
  };
}

async function renderRemotion(job, chromePath) {
  if (!chromePath) {
    throw new Error('Chrome/Chromium executable not found for Remotion render.');
  }
  const { bundle } = await import('@remotion/bundler');
  const { selectComposition, renderMedia } = await import('@remotion/renderer');

  const compositionId = String(job.template || 'KineticTitle');
  const width = Math.max(320, Number(job.width) || 1080);
  const height = Math.max(320, Number(job.height) || 1920);
  const fps = Math.max(12, Math.min(60, Number(job.fps) || 30));
  const durationS = Math.max(0.5, Number(job.duration_s) || 3.0);
  const durationInFrames = Math.max(15, Math.round(durationS * fps));
  const outputPath = path.resolve(String(job.output));

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const inputProps = {
    ...(job.props || {}),
    width,
    height,
    fps,
    durationInFrames,
  };

  emit({ type: 'progress', percent: 8, stage: 'bundling', message: `Bundling Remotion composition ${compositionId}...` });
  const entryPoint = path.join(__dirname, 'remotion', 'index.ts');
  const serveUrl = await bundle({
    entryPoint,
    onProgress: (p) => {
      emit({
        type: 'progress',
        percent: Math.round(8 + (p / 100) * 22),
        stage: 'bundling',
        message: `Bundling Remotion (${Math.round(p)}%)...`,
      });
    },
  });

  emit({ type: 'progress', percent: 32, stage: 'selecting', message: `Selecting composition ${compositionId}...` });
  const composition = await selectComposition({
    serveUrl,
    id: compositionId,
    inputProps,
    browserExecutable: chromePath,
  });

  let lastPct = 35;
  emit({ type: 'progress', percent: 35, stage: 'rendering', message: `Rendering ${compositionId} (${width}x${height} @ ${fps}fps)...` });
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation: outputPath,
    inputProps,
    browserExecutable: chromePath,
    pixelFormat: 'yuv420p',
    crf: job.quality === 'draft' ? 24 : 18,
    onProgress: ({ progress }) => {
      const pct = Math.min(98, Math.round(35 + progress * 63));
      if (pct >= lastPct + 5 || pct === 98) {
        lastPct = pct;
        emit({
          type: 'progress',
          percent: pct,
          stage: 'rendering',
          message: `Remotion rendering (${Math.round(progress * 100)}%)...`,
        });
      }
    },
  });

  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error(`Remotion render finished without creating valid output at ${outputPath}`);
  }

  emit({
    type: 'done',
    engine: 'remotion',
    template: compositionId,
    output: outputPath,
    width,
    height,
    fps,
    duration_s: durationInFrames / fps,
  });
}

async function renderHyperframes(job, chromePath) {
  const hfBin = getHyperframesBin();
  if (!hfBin) {
    throw new Error('HyperFrames CLI binary not found in render-workers/node_modules.');
  }
  const templateId = String(job.template || 'kinetic-opener');
  const templateDir = path.join(__dirname, 'hyperframes', templateId);
  const srcHtmlPath = path.join(templateDir, 'index.html');
  if (!fs.existsSync(srcHtmlPath)) {
    throw new Error(`Unknown HyperFrames template: ${templateId}`);
  }

  const width = Math.max(320, Number(job.width) || 1080);
  const height = Math.max(320, Number(job.height) || 1920);
  const fps = Math.max(12, Math.min(60, Number(job.fps) || 30));
  const durationS = Math.max(0.5, Number(job.duration_s) || 3.0);
  const quality = ['draft', 'looks', 'delivery', 'standard', 'high'].includes(String(job.quality || ''))
    ? String(job.quality)
    : 'looks';
  const outputPath = path.resolve(String(job.output));
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipex-hf-'));
  try {
    emit({ type: 'progress', percent: 10, stage: 'preparing', message: `Preparing HyperFrames template ${templateId}...` });
    let html = fs.readFileSync(srcHtmlPath, 'utf8');
    // Update root and clip data-duration / dimensions / fps to match requested job
    html = html
      .replace(/data-duration="[^"]*"/g, `data-duration="${durationS}"`)
      .replace(/data-width="[^"]*"/, `data-width="${width}"`)
      .replace(/data-height="[^"]*"/, `data-height="${height}"`)
      .replace(/data-fps="[^"]*"/, `data-fps="${fps}"`);
    fs.writeFileSync(path.join(tmpDir, 'index.html'), html, 'utf8');

    const varsPath = path.join(tmpDir, 'vars.json');
    const varsObj = {};
    if (job.props && typeof job.props === 'object') {
      for (const [k, v] of Object.entries(job.props)) {
        if (v !== undefined && v !== null && typeof v !== 'object') {
          varsObj[k] = v;
        }
      }
    }
    fs.writeFileSync(varsPath, JSON.stringify(varsObj), 'utf8');

    const args = [
      hfBin,
      'render',
      tmpDir,
      '--output',
      outputPath,
      '--fps',
      String(fps),
      '--quality',
      quality,
      '--variables-file',
      varsPath,
      '--workers',
      '2',
    ];

    emit({ type: 'progress', percent: 25, stage: 'rendering', message: `Rendering HyperFrames ${templateId} (${width}x${height} @ ${fps}fps)...` });

    const env = {
      ...process.env,
      HYPERFRAMES_TELEMETRY: '0',
      DO_NOT_TRACK: '1',
    };
    if (chromePath && !env.PUPPETEER_EXECUTABLE_PATH) {
      env.PUPPETEER_EXECUTABLE_PATH = chromePath;
    }

    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, args, {
        cwd: __dirname,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdoutBuf = '';
      let stderrBuf = '';
      child.stdout.on('data', (chunk) => {
        const s = chunk.toString('utf8');
        stdoutBuf += s;
        const pctMatch = s.match(/(\d{1,3})%/);
        if (pctMatch) {
          const p = Math.min(98, Math.max(25, Math.round(25 + (Number(pctMatch[1]) / 100) * 72)));
          emit({ type: 'progress', percent: p, stage: 'rendering', message: `HyperFrames rendering (${pctMatch[1]}%)...` });
        }
      });
      child.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString('utf8');
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`HyperFrames render exited with code ${code}: ${(stderrBuf || stdoutBuf).slice(-800)}`));
        } else {
          resolve();
        }
      });
    });

    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      throw new Error(`HyperFrames render finished without creating valid output at ${outputPath}`);
    }

    emit({
      type: 'done',
      engine: 'hyperframes',
      template: templateId,
      output: outputPath,
      width,
      height,
      fps,
      duration_s: durationS,
    });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--probe')) {
    process.stdout.write(JSON.stringify(probe(), null, 2) + '\n');
    return;
  }

  let jobRaw = '';
  const jobIdx = args.indexOf('--job');
  if (jobIdx !== -1 && args[jobIdx + 1]) {
    jobRaw = fs.readFileSync(args[jobIdx + 1], 'utf8');
  } else {
    jobRaw = await readStdin();
  }

  if (!jobRaw) {
    throw new Error('No render job JSON provided via --job <file> or stdin.');
  }

  const job = JSON.parse(jobRaw);
  const engine = String(job.engine || '').toLowerCase();
  const chromePath = findChromeExecutable();

  if (engine === 'remotion') {
    await renderRemotion(job, chromePath);
  } else if (engine === 'hyperframes') {
    await renderHyperframes(job, chromePath);
  } else {
    throw new Error(`Unsupported render worker engine: ${engine}`);
  }
}

main().catch((err) => {
  emit({
    type: 'error',
    error: err && err.message ? err.message : String(err),
  });
  process.exit(1);
});
