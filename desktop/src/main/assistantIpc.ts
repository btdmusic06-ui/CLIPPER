import { app, BrowserWindow, ipcMain, session, type IpcMainInvokeEvent } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { enginePaths } from './setup';
import { trustedRendererDocument } from './desktopSecurity';
import { AssistantSession } from './assistantSession';
import type { ReviewStatus } from '../shared/assistantReview';

export function installAssistantReview(current: () => BrowserWindow | null) {
  const grant = new AssistantSession();
  let launcher: ReviewStatus['launcher'];
  const stop = () => { launcher=undefined; grant.stop(); };
  const requireWindow = (event: IpcMainInvokeEvent) => {
    const win=current();
    if (!app.isPackaged || !win || win.webContents!==event.sender ||
        event.senderFrame!==win.webContents.mainFrame || !trustedRendererDocument(event.senderFrame?.url ?? '', true))
      throw Error('Open the Windows desktop app to start a local review.');
  };
  const state = () => {const s=grant.status(); return s.active ? {...s,launcher} : s;};
  ipcMain.handle('review:start', async (e, clips) => {
    requireWindow(e);
    const paths=enginePaths(), script=join(paths.source,'clipper','assistant_review_stdio.py');
    if(process.platform!=='win32' || !existsSync(paths.python) || !existsSync(script))
      throw Error('This installed build does not have the local assistant runtime.');
    const {port,session:id}=await grant.start(clips);
    launcher={command:paths.python,args:['-I','-B',script,'--port',String(port),'--session',id]};
    return state();
  });
  ipcMain.handle('review:status',e => {requireWindow(e);return state();});
  ipcMain.handle('review:pair',(e, code, approve) => {requireWindow(e);grant.pair(code,approve===true);return state();});
  ipcMain.handle('review:decide',(e, id, approve) => {requireWindow(e);return grant.decide(id,approve===true);});
  ipcMain.handle('review:stop',e => {requireWindow(e);stop();});
  session.defaultSession.cookies.on('changed',(_e,cookie) => {if(cookie.domain==='127.0.0.1') stop();});
  app.on('browser-window-created',(_e,win) => {
    win.webContents.on('did-start-navigation',(_evt,_url,inPlace,main) => {if(main&&!inPlace) stop();});
    win.webContents.on('render-process-gone',stop);win.on('closed',stop);
  });
  app.on('before-quit',stop);
}
