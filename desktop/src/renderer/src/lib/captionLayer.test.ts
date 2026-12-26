import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CaptionLayerControl } from '../components/CaptionLayerControl';
import { addCaptionLayer, canPreviewCaptionLayer, readCaptionMode, type CaptionMode } from './captionLayer';

describe('Studio caption layers', () => {
  it.each([
    ['auto', true, false], ['auto', false, true], ['auto', undefined, true],
    ['source', true, false], ['source', false, false], ['source', undefined, false],
    ['generate', true, true], ['generate', false, true], ['generate', undefined, true],
  ] as const)('mode %s, source %s: adds a layer = %s', (mode, source, expected) => {
    expect(addCaptionLayer(mode, source)).toBe(expected);
    expect(canPreviewCaptionLayer(true, true, mode, source)).toBe(expected && !(mode === 'auto' && source === undefined));
    expect(canPreviewCaptionLayer(false, true, mode, source)).toBe(false); // rendered MP4 or revision
    expect(canPreviewCaptionLayer(true, false, mode, source)).toBe(false);
  });
  it('hydrates only recognized saved caption modes', () => {
    expect([undefined, null, false, 'unknown', 'auto', 'source', 'generate'].map(readCaptionMode))
      .toEqual(['auto', 'auto', 'auto', 'auto', 'auto', 'source', 'generate']);
  });
  function html(mode: CaptionMode, sourceHasCaptions?: boolean) {
    return renderToStaticMarkup(createElement(CaptionLayerControl, { mode, sourceHasCaptions, onChange: () => {} }));
  }
  it('shows source detection, the automatic default and accessible descriptions', () => {
    const control = html('auto', true);
    expect(control).toMatch(/value="auto" selected/);
    expect(control).toContain('Source subtitles detected');
    expect(control).toContain('No extra subtitles');
    expect(control).toContain('aria-describedby=');
    expect(control).toContain('edit and export the transcript');
  });
  it('warns when forcing CLIPEX captions and does not invent a detection for older imports', () => {
    expect(html('generate', true)).toContain('This can show two sets');
    expect(html('source')).toContain('No extra subtitles');
    expect(html('auto')).not.toContain('Source subtitles detected');
  });
});
