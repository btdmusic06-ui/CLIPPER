import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { app } from 'electron';
import type { EngineStatus } from '@shared/ipc';
import { dataRoot, enginePort, repoRoot, setPackagedEnginePort } from './paths';
import { enginePaths, macEngineUnavailableReason } from './setup';
import { logger } from './log';

const baseUrl = () => `http://127.0.0.1:${enginePort()}`;

function killProcessTree(child: ChildProcess): void {
  if (process.platform === 'win32' && child.pid) {
    // A venv python.exe starts the real interpreter as a child process.
    try {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      killer.on('error', () => { try { child.kill(); } catch { /* already gone */ } });
      return;
    } catch {
      // Fall through to child.kill().
    }
  }
  if (process.platform === 'darwin' && child.pid) {
    // Our packaged Mac worker is spawned in its own process group. Stop only that group.
    try { if (app.isPackaged) { process.kill(-child.pid, 'SIGTERM'); return; } } catch { /* already gone */ }
  }
  try { child.kill(); } catch { /* already gone */ }
}

function pythonCandidates(): string[] {
  const fromEnv = process.env.CLIPPER_PYTHON?.trim();
  const list = [
    fromEnv,
    process.platform === 'win32' ? 'py' : 'python3',
    'python',
    'python3',
  ].filter((value): value is string => Boolean(value));
  return [...new Set(list)];
}

function resolvePython(): { command: string; argsPrefix: string[] } {
  if (app.isPackaged) return { command: enginePaths().python, argsPrefix: [] };
  const venvWin = join(repoRoot(), '.venv', 'Scripts', 'python.exe');
  const venvUnix = join(repoRoot(), '.venv', 'bin', 'python');
  if (existsSync(venvWin)) return { command: venvWin, argsPrefix: [] };
  if (existsSync(venvUnix)) return { command: venvUnix, argsPrefix: [] };
  const command = pythonCandidates()[0] ?? 'python';
  if (command === 'py') return { command: 'py', argsPrefix: ['-3'] };
  return { command, argsPrefix: [] };
}

