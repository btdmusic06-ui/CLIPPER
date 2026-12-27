// Bundles the pinned host-native uv binary and Studio's referenced sample media.
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

const mac = process.platform === 'darwin';
if (!mac && process.platform !== 'win32') throw new Error('Use a Windows or native macOS build host.');
const source = (mac ? process.env.UV_BIN : process.env.UV_EXE)
  || execFileSync(mac ? '/usr/bin/which' : 'where.exe', ['uv'], { encoding: 'utf8' }).split(/\r?\n/)[0];
if (mac) {
  const description = execFileSync('/usr/bin/file', ['-b', realpathSync(source)], { encoding: 'utf8' });
  const expected = process.arch === 'arm64' ? /\barm64\w*\b/i : /\bx86_64\w*\b/i;
  if (!/Mach-O/i.test(description) || !expected.test(description)) throw new Error('uv must contain the native build-host architecture.');
}
const target = join(import.meta.dirname, '..', 'build', 'bin');
mkdirSync(target, { recursive: true });
const binary = join(target, mac ? 'uv' : 'uv.exe');
copyFileSync(source, binary);
if (mac) chmodSync(binary, 0o755);
console.log(`engine: bundled ${source}`);

// The Studio's sample pictures and videos live with the website. Copy the ones
// it refers to, so they are not broken in the installed app.
const src = join(import.meta.dirname, '..', 'src', 'renderer');
const names = new Set();
for (const file of readdirSync(join(src, 'src'), { recursive: true })) {
  if (!/\.tsx?$/.test(file)) continue;
  for (const [, name] of readFileSync(join(src, 'src', file), 'utf8').matchAll(/['"`]\/media\/([\w.-]+)['"`]/g)) {
    names.add(name);
  }
}
const media = join(src, 'public', 'media');
mkdirSync(media, { recursive: true });
for (const name of names) copyFileSync(join(import.meta.dirname, '..', '..', 'web', 'public', 'media', name), join(media, name));
console.log(`studio: copied ${names.size} media files`);
