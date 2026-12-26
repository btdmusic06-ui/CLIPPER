import { existsSync } from 'node:fs';
import { BrowserWindow, dialog } from 'electron';
import { enginePaths, needsSetup, setupEngine } from './setup';
import { logger } from './log';

const page = (title: string, note: string) => `<!doctype html><meta charset="utf-8"><title>Setting up CLIPEX</title>
<style>body{margin:0;padding:32px;background:#0b0b0d;color:#eee;font:14px/1.5 Segoe UI,sans-serif}
h1{font-size:18px;margin:0 0 6px}p{color:#9a9aa2;margin:0 0 18px}#step{color:#fff}
#detail{color:#77777f;font:12px Consolas,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}</style>
<h1>${title}</h1><p>${note}</p>
<div id="step">Starting</div><div id="detail"></div>`;

/** Runs first-time setup when needed. Returns false when the user chose to quit. */
export async function ensureEngine(): Promise<boolean> {
  if (!(await needsSetup())) return true;

  // An engine already on this computer only needs the packages this version added.
  const upgrade = existsSync(enginePaths().python);
  if (process.env.CLIPPER_SETUP_AUTOSTART !== '1') {
    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: 'CLIPEX',
      message: upgrade ? 'CLIPEX needs to update its engine' : 'CLIPEX needs a one-time download',
      detail: upgrade
        ? 'This version adds new tools to the engine on this computer. It downloads only what changed, '
          + 'usually a few megabytes, and keeps your projects and settings.'
        : 'It installs its own copy of Python, the AI libraries and FFmpeg for this Windows user. '
          + 'Allow about 2 GB of download and 6 GB of free disk space. Speech models download on the first clip.',
      buttons: [upgrade ? 'Update engine' : 'Download and set up', 'Quit'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response !== 0) return false;
  }

  const window = new BrowserWindow({
    width: 560,
    height: 260,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b0b0d',
    title: upgrade ? 'Updating CLIPEX' : 'Setting up CLIPEX',
  });
  const html = upgrade
    ? page('Updating the CLIPEX engine', 'Adding what this version needs. Keep the window open and stay online.')
    : page('Setting up CLIPEX', 'This happens once. Keep the window open and stay online.');
  await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  const report = (step: string, detail = '') => {
    if (window.isDestroyed()) return;
    void window.webContents.executeJavaScript(
      `document.getElementById('step').textContent=${JSON.stringify(step)};`
      + `document.getElementById('detail').textContent=${JSON.stringify(detail)};`,
    );
  };

  try {
    for (;;) {
      try {
        await setupEngine(report);
        return true;
      } catch (error) {
        logger.error('engine setup failed', error);
        const { response } = await dialog.showMessageBox({
          type: 'error',
          title: 'CLIPEX',
          message: 'Setup did not finish',
          detail: (error instanceof Error ? error.message : String(error)).slice(-600),
          buttons: ['Try again', 'Quit'],
          cancelId: 1,
        });
        if (response !== 0) return false;
      }
    }
  } finally {
    // Kept open until the main window exists, or closing it would quit the app.
    setImmediate(() => !window.isDestroyed() && window.close());
  }
}
