import { app } from 'electron';
import { join } from 'node:path';

export function dataRoot(): string {
  return join(app.getPath('userData'), 'data');
}

export function logsDir(): string {
  return join(app.getPath('userData'), 'logs');
}

export function repoRoot(): string {
  return join(__dirname, '..', '..', '..');
}
