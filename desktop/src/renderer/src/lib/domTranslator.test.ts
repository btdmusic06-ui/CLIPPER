import { describe, expect, it, vi } from 'vitest';
import { createDomTranslator, isTranslatableText } from './domTranslator';
import { findLanguage, isRtlLanguage, isValidLanguageCode, UI_LANGUAGES } from './languages';

describe('universal UI translator', () => {
  it('supports 100+ languages with RTL metadata', () => {
    expect(UI_LANGUAGES.length).toBeGreaterThanOrEqual(100);
    expect(isValidLanguageCode('es')).toBe(true);
    expect(isValidLanguageCode('ar')).toBe(true);
    expect(isValidLanguageCode('zh-CN')).toBe(true);
    expect(isValidLanguageCode('not-a-lang')).toBe(false);
    expect(isRtlLanguage('ar')).toBe(true);
    expect(isRtlLanguage('iw')).toBe(true);
    expect(isRtlLanguage('ur')).toBe(true);
    expect(isRtlLanguage('fa')).toBe(true);
    expect(isRtlLanguage('en')).toBe(false);
    expect(findLanguage('unknown').code).toBe('en');
  });

  it('skips brands, URLs, emails, paths, hashes, versions, and numbers', () => {
    expect(isTranslatableText('Upload a video')).toBe(true);
    expect(isTranslatableText('Settings')).toBe(true);
    expect(isTranslatableText('CLIPEX')).toBe(false);
    expect(isTranslatableText('YouTube')).toBe(false);
    expect(isTranslatableText('https://clipper.chaseros.eu/studio')).toBe(false);
    expect(isTranslatableText('user@example.com')).toBe(false);
    expect(isTranslatableText('C:\\Users\\demo\\video.mp4')).toBe(false);
    expect(isTranslatableText('50c3d43869b51a9ee5')).toBe(false);
    expect(isTranslatableText('v1.0.35')).toBe(false);
    expect(isTranslatableText('12:34')).toBe(false);
  });

  it('translates text safely in a minimal DOM mock without replacing nodes', async () => {
    const mockNode = {
      nodeType: 3,
      isConnected: true,
      nodeValue: ' Upload file ',
      parentElement: { tagName: 'BUTTON', getAttribute: () => null, hasAttribute: () => false, classList: { contains: () => false }, parentElement: null },
    } as unknown as Text;

    const fakeDoc = {
      documentElement: { lang: 'en', dir: 'ltr' },
      createTreeWalker: () => {
        let done = false;
        return { nextNode: () => (done ? null : ((done = true), mockNode)) };
      },
    };
    const fakeBody = { nodeType: 1, isConnected: true, ownerDocument: fakeDoc, tagName: 'BODY', getAttribute: () => null, hasAttribute: () => false, classList: { contains: () => false }, parentElement: null } as unknown as Node;
    const origDoc = globalThis.document;
    // @ts-expect-error minimal test stub
    globalThis.document = fakeDoc;
    try {
      const transport = vi.fn(async (texts: string[]) => texts.map(() => 'Subir archivo'));
      const tr = createDomTranslator({ transport, root: () => fakeBody });
      tr.setLanguage('es', false);
      await new Promise((r) => setTimeout(r, 90));
      expect(mockNode.nodeValue).toBe(' Subir archivo ');
      expect(fakeDoc.documentElement.lang).toBe('es');
      expect(fakeDoc.documentElement.dir).toBe('ltr');
      expect(transport).toHaveBeenCalledTimes(1);

      tr.setLanguage('en', false);
      expect(mockNode.nodeValue).toBe(' Upload file ');
      expect(fakeDoc.documentElement.lang).toBe('en');
    } finally {
      globalThis.document = origDoc;
    }
  });
});
