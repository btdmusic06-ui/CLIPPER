import { describe, expect, it } from 'vitest';
import { routeHomeIntent } from './homeIntent';

describe('routeHomeIntent', () => {
  it('leaves links and empty input to the clip importer', () => {
    expect(routeHomeIntent('')).toBeNull();
    expect(routeHomeIntent('https://youtu.be/abc')).toBeNull();
    expect(routeHomeIntent('a podcast about cooking')).toBeNull();
  });

  it.each([
    ['remove the background from my photo', 'cutout', undefined],
    ['make a transparent png', 'cutout', undefined],
    ['voiceover for my intro', 'voice', undefined],
    ['text to speech please', 'voice', undefined],
    ['faceless video about saving money', 'faceless', undefined],
    ['add captions to my clip', 'producer', 'captions'],
    ['dub this into Spanish', 'producer', 'dubbing'],
    ['make a thumbnail', 'producer', 'thumbnails'],
    ['generate a sunset over the sea', 'videogen', undefined],
    ['show me templates', 'gallery', undefined],
    ['generate a 3D scene for my intro', 'scene3d', undefined],
    ['hard surface modeling', 'scene3d', undefined],
    ['make captions 3D', 'producer', 'captions'],
    ['schedule my posts', 'calendar', undefined],
    ['find the moment where he laughs', 'producer', 'search'],
  ])('routes "%s"', (text, view, tab) => {
    const intent = routeHomeIntent(text);
    expect(intent?.view).toBe(view);
    expect(intent?.tab).toBe(tab);
  });

  it.each([
    ['stabilize my shaky footage', 'stabilize'],
    ['make it steady', 'stabilize'],
    ['slow mo of the goal', 'slow_motion'],
    ['slow this down 4x', 'slow_motion'],
    ['resize to 9:16', 'resize'],
    ['make it vertical', 'resize'],
    ['remove the background from my video', 'remove_background'],
    ['put my clip on a green screen', 'remove_background'],
  ])('sends "%s" to the %s video fix', (text, videoTool) => {
    const intent = routeHomeIntent(text);
    expect(intent?.view).toBe('videotools');
    expect(intent?.videoTool).toBe(videoTool);
  });

  it.each([
    ["what's trending in home workouts", 'home workouts'],
    ['video ideas for my cooking channel', 'cooking'],
    ['trends: budget travel', 'budget travel'],
    ['what should I post', undefined],
    ['research the topic of valorant tips', undefined],
  ])('sends "%s" to trend research', (text, topic) => {
    const intent = routeHomeIntent(text);
    expect(intent?.view).toBe('trends');
    expect(intent?.text).toBe(topic);
  });

  it('keeps faceless and templates requests where they were', () => {
    expect(routeHomeIntent('faceless video about saving money')?.view).toBe('faceless');
    expect(routeHomeIntent('show me clip templates')?.view).toBe('gallery');
  });

  it('carries the script after a colon or in quotes to voice and faceless tools', () => {
    expect(routeHomeIntent('voiceover: Welcome to my channel. Subscribe!')?.text).toBe('Welcome to my channel. Subscribe!');
    expect(routeHomeIntent('read aloud "Hello world"')?.text).toBe('Hello world');
    expect(routeHomeIntent('faceless video: Ten habits of rich people')?.text).toBe('Ten habits of rich people');
    expect(routeHomeIntent('voiceover for my intro')?.text).toBeUndefined();
    expect(routeHomeIntent('captions: whatever')?.text).toBeUndefined();
  });
});
