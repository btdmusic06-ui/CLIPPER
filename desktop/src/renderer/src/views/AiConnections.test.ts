import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AiSettings } from './AiSettings';
import { CloudProvidersPanel } from './CloudProvidersPanel';
import { PremiumVideoPanel } from './PremiumVideoPanel';
import { HOSTED_BYOK_BLOCKED_MESSAGE } from '../lib/cloudAi';

describe('AI Connections UI separation and Hosted Studio explicit block', () => {
  it('explicitly blocks Hosted Studio BYOK in AiSettings with zero credential inputs', () => {
    const html = renderToStaticMarkup(
      React.createElement(AiSettings, {
        caps: null,
        desktopMode: false,
        onNavigate: () => {},
      }),
    );
    expect(html).toContain('Blocked in Hosted Studio');
    expect(html).toContain(HOSTED_BYOK_BLOCKED_MESSAGE);
    expect(html).not.toMatch(/<(input|select|textarea)\b/i);
  });

  it('explicitly blocks Hosted Studio BYOK in PremiumVideoPanel with zero pretend inputs', () => {
    const html = renderToStaticMarkup(
      React.createElement(PremiumVideoPanel, {
        offline: false,
        nativeCloud: false,
        onOpenInEditor: () => {},
        onNotify: () => {},
      }),
    );
    expect(html).toContain('blocked in Hosted Studio');
    expect(html).toContain(HOSTED_BYOK_BLOCKED_MESSAGE);
    expect(html).not.toMatch(/<(input|select|textarea)\b/i);
  });

  it('clearly separates Free Local 3D default, AI Director, and Premium Video (Higgsfield) on Desktop', () => {
    const html = renderToStaticMarkup(
      React.createElement(CloudProvidersPanel, {
        openFaceless: () => {},
        openVideoStudio: () => {},
        openFilm3D: () => {},
      }),
    );
    expect(html).toContain('Free local Three.js 3D');
    expect(html).toContain('AI Director (Claude, OpenAI, Gemini)');
    expect(html).toContain('Premium Video (Higgsfield API)');
    expect(html).toContain('api.higgsfield.ai');
    expect(html).toContain('ChatGPT, Codex, or Claude Pro/Max subscription login tokens');
  });
});
