// Run after a successful Next production build in a clean web-only dependency tree.
// This checks actual generated assets, not merely the TypeScript annotation.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const web = dirname(dirname(fileURLToPath(import.meta.url)));
const source = readFileSync(join(web,'..','desktop','src','renderer','src','workspace','gaming-split.css'),'utf8').trim();
const output = join(web,'.next','static');
function* files(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const path=join(dir,entry.name);
    if(entry.isDirectory()) yield* files(path);
    else if(entry.isFile()) yield path;
  }
}
const containing=[];
const siteGlobal=[];
for(const path of files(output)){
  if(path.endsWith('.js')){
    const text=readFileSync(path,'utf8');
    // JavaScript may encode newlines/quotes; the CSS remains literal string data.
    if(text.includes(JSON.stringify(source).slice(1,-1)) || text.includes(source)) containing.push(relative(output,path));
  } else if(path.endsWith('.css')){
    const text=readFileSync(path,'utf8');
    if(text.includes('.gaming-split{') || text.includes('.gaming-split .note{')) siteGlobal.push(relative(output,path));
  }
}
assert.ok(containing.length>0,'Expected complete gaming-split.css text in at least one browser JavaScript chunk');
assert.deepEqual(siteGlobal,[],'Gaming workspace CSS must not leak into public global styles');
console.log(JSON.stringify({gamingCssBytes:Buffer.byteLength(source),rawStringChunks:containing,siteGlobalCssMatches:siteGlobal},null,2));
