import { app } from 'electron';
import { join } from 'node:path';
import { desktopHomePath } from './platform';

/** Where the installed app keeps its engine and videos: large, so not roaming. */
export function appHome(): string {
  return desktopHomePath(process.platform, app.getPath('appData'), app.getPath('userData'), process.env.LOCALAPPDATA, process.env.CLIPPER_DESKTOP_HOME);
}

export function dataRoot(): string {
  return app.isPackaged ? join(appHome(), 'data') : join(app.getPath('userData'), 'data');
}

// Packaged engines bind an OS-assigned loopback port and report it to Electron.
let packagedPort = 0;
export function setPackagedEnginePort(port: number): void {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid engine port');
  packagedPort = port;
}
export function enginePort(): number {
  return app.isPackaged ? packagedPort : (Number(process.env.CLIPPER_DESKTOP_PORT) || 8000);
}

export function logsDir(): string {
  return join(app.getPath('userData'), 'logs');
}

export function repoRoot(): string {
  return join(__dirname, '..', '..', '..');
}
