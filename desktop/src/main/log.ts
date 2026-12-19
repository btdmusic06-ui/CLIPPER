import log from 'electron-log/main';
import { app } from 'electron';
import { join } from 'node:path';

export function initLogging(): void {
  log.initialize();
  log.transports.file.resolvePathFn = () => join(app.getPath('userData'), 'logs', 'clipper.log');
  log.transports.file.level = 'info';
  log.transports.console.level = 'info';
}

export const logger = log;
