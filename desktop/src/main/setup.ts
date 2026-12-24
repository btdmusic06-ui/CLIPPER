/**
 * First-run setup of the local engine on a user's PC.
 *
 * The installer carries only the app, the engine's source and `uv`. Python, the
 * packages and FFmpeg are fetched here, once, into the user's local app data.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { logger } from './log';
import { appHome } from './paths';

const PYTHON_VERSION = '3.12';
const FFMPEG_URL = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip';

export interface EnginePaths {
  source: string;
  python: string;
  pathEntries: string[];
  ffmpegBin: string;
  models: string;
  home: string;
}

export function enginePaths(): EnginePaths {
  const home = join(appHome(), 'engine');
  const venvScripts = join(home, 'venv', 'Scripts');
  const ffmpegBin = join(home, 'ffmpeg', 'bin');
  return {
    home,
    source: join(process.resourcesPath, 'engine'),
    python: join(venvScripts, 'python.exe'),
    pathEntries: [venvScripts, ffmpegBin],
    ffmpegBin,
    models: join(home, 'models'),
  };
}

async function requirementsHashes(): Promise<{ canonical: string; accepted: string[] }> {
  const text = (await readFile(join(enginePaths().source, 'requirements.txt'), 'utf8'))
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const sha = (value: string) => createHash('sha256').update(value).digest('hex');
  // Earlier installs hashed the file's original line endings. Accept those
  // hashes so an upgrade does not download the engine packages again.
  return {
    canonical: sha(text),
    accepted: [...new Set([sha(text), sha(text.replace(/\n/g, '\r\n'))])],
  };
}

/** True when the engine is missing or the app now needs different packages. */
export async function needsSetup(): Promise<boolean> {
  const { home, python, ffmpegBin } = enginePaths();
  if (!existsSync(python) || !existsSync(join(ffmpegBin, 'ffmpeg.exe')) || !existsSync(join(ffmpegBin, 'ffprobe.exe'))) return true;
  try {
    const ready = JSON.parse(await readFile(join(home, 'ready.json'), 'utf8')) as { requirements?: string };
    if (!ready.requirements) return true;
    return !(await requirementsHashes()).accepted.includes(ready.requirements);
  } catch {
    return true;
  }
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv, report: (line: string) => void, cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '';
    const onData = (chunk: Buffer) => {
      const text = chunk.toString();
      logger.info('[setup]', text.trim());
      tail = (tail + text).slice(-1500);
      const line = text.trim().split(/\r?\n/).pop();
      if (line) report(line);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(tail.trim() || `exit code ${code}`))));
  });
}

async function download(url: string, target: string, report: (line: string) => void): Promise<string> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}): ${url}`);
  const total = Number(response.headers.get('content-length')) || 0;
  const hash = createHash('sha256');
  let received = 0;
  let shown = 0;
  const source = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
  source.on('data', (chunk: Buffer) => {
    hash.update(chunk);
    received += chunk.length;
    if (total && received - shown > total / 50) {
      shown = received;
      report(`${Math.round((received / total) * 100)}% of ${Math.round(total / 1e6)} MB`);
    }
  });
  await pipeline(source, createWriteStream(target));
  return hash.digest('hex');
}

async function installFfmpeg(report: (line: string) => void): Promise<void> {
  const { home, ffmpegBin } = enginePaths();
  if (existsSync(join(ffmpegBin, 'ffmpeg.exe')) && existsSync(join(ffmpegBin, 'ffprobe.exe'))) return;
  const archive = join(home, 'ffmpeg.zip');
  const unpacked = join(home, 'ffmpeg-unpacked');
  const actual = await download(FFMPEG_URL, archive, report);
  const published = await (await fetch(`${FFMPEG_URL}.sha256`)).text();
  if (!published.toLowerCase().includes(actual)) throw new Error('The FFmpeg download did not match its checksum.');

  await rm(unpacked, { recursive: true, force: true });
  await mkdir(unpacked, { recursive: true });
  // Windows' own tar reads zip files; another tar earlier on PATH may not.
  const tar = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  await run(tar, ['-xf', archive, '-C', unpacked], process.env, report);
  const [folder] = await readdir(unpacked);
  if (!folder) throw new Error('The FFmpeg archive was empty.');
  await rm(join(home, 'ffmpeg'), { recursive: true, force: true });
  await mkdir(join(home, 'ffmpeg'), { recursive: true });
  await run(tar, ['-xf', archive, '-C', join(home, 'ffmpeg'), '--strip-components=1'], process.env, report);
  await rm(unpacked, { recursive: true, force: true });
  await rm(archive, { force: true });
}

function hasNvidiaGpu(): boolean {
  return existsSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe'));
}

export async function setupEngine(report: (step: string, detail?: string) => void): Promise<void> {
  const { home, source, python } = enginePaths();
  await mkdir(home, { recursive: true });
  await rm(join(home, 'ready.json'), { force: true });

  const uv = join(process.resourcesPath, 'bin', 'uv.exe');
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    UV_PYTHON_INSTALL_DIR: join(home, 'python'),
    UV_CACHE_DIR: join(home, 'cache'),
    UV_NO_CONFIG: '1',
  };

  report('Step 1 of 3: installing Python');
  await run(uv, ['venv', '--allow-existing', '--managed-python', '--python', PYTHON_VERSION, join(home, 'venv')], env, (line) =>
    report('Step 1 of 3: installing Python', line),
  );

  report('Step 2 of 3: installing the clipping engine', 'This is the largest download.');
  let requirements = join(source, 'requirements.txt');
  if (!hasNvidiaGpu()) {
    // The CUDA libraries are about 600 MB and only useful with an NVIDIA card.
    const lines = (await readFile(requirements, 'utf8')).split(/\r?\n/).filter((line) => !line.startsWith('nvidia-'));
    requirements = join(home, 'requirements-cpu.txt');
    await writeFile(requirements, lines.join('\n'));
  }
  await run(uv, ['pip', 'install', '--python', python, '-r', requirements], env, (line) =>
    report('Step 2 of 3: installing the clipping engine', line),
  );

  report('Step 3 of 3: installing FFmpeg');
  await installFfmpeg((line) => report('Step 3 of 3: installing FFmpeg', line));

  report('Checking the local engine');
  await run(python, ['-c', 'import fastapi, uvicorn, cryptography, clipper.desktop_serve, clipper.social_api'], env, (line) => report('Checking the local engine', line), source);
  if (!existsSync(join(enginePaths().ffmpegBin, 'ffmpeg.exe')) || !existsSync(join(enginePaths().ffmpegBin, 'ffprobe.exe'))) {
    throw new Error('FFmpeg installation is incomplete. Please retry setup.');
  }
  await rm(join(home, 'cache'), { recursive: true, force: true });
  await writeFile(join(home, 'ready.json'), JSON.stringify({ requirements: (await requirementsHashes()).canonical }));
}
