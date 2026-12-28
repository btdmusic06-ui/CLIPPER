// Puts uv.exe where electron-builder picks it up. The installer uses it to set
// up Python on the user's PC.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = process.env.UV_EXE
  || execFileSync('where.exe', ['uv'], { encoding: 'utf8' }).split(/\r?\n/)[0];
const target = join(import.meta.dirname, '..', 'build', 'bin');
mkdirSync(target, { recursive: true });
copyFileSync(source, join(target, 'uv.exe'));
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
