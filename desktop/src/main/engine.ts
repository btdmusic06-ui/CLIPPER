import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import type { EngineStatus } from '@shared/ipc';
import { dataRoot, enginePort, repoRoot } from './paths';
import { enginePaths } from './setup';
import { logger } from './log';

const baseUrl = () => `http://127.0.0.1:${enginePort()}`;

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
  try {
    const response = await fetch(`${baseUrl()}/health`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return null;
    return (await response.json()) as Record<string, unknown>;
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

  async start(): Promise<void> {
    this.setStatus({ state: 'starting', error: null });
    const existing = await probeHealth();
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
      env[pathKey] = [...engine.pathEntries, env[pathKey] ?? ''].join(';');
      Object.assign(env, {
        CLIPPER_DATA: dataRoot(),
        CLIPPER_HOME: engine.home,
        CLIPPER_BIN: engine.ffmpegBin,
        CLIPPER_MODELS: engine.models,
        HF_HOME: join(engine.models, 'huggingface'),
        CLIPPER_OLLAMA: '1', // used when Ollama is installed, ignored otherwise
        CLIPPER_COOKIE_SECURE: '0', // the engine is plain http on this PC only
        PYTHONNOUSERSITE: '1',
        PYTHONUTF8: '1',
      });
    }

    try {
      this.child = spawn(
        python.command,
        [...python.argsPrefix, '-m', 'uvicorn', 'clipper.api:app', '--host', '127.0.0.1', '--port', String(enginePort()), '--workers', '1'],
        {
          cwd: app.isPackaged ? enginePaths().source : repoRoot(),
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );
      this.startedByUs = true;
      this.setStatus({ pid: this.child.pid ?? null });
      this.child.stdout?.on('data', (chunk: Buffer) => logger.info('[engine]', chunk.toString().trim()));
      this.child.stderr?.on('data', (chunk: Buffer) => logger.info('[engine]', chunk.toString().trim()));
      this.child.on('exit', (code) => {
        logger.info('engine exited', code);
        this.child = null;
        if (this.status.state !== 'stopped') {
          this.setStatus({
            state: 'error',
            pid: null,
            error: `Local engine exited with code ${code ?? 'unknown'}`,
          });
        }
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
    while (Date.now() < deadline) {
      const health = await probeHealth();
      if (health) {
        this.setStatus({ state: 'ready', health, error: null });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    this.setStatus({
      state: 'error',
      error: app.isPackaged
        ? 'The local engine did not start. Restart CLIPPER; if it happens again, see the logs folder.'
        : 'Local CLIPPER engine did not become ready on 127.0.0.1:8000. Install Python 3.11+, FFmpeg, and `pip install -e .`.',
    });
  }

  async stop(): Promise<void> {
    this.setStatus({ state: 'stopped' });
    if (!this.startedByUs || !this.child) return;
    const child = this.child;
    this.child = null;
    child.kill();
  }

  async restart(): Promise<EngineStatus> {
    await this.stop();
    await this.start();
    return this.status;
  }
}
