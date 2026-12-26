// This test package is intentionally host-native only. Never cross-build a
// claimed working Mac app on Windows, change Windows metadata, or publish.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
  throw new Error('Native macOS test packaging requires a matching Apple Silicon or Intel Mac host.');
}
let rossetta = '';
try { rossetta = execFileSync('/usr/sbin/sysctl', ['-in', 'sysctl.proc_translated'], {encoding:'utf8'}).trim(); } catch { /* key is absent on older/Intel hosts */ }
if (rossetta === '1') throw Error('Run the build on native host architecture, not under Rosetta.');
const desktop = join(import.meta.dirname, '..');
const run = (script, args = [], env = process.env) => execFileSync(process.execPath, [join(desktop, script), ...args], {
  cwd: desktop, stdio: 'inherit', env,
});
run('scripts/prepare-engine.mjs');
run('node_modules/electron-vite/bin/electron-vite.js', ['build']);
// Ignore inherited publish or Developer ID signing credentials in the
// local test path. The required lightweight ad-hoc signature is explicit
// in electron-builder.mac.yml and does not use a paid Apple account.
const env = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => !/^(?:CSC_|APPLE_|GH_TOKEN$|GITHUB_TOKEN$)/i.test(key)));
run('node_modules/electron-builder/cli.js', [
  '--config', 'electron-builder.mac.yml',
  '--mac', '--' + process.arch, '--publish', 'never',
  '--config.electronDist=node_modules/electron/dist',
], env);
console.log('Native macOS test artifacts only (not Developer ID signed/notarized): release-macos');
