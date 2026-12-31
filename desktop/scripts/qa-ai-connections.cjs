// Offline UI bundle & rendering QA for AI Connections (Desktop vs Hosted Blocked) and Premium Video.
// Zero real accounts, zero real secrets, zero live network calls.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');

const desktop = path.resolve(__dirname, '..');
const scratch = fs.mkdtempSync(path.join(process.env.CLIPEX_QA_TMPDIR || os.tmpdir(), 'ai-connections-'));

const entry = `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AiSettings } from './src/renderer/src/views/AiSettings';
import { CloudProvidersPanel } from './src/renderer/src/views/CloudProvidersPanel';
import { PremiumVideoPanel } from './src/renderer/src/views/PremiumVideoPanel';
import {
  HOSTED_BYOK_BLOCKED_MESSAGE,
  isSubscriptionOrOAuthToken,
  validateHiggsfieldKeyFormat,
} from './src/renderer/src/lib/cloudAi';

export function runChecks() {
  const hostedSettings = renderToStaticMarkup(
    React.createElement(AiSettings, { caps: null, desktopMode: false, onNavigate: () => {} }),
  );
  const hostedVideo = renderToStaticMarkup(
    React.createElement(PremiumVideoPanel, {
      offline: false,
      nativeCloud: false,
      onOpenInEditor: () => {},
      onNotify: () => {},
    }),
  );
  const desktopPanel = renderToStaticMarkup(
    React.createElement(CloudProvidersPanel, {
      openFaceless: () => {},
      openVideoStudio: () => {},
      openFilm3D: () => {},
    }),
  );
  return {
    hostedSettings,
    hostedVideo,
    desktopPanel,
    blockedMessage: HOSTED_BYOK_BLOCKED_MESSAGE,
    subRejected: isSubscriptionOrOAuthToken('sk-ant-oat01-fictional-token') && isSubscriptionOrOAuthToken('sess-fictional-chatgpt'),
    hfValid: validateHiggsfieldKeyFormat('hf_synth_id_990011:synth_secret_val_aabbcc') === null,
    hfRejectsSub: validateHiggsfieldKeyFormat('sk-ant-oat01-fictional-token') !== null,
  };
}
`;

const outfile = path.join(scratch, 'qa-bundle.cjs');
esbuild.buildSync({
  stdin: { contents: entry, resolveDir: desktop, sourcefile: 'qa-entry.tsx', loader: 'tsx' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  outfile,
  logLevel: 'silent',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_CLIPPER_API_URL': '""' },
});

const { runChecks } = require(outfile);
const out = runChecks();

assert.ok(out.hostedSettings.includes('Blocked in Hosted Studio'), 'Hosted AiSettings must show explicit block');
assert.ok(out.hostedSettings.includes(out.blockedMessage), 'Hosted AiSettings must include blocked reason');
assert.ok(!/<(input|select|textarea)\b/i.test(out.hostedSettings), 'Hosted AiSettings must have zero key inputs');
assert.ok(out.hostedVideo.includes('blocked in Hosted Studio'), 'Hosted PremiumVideoPanel must show explicit block');
assert.ok(!/<(input|select|textarea)\b/i.test(out.hostedVideo), 'Hosted PremiumVideoPanel must have zero inputs');
assert.ok(out.desktopPanel.includes('Free local Three.js 3D'), 'Desktop panel must show Free local 3D default');
assert.ok(out.desktopPanel.includes('AI Director (Claude, OpenAI, Gemini)'), 'Desktop panel must show AI Director section');
assert.ok(out.desktopPanel.includes('Premium Video (Higgsfield API)'), 'Desktop panel must show Premium Video section');
assert.ok(out.desktopPanel.includes('api.higgsfield.ai'), 'Desktop panel must show official Higgsfield host');
assert.equal(out.subRejected, true, 'Subscription login tokens must be rejected');
assert.equal(out.hfValid, true, 'Synthetic Higgsfield KEY_ID:KEY_SECRET must validate');
assert.equal(out.hfRejectsSub, true, 'Higgsfield validator must reject subscription tokens');

console.log(JSON.stringify({ ok: true, checks: 12, net: 0 }));
