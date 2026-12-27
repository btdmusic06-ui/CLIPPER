// This package build is intentionally host-native only. Never cross-build a
// claimed working Mac app on Windows, change Windows metadata, or publish here.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
  throw new Error('Native macOS packaging requires a matching Apple Silicon or Intel Mac host.');
}
let rosetta = '';
try {
  rosetta = execFileSync('/usr/sbin/sysctl', ['-in', 'sysctl.proc_translated'], { encoding: 'utf8' }).trim();
} catch { /* key is absent on older/Intel hosts */ }
if (rosetta === '1') throw new Error('Run the build on native host architecture, not under Rosetta.');

const desktop = join(import.meta.dirname, '..');
const run = (script, args = [], env = process.env) => execFileSync(process.execPath, [join(desktop, script), ...args], {
  cwd: desktop, stdio: 'inherit', env,
});

// Sync modern editor workspace CSS and non-retired media before bundling.
run('scripts/sync-workspace-assets.mjs');
run('scripts/prepare-engine.mjs');
run('node_modules/electron-vite/bin/electron-vite.js', ['build']);

// Ignore inherited publish or Developer ID signing credentials in the ad-hoc
// test path unless explicit release signing is configured separately.
// The lightweight ad-hoc signature is explicit in electron-builder.mac.yml
// and does not claim Developer ID signing or Apple notarization.
const env = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => !/^(?:CSC_|APPLE_|GH_TOKEN$|GITHUB_TOKEN$)/i.test(key)));
run('node_modules/electron-builder/cli.js', [
  '--config', 'electron-builder.mac.yml',
  '--mac', '--' + process.arch, '--publish', 'never',
  '--config.electronDist=node_modules/electron/dist',
], env);

const version = JSON.parse(readFileSync(join(desktop, 'package.json'), 'utf8')).version;
const releaseDir = join(desktop, 'release-macos');
const basename = `CLIPEX-${version}-mac-${process.arch}-test`;
const checksumLines = [];
for (const ext of ['dmg', 'zip']) {
  const filename = `${basename}.${ext}`;
  const fullPath = join(releaseDir, filename);
  if (!existsSync(fullPath)) throw new Error(`Expected macOS artifact missing: ${filename}`);
  const size = statSync(fullPath).size;
  const sha256 = createHash('sha256').update(readFileSync(fullPath)).digest('hex');
  checksumLines.push(`${sha256}  ${filename}`);
  console.log(JSON.stringify({ artifact: filename, size, sha256, signed: 'ad-hoc', notarized: false }));
}
writeFileSync(join(releaseDir, `SHA256SUMS-mac-${process.arch}.txt`), checksumLines.join('\n') + '\n', 'utf8');
console.log('Native macOS ad-hoc artifacts built (not Developer ID signed/notarized): release-macos');
