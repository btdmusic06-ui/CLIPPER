import { describe, expect, it } from 'vitest';
import { routeHomePrompt } from './homeMode';

const describeAs = (text: string, makeAs: 'faceless' | 'videogen' = 'faceless') => routeHomePrompt({ mode: 'describe', makeAs, text, hasFile: false });

describe('routeHomePrompt', () => {
  it('always clips a link or a file, whatever the mode', () => {
    expect(describeAs('https://youtu.be/abc').kind).toBe('clip');
    expect(routeHomePrompt({ mode: 'ideas', makeAs: 'faceless', text: '', hasFile: true }).kind).toBe('clip');
  });

  it('keeps link intake separate from description or upload', () => {
    const link = (text: string) => routeHomePrompt({ mode: 'link', makeAs: 'faceless', text, hasFile: false });
    expect(link('https://files.example.org/owned.mp4')).toEqual({ kind: 'clip' });
    expect(link('remove background')).toMatchObject({ kind: 'error' });
    expect(link('')).toMatchObject({ kind: 'error' });
  });

  it('makes a described video as a faceless video from a script brief, or as an AI video', () => {
    expect(describeAs('A 30-second video on three money habits that make you rich')).toEqual({
      kind: 'tool', view: 'faceless', text: 'A 30-second video on three money habits that make you rich', brief: true,
    });
    expect(describeAs('A neon city at night, camera flying between towers', 'videogen')).toEqual({
      kind: 'tool', view: 'videogen', text: 'A neon city at night, camera flying between towers',
    });
  });

  it('opens a tool for a short command, but not for a description that mentions one in passing', () => {
    const command = describeAs('remove background');
    expect(command.kind === 'intent' && command.intent.view).toBe('cutout');
    const voice = describeAs('voiceover: Welcome to my channel, today we cook pasta from scratch together');
    expect(voice.kind === 'intent' && voice.intent.view).toBe('voice');
    expect(describeAs('A friendly explainer about volcanoes with big bold captions for kids')).toMatchObject({ view: 'faceless', brief: true });
  });

  it('researches a topic in ideas mode', () => {
    expect(routeHomePrompt({ mode: 'ideas', makeAs: 'faceless', text: 'home workouts', hasFile: false })).toEqual({ kind: 'tool', view: 'trends', text: 'home workouts' });
    expect(routeHomePrompt({ mode: 'ideas', makeAs: 'faceless', text: "what's trending in budget travel", hasFile: false })).toEqual({ kind: 'tool', view: 'trends', text: 'budget travel' });
  });

  it('asks for words when the box is empty, and keeps the old clip-mode message', () => {
    expect(describeAs('  ')).toMatchObject({ kind: 'error' });
    expect(routeHomePrompt({ mode: 'clip', makeAs: 'faceless', text: 'a podcast about cooking', hasFile: false })).toMatchObject({ kind: 'error' });
    const clipCommand = routeHomePrompt({ mode: 'clip', makeAs: 'faceless', text: 'add captions to my clip', hasFile: false });
    expect(clipCommand.kind === 'intent' && clipCommand.intent.tab).toBe('captions');
  });
});
