import { app } from 'electron';
import { join } from 'node:path';

/** Where the installed app keeps its engine and videos: large, so not roaming. */
export function appHome(): string {
  const override = process.env.CLIPPER_DESKTOP_HOME?.trim();
  if (override) return override;
  return join(process.env.LOCALAPPDATA || app.getPath('userData'), 'CLIPPER');
}

export function dataRoot(): string {
  return app.isPackaged ? join(appHome(), 'data') : join(app.getPath('userData'), 'data');
}

/** The installed app uses its own port so it never attaches to a developer's engine. */
export function enginePort(): number {
  return Number(process.env.CLIPPER_DESKTOP_PORT) || (app.isPackaged ? 8765 : 8000);
}

export function logsDir(): string {
  return join(app.getPath('userData'), 'logs');
}

export function repoRoot(): string {
  return join(__dirname, '..', '..', '..');
}
