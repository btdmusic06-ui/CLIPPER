import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { appRequestPath, externalBrowserUrl, rendererAssetPath, trustedRendererDocument, trustedRendererUrl } from './desktopSecurity';

describe('trusted desktop renderer', () => {
  it('accepts only the bundled authority in production', () => {
    expect(trustedRendererUrl('app://clipper/index.html',true)).toBe(true);
    for (const url of ['app://other/index.html','app://clipper.evil.test/index.html','https://clipper.chaseros.eu/','http://127.0.0.1:5173/','app://clipper:123/index.html','app://someone@clipper/index.html']) {
      expect(trustedRendererUrl(url,true,'http://127.0.0.1:5173/')).toBe(false);
      expect(appRequestPath(url)).toBeNull();
    }
  });
  it('only privileges the bundled shell document, not API or media paths',()=>{
    expect(trustedRendererDocument('app://clipper/index.html?tool=socials#test',true)).toBe(true);
    expect(trustedRendererDocument('app://clipper/',true)).toBe(true);
    expect(trustedRendererDocument('app://clipper/api/example',true)).toBe(false);
    expect(trustedRendererDocument('app://clipper/assets/example.html',true)).toBe(false);
  });
  it('allows only the configured loopback development origin outside packages',()=>{
    const dev='http://127.0.0.1:5173/';
    expect(trustedRendererUrl(dev+'index.html',false,dev)).toBe(true);
    expect(trustedRendererUrl('http://127.0.0.1:5174/',false,dev)).toBe(false);
    expect(trustedRendererUrl('https://outside.test/',false,'https://outside.test/')).toBe(false);
  });
  it('rejects invalid decoded paths and resolves assets within the exact root',()=>{
    expect(appRequestPath('app://clipper/assets/image.png')).toBe('/assets/image.png');
    for (const url of ['app://clipper/%ZZ','app://clipper/%00','app://clipper/assets/%2e%2e%2fother','app://clipper/assets/%5cother']) expect(appRequestPath(url)).toBeNull();
    const root=resolve('renderer');
    expect(rendererAssetPath(root,'/assets/icon.png')).toBe(resolve(root,'assets','icon.png'));
    expect(rendererAssetPath(root,'/../renderer-sibling/secret')).toBeNull();
  });
  it('never sends privileged schemes or credential-bearing URLs to the system browser',()=>{
    expect(externalBrowserUrl('https://www.youtube.com/t/terms')).toBe('https://www.youtube.com/t/terms');
    for (const url of ['file:///C:/test','javascript:void(0)','app://clipper/','https://name:password@example.test/']) expect(externalBrowserUrl(url)).toBeNull();
  });
});
