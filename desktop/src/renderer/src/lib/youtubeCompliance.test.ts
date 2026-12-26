import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { directMediaImportError, hasYouTubeAudience, isYouTubeMediaUrl, recordingExportGuide, youtubeAudienceOptions } from './youtubeCompliance';
import { YouTubePublishNotice } from '../components/YouTubePublishNotice';

describe('YouTube upload compliance', () => {
  it.each([undefined,null,'false','true',0,1,{}])('rejects non-boolean audience %s', value => {
    expect(hasYouTubeAudience('youtube',value)).toBe(false);
    expect(() => youtubeAudienceOptions(value)).toThrow('Made for Kids');
    expect(hasYouTubeAudience('tiktok',value)).toBe(true);
  });
  it.each([true,false])('transmits explicit audience %s unchanged', value => {
    expect(hasYouTubeAudience('youtube',value)).toBe(true);
    expect(youtubeAudienceOptions(value)).toEqual({made_for_kids:value});
  });
  it.each(['https://youtu.be/id','https://www.youtube.com/watch?v=id','https://music.YOUTUBE.COM./id','https://www.youtube-nocookie.com/embed/id','https://v1.googlevideo.com/video.mp4'])('blocks YouTube source %s', url => {
    expect(isYouTubeMediaUrl(url)).toBe(true);
    expect(directMediaImportError(url)).toMatch(/Upload an original video file/);
  });
  it.each([['https://www.youtube.co.uk/watch?v=a','YouTube','support.google.com'],['https://www.twitch.tv/videos/123','Twitch','help.twitch.tv'],['https://vod-secure.twitch.tv/movie.mp4','Twitch','help.twitch.tv'],['https://video-weaver.ttvnw.net/file.mp4','Twitch','help.twitch.tv'],['https://kick.com/video/123','KICK','help.kick.com'],['https://cdn.kickcdn.com/video.mp4','KICK','help.kick.com']])('guides owner exports rather than platform page imports: %s', (url, provider, helpHost) => {
    const guide = recordingExportGuide(url);
    expect(guide?.provider).toBe(provider);
    expect(new URL(guide!.href).hostname).toBe(helpHost);
    expect(directMediaImportError(url)).toBe(guide?.message);
  });
  it('keeps lawful video-file URLs including signed URLs', () => {
    expect(directMediaImportError('https://files.example.org/owned.mp4')).toBeNull();
    expect(directMediaImportError('https://media.example.org/download?sig=example')).toBeNull();
    expect(directMediaImportError('file:///owned.mp4')).not.toBeNull();
    expect(directMediaImportError('https://username:secret@files.example.org/owned.mp4')).not.toBeNull();
    expect(recordingExportGuide('https://media.example.org/recording.mp4')).toBeNull();
    expect(directMediaImportError('https://www.twitch.tv/videos/123')).not.toBeNull();
  });
  it('presents the official linked upload notice', () => {
    const html = renderToStaticMarkup(createElement(YouTubePublishNotice));
    expect(html).toContain('youtube.com/t/terms');
    expect(html).toContain('YouTube Community Guidelines');
    expect(html).toContain('copyright or privacy rights');
    expect(html).toContain('/privacy#youtube');
  });
});