async function probeHealth(): Promise<Record<string, unknown> | null> {
  if (!enginePort()) return null;
  try {
    const response = await fetch(`${baseUrl()}/health`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return null;
    const health = (await response.json()) as Record<string, unknown>;
    return health?.status === 'ok' ? health : null;
  } catch {
    return null;
  }
}

export class EngineSupervisor {
  private child: ChildProcess | null = null;
  private status: EngineStatus = {
    state: 'stopped',
    baseUrl: baseUrl(),
    pid: null,
    error: null,
    health: null,
  };
  private listeners = new Set<(status: EngineStatus) => void>();
  private startedByUs = false;
  private attempt = 0;
  private startTask: Promise<void> | null = null;

  getStatus(): EngineStatus {
    return this.status;
  }

  onStatus(listener: (status: EngineStatus) => void): void {
    this.listeners.add(listener);
  }

  private setStatus(next: Partial<EngineStatus>): void {
    this.status = { ...this.status, ...next };
    for (const listener of this.listeners) listener(this.status);
  }

  unavailable(message: string): EngineStatus {
    if (app.isPackaged) setPackagedEnginePort(0);
    this.setStatus({ state: 'error', baseUrl: baseUrl(), pid: null, health: null, error: message });
    return this.status;
  }

  start(): Promise<void> {
    if (this.startTask) return this.startTask;
    const task = this.startAttempt();
    this.startTask = task;
    void task.finally(() => { if (this.startTask === task) this.startTask = null; }).catch(() => undefined);
    return task;
  }

  private async startAttempt(): Promise<void> {
    const attempt = ++this.attempt;
    const blocked = app.isPackaged ? macEngineUnavailableReason() : null;
    if (blocked) { this.unavailable(blocked); return; }
    if (app.isPackaged) setPackagedEnginePort(0);
    this.setStatus({ state: 'starting', baseUrl: baseUrl(), pid: null, health: null, error: null });
    const existing = app.isPackaged ? null : await probeHealth();
    if (attempt !== this.attempt) return;
    if (existing) {
      this.startedByUs = false;
      this.setStatus({ state: 'ready', health: existing, pid: null, error: null });
      return;
    }

    const python = resolvePython();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      CLIPPER_DATA: process.env.CLIPPER_DATA || dataRoot(),
      CLIPPER_ORIGIN: 'app://clipper',
      CLIPPER_CORS_ORIGINS: 'app://clipper,http://127.0.0.1:5273,http://localhost:5273',
    };
    if (app.isPackaged) {
      // Use only what setup installed, not whatever Python or FFmpeg the PC has.
      const engine = enginePaths();
      delete env.PYTHONPATH;
      delete env.PYTHONHOME;
      const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'Path';
      env[pathKey] = [...engine.pathEntries, env[pathKey] ?? ''].join(delimiter);
      Object.assign(env, {
        CLIPPER_FREE_MODE: '1', // Native Studio never requires purchased processing credits.
        CLIPPER_DATA: dataRoot(),
        CLIPPER_HOME: engine.home,
        CLIPPER_BIN: engine.ffmpegBin,
        CLIPPER_MODELS: engine.models,
        HF_HOME: join(engine.models, 'huggingface'),
        CLIPPER_OLLAMA: process.platform === 'darwin' ? '0' : '1', // Mac CPU-first; Windows existing local routing
        ...(process.platform === 'darwin' ? { CLIPPER_NVENC: '0' } : {}),
        // Social accounts are connected through hosted CLIPEX, which holds the developer
        // credentials. This is only its public address: no secret ships with the app.
        CLIPPER_SOCIAL_HUB_URL: process.env.CLIPPER_SOCIAL_HUB_URL || 'https://clipper.chaseros.eu',
        CLIPPER_COOKIE_SECURE: '0', // the engine is plain http on this PC only
        PYTHONNOUSERSITE: '1',
        PYTHONUTF8: '1',
      });
    }

    try {
      const child = spawn(
        python.command,
        app.isPackaged
          ? [...python.argsPrefix, '-m', 'clipper.desktop_serve', '--watch-pid', String(process.pid)]
          : [...python.argsPrefix, '-m', 'uvicorn', 'clipper.api:app', '--host', '127.0.0.1', '--port', String(enginePort()), '--workers', '1'],
        {
          cwd: app.isPackaged ? enginePaths().source : repoRoot(),
          env,
          ...(process.platform === 'darwin' && app.isPackaged ? { detached: true } : {}),
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );
      this.child = child;
      this.startedByUs = true;
      this.setStatus({ pid: child.pid ?? null });
      if (child.stdout) {
        const lines = createInterface({ input: child.stdout });
        lines.on('line', (line) => {
          const match = /^CLIPEX_ENGINE_PORT=(\d+)$/.exec(line);
          if (app.isPackaged && match && this.child === child && attempt === this.attempt && !enginePort()) {
            setPackagedEnginePort(Number(match[1]));
            this.setStatus({ baseUrl: baseUrl() });
          }
          logger.info('[engine]', line);
        });
      }
      child.stderr?.on('data', (chunk: Buffer) => logger.info('[engine]', chunk.toString().trim()));
      const failed = (message: string) => {
        if (this.child !== child || attempt !== this.attempt) return;
        this.child = null;
        if (app.isPackaged) setPackagedEnginePort(0);
        this.setStatus({ state: 'error', baseUrl: baseUrl(), pid: null, health: null, error: message });
      };
      child.once('error', (error) => {
        logger.error('engine spawn failed', error);
        failed('Unable to launch the local engine. Repair CLIPEX or open diagnostic logs.');
      });
      child.once('exit', (code) => {
        logger.info('engine exited', code);
        failed(`Local engine exited with code ${code ?? 'unknown'}`);
      });
    } catch (error) {
      this.setStatus({
        state: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    // The first start loads the AI libraries while antivirus scans them.
    const deadline = Date.now() + (app.isPackaged ? 180_000 : 40_000);
    while (Date.now() < deadline && attempt === this.attempt && this.child) {
      const health = await probeHealth();
      if (attempt !== this.attempt || !this.child) return;
      if (health) {
        this.setStatus({ state: 'ready', health, error: null });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (attempt !== this.attempt || !this.child) return;
    const timedOut = this.child;
    this.child = null;
    killProcessTree(timedOut);
    if (app.isPackaged) setPackagedEnginePort(0);
    this.setStatus({
      state: 'error', baseUrl: baseUrl(), pid: null, health: null,
      error: app.isPackaged
        ? 'The local engine did not start. Restart CLIPEX; if it happens again, see the logs folder.'
        : 'Local CLIPEX engine did not become ready on 127.0.0.1:8000. Install Python 3.11+, FFmpeg, and `pip install -e .`.',
    });
  }

  async stop(): Promise<void> {
    ++this.attempt;
    if (app.isPackaged) setPackagedEnginePort(0);
    this.setStatus({ state: 'stopped', baseUrl: baseUrl(), pid: null, health: null, error: null });
    if (!this.startedByUs || !this.child) return;
    const child = this.child;
    this.child = null;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, 3000);
      child.once('close', finish);
      killProcessTree(child);
    });
  }

  async restart(): Promise<EngineStatus> {
    if (this.startTask) return (await this.startTask, this.status);
    await this.stop();
    await this.start();
    return this.status;
  }
}
