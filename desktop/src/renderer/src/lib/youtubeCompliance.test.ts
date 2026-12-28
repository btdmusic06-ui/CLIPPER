import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { directMediaImportError, hasYouTubeAudience, isYouTubeMediaUrl, recordingExportGuide, youtubeAudienceOptions } from './youtubeCompliance';
import { YouTubePublishNotice } from '../components/YouTubePublishNotice';
import { CreatorSourceGuide } from '../components/CreatorSourceGuide';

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
  it.each([
    ['https://clips.twitch.tv/ExampleSlug', 'Twitch', 'Clips Manager'],
    ['https://www.twitch.tv/channel/clip/ExampleSlug', 'Twitch', 'Clips Manager'],
    ['https://www.twitch.tv/videos/123', 'Twitch', 'VOD export'],
    ['https://kick.com/channel/videos/123', 'KICK', 'VOD export'],
    ['https://www.TikTok.com./@creator/video/123456', 'TikTok', 'save your own video'],
    ['https://vm.tiktok.com/short', 'TikTok', 'save your own video'],
    ['https://v1.tiktokv.com/video.mp4', 'TikTok', 'save your own video'],
    ['https://v1.tiktokcdn-us.com/video.mp4', 'TikTok', 'save your own video'],
    ['https://v1.tiktokcdn-eu.com/video.mp4', 'TikTok', 'save your own video'],
  ])('routes %s to fixed official export guidance', (url, provider, label) => {
    const guide = recordingExportGuide(url)!;
    expect(guide.provider).toBe(provider);
    expect(guide.label).toContain(label);
    expect(directMediaImportError(url)).toBe(guide.message);
    const markup = renderToStaticMarkup(createElement(CreatorSourceGuide, {guide, onUpload: () => {}}));
    expect(markup).toContain(guide.href.replace(/&/g,'&amp;'));
    expect(markup).toContain('Upload exported video');
    expect(markup).toContain('Only use footage and audio you have rights to edit.');
    expect(markup).toContain('noopener noreferrer');
    expect(markup).not.toContain(url);
    expect(markup).not.toContain('/v2/auth/authorize');
  });
  it('does not trust credentials or substring spoofing as a provider match', () => {
    expect(recordingExportGuide('https://creator:secret@tiktok.com/@creator/video/123')).toBeNull();
    expect(directMediaImportError('https://creator:secret@tiktok.com/@creator/video/123')).not.toBeNull();
    expect(recordingExportGuide('https://tiktok.com.example.test/owned.mp4')).toBeNull();
    expect(recordingExportGuide('https://files.example.test/owned.mp4?q=tiktok.com')).toBeNull();
  });
  it('keeps lawful video-file URLs including signed URLs', () => {
    expect(directMediaImportError('https://files.example.org/owned.mp4')).toBeNull();
    expect(directMediaImportError('https://media.example.org/download?sig=example')).toBeNull();
    expect(directMediaImportError('file:///owned.mp4')).not.toBeNull();
    expect(directMediaImportError('https://username:secret@files.example.org/owned.mp4')).not.toBeNull();
    expect(recordingExportGuide('https://media.example.org/recording.mp4')).toBeNull();
    expect(directMediaImportError('https://www.twitch.tv/videos/123')).not.toBeNull();
  });
  it.each(['https://instagram.com/reel/a','https://vimeo.com/1','https://video.twimg.com/video.mp4','https://fb.watch/a','https://x.com/user/status/a'])('rejects other watch and playback hosts %s', url => {
    expect(directMediaImportError(url)).not.toBeNull();
  });
  it('presents the official linked upload notice', () => {
    const html = renderToStaticMarkup(createElement(YouTubePublishNotice));
    expect(html).toContain('youtube.com/t/terms');
    expect(html).toContain('YouTube Community Guidelines');
    expect(html).toContain('copyright or privacy rights');
    expect(html).toContain('/privacy#youtube');
  });
});
