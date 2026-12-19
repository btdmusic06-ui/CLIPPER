import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';
import type { EngineStatus } from '@shared/ipc';
import { dataRoot, repoRoot } from './paths';
import { logger } from './log';

const BASE_URL = 'http://127.0.0.1:8000';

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
    const response = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(1500) });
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
    baseUrl: BASE_URL,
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
    const env = {
      ...process.env,
      CLIPPER_DATA: process.env.CLIPPER_DATA || dataRoot(),
      CLIPPER_ORIGIN: 'app://clipper',
      CLIPPER_CORS_ORIGINS: 'app://clipper,http://127.0.0.1:5273,http://localhost:5273',
    };

    try {
      this.child = spawn(
        python.command,
        [...python.argsPrefix, '-m', 'uvicorn', 'clipper.api:app', '--host', '127.0.0.1', '--port', '8000', '--workers', '1'],
        {
          cwd: app.isPackaged ? process.resourcesPath : repoRoot(),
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

    const deadline = Date.now() + 40_000;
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
      error: 'Local CLIPPER engine did not become ready on 127.0.0.1:8000. Install Python 3.11+, FFmpeg, and `pip install -e .`.',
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
