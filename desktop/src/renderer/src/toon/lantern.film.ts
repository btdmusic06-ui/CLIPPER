import { CAST } from './cast';
import type { Film } from './film';

const BACK = Math.PI;

/** "The Lantern Keeper": the built-in sample story. */
export const LANTERN: Film = {
  version: 1,
  id: 'lantern-keeper',
  title: 'The Lantern Keeper',
  aspect: '9:16',
  look: 'cartoon',
  cast: [CAST.milo!],
  voice: { id: 'en-US-AndrewMultilingualNeural', rate: 4, pitch: 4 },
  music: 'hopeful',
  captions: { style: 'pop', color: '#ffd23e' },
  scenes: [
    {
      id: 'tower', line: 'Every night, I light the tower on the far side of this canyon.', place: 'canyon', light: 'sunset', lead: 0.35,
      shot: { from: [0.42, 1.8, 16.9], to: [0.36, 1.55, 15.3], look: [0.34, 1.6, 9], fov: 38, blur: 0.3 },
      cast: [{ id: 'milo', at: [-0.32, 10.6], face: 0.12, move: 'carry', mood: 'happy', speaks: true, holds: 'lantern', cues: [
        { at: 'w4-0.1', move: 'point', turn: 2.2, look: [2.7, 7, -18] }, { at: 'w9', move: 'carry', turn: 0.15, look: null, mood: 'happy' }] }],
    },
    {
      id: 'easy', line: 'Easy job. Nice view. Tiny problem.', place: 'canyon', light: 'sunset', cut: 'dissolve', pause: 0.75,
      shot: { from: [0.75, 2.0, 14.5], to: [0.6, 2.1, 13.7], look: [0.06, 0.8, 9], fov: 42, blur: 0.4 },
      events: [{ at: 'w5', type: 'crack', place: [0, 0, 7.9] }, { at: 'w5+0.12', type: 'crack', place: [0, 0, 7.4] }, { at: 'w5+0.2', type: 'crack', place: [0, 0, 7.0] }, { at: 'w5', type: 'shake', value: 0.8 }],
      cast: [{ id: 'milo', at: [-0.24, 10.0], face: 0.35, move: 'carry', mood: 'smug', speaks: true, holds: 'lantern', cues: [
        { at: 'w2', move: 'present', mood: 'joy' }, { at: 'w4', move: 'carry', mood: 'smug' }, { at: 'w5+0.1', move: 'startle', mood: 'shock', look: [0, -1, 7] }, { at: 'end-0.75', turn: 2.4, move: 'scared', mood: 'worried' }] }],
    },
    {
      id: 'old', line: 'This bridge is older than my grandpa.', place: 'canyon', light: 'sunset', cut: 'whip', pause: 0.5,
      shot: { from: [0.72, -0.1, 4.7], to: [0.5, 0.1, 5.1], look: [-0.02, 0.88, 8.3], fov: 42, blur: 0.3 },
      events: [{ at: 0, type: 'sway', value: 0.05 }, { at: 'w3', type: 'crack', place: [0, 0, 5.9] }, { at: 'end-0.55', type: 'crack', place: [0, 0, 7.0] }, { at: 'end-0.55', type: 'shake', value: 0.7 }],
      cast: [{ id: 'milo', at: [0, 8.9], face: BACK - 0.35, move: 'creep', mood: 'worried', speaks: true, holds: 'lantern', cues: [
        { at: 0.1, to: [0, 8.35], until: 1.1 }, { at: 1.1, move: 'scared', look: [0.4, -1, 5.5] }, { at: 'end-0.5', move: 'startle', mood: 'shock' }] }],
    },
    {
      id: 'steps', line: 'So I take one step. Then two. Then...', place: 'canyon', light: 'sunset', cut: 'dissolve', pause: 0.85,
      shot: { from: [1.4, 1.0, -3.9], to: [0.85, 1.12, -3.2], look: [0, 1.02, 0], fov: 38, follow: true },
      events: [{ at: 0, type: 'sway', value: 0.035 }, { at: 'w4', type: 'dust', value: 0.5, place: [0, -0.7, 6.5] }, { at: 'end-0.8', type: 'crack', place: [0, 0, 6.6] }, { at: 'end-0.8', type: 'shake', value: 1 }],
      cast: [{ id: 'milo', at: [0, 7.6], face: BACK, move: 'creep', mood: 'determined', speaks: true, holds: 'lantern', cues: [
        { at: 0, to: [0, 5.4], until: 'end-0.95', look: [0, 0.3, 2] }, { at: 'w7', mood: 'worried', look: null }, { at: 'end-0.75', move: 'startle', mood: 'shock' }] }],
    },
    {
      id: 'run', line: 'Run! Run, run, run!', place: 'canyon', light: 'sunset', cut: 'zoom', lead: 0.1, pause: 0.55,
      shot: { from: [0.75, 0.55, -4.3], to: [-0.5, 0.75, -3.3], look: [0, 0.98, 0.3], fov: 50, follow: true, shake: 1.6, lines: 0.32, blur: 0.25 },
      events: [{ at: 0, type: 'collapse', value: 4.9, place: [0, 0, 6.7] }],
      cast: [{ id: 'milo', at: [0, 5.6], face: BACK, move: 'panic', mood: 'scared', speaks: true, holds: 'lantern', cues: [{ at: 0, to: [0, -5.6], until: 'end' }] }],
    },
    {
      id: 'jump', line: 'I made the jump. My light... did not.', place: 'canyon', light: 'sunset', lead: 0.3, pause: 0.8,
      shot: { from: [5.6, 1.7, -4.6], to: [4.2, 1.9, -5.2], look: [0, 1.25, -8.0], lookTo: [0.1, 0.25, -9.0], fov: 46, shake: 0.5, blur: 0.25, until: 1.9 },
      events: [{ at: 0, type: 'collapse', value: 7, place: [0, 0, -4.7] }, { at: 0.62, type: 'dropLantern', value: 1 }, { at: 1.18, type: 'dust', value: 1.2, place: [-0.5, 0.05, -9.75] }, { at: 1.18, type: 'shake', value: 0.9 }],
      cast: [{ id: 'milo', at: [0, -6.5], face: BACK, move: 'leap', mood: 'scared', speaks: true, holds: 'lantern', cues: [
        { at: 0.18, to: [-0.5, -9.75], until: 1.18, jump: 0.85, look: [0, 1, -14] }, { at: 1.18, move: 'land', mood: 'determined' }, { at: 'w4-0.35', move: 'startle', mood: 'shock', turn: 0.3, look: [0.6, -4, -6.6] }, { at: 'w5+0.2', move: 'sad', mood: 'sad', to: [-0.62, -9.4], until: 'end-0.6', turn: 0.15 }] }],
    },
    {
      id: 'dark', line: 'So I sat there. In the dark.', place: 'canyon', light: 'night', cut: 'fade', lead: 0.6, pause: 0.6,
      shot: { from: [1.5, 1.3, -4.0], to: [1.05, 1.0, -5.3], look: [0.05, 0.75, -9.2], fov: 40, blur: 0.4 },
      events: [{ at: 0, type: 'fallen' }],
      cast: [{ id: 'milo', at: [0, -9.12], face: 0.1, move: 'slump', mood: 'sad', speaks: true, cues: [
        { at: 0, look: [0.4, -3, -5] }, { at: 'w1+0.15', move: 'reach', mood: 'worried' }, { at: 'w4-0.2', move: 'slump', mood: 'sad' }] }],
    },
    {
      id: 'blink', line: 'And then, the dark... blinked back.', place: 'canyon', light: 'night', cut: 'dissolve', pause: 0.7,
      shot: { from: [0.75, 1.0, -6.75], to: [0.5, 0.98, -7.05], look: [0.06, 0.82, -9.1], fov: 40, blur: 0.8 },
      events: [{ at: 0, type: 'fallen' }, { at: 'w3', type: 'visitor', value: 1 }],
      cast: [{ id: 'milo', at: [0, -9.12], face: 0.1, move: 'slump', mood: 'sad', speaks: true, cues: [
        { at: 0, look: [0.4, -3, -5] }, { at: 'w4-0.1', move: 'sit', mood: 'worried', look: [0.6, 1.0, -8.2] }, { at: 'w4+0.45', mood: 'awe', move: 'reach' }] }],
    },
    {
      id: 'hundreds', line: 'One. Then ten. Then hundreds.', place: 'canyon', light: 'night', cut: 'dissolve', pause: 1.0,
      shot: { from: [1.3, 1.0, -5.4], to: [2.0, 1.75, -2.4], look: [0, 0.9, -9.2], lookTo: [0.4, 1.9, -10], fov: 42, blur: 0.3 },
      events: [{ at: 0, type: 'fallen' }, { at: 0, type: 'fireflies', value: 0.004 }, { at: 'w2', type: 'fireflies', value: 0.05 }, { at: 'w4', type: 'fireflies', value: 1 }],
      cast: [{ id: 'milo', at: [0, -9.12], face: 0.2, move: 'reach', mood: 'awe', speaks: true, cues: [{ at: 'w4', mood: 'joy', look: [0.6, 3, -7] }, { at: 'w4+0.35', move: 'sit' }] }],
    },
    {
      id: 'fill', line: 'They filled the tower, brighter than I ever could.', place: 'canyon', light: 'night', cut: 'whip', pause: 0.7,
      shot: { from: [-0.95, 0.7, -7.3], to: [-0.8, 0.75, -7.9], look: [0.45, 2.7, -14], lookTo: [0.85, 3.7, -16], fov: 52, blur: 0 },
      events: [{ at: 0, type: 'fallen' }, { at: 0, type: 'fireflies', value: 1 }, { at: 0.05, type: 'gather', value: 1, place: [2.7, 7.2, -18.5] }, { at: 'w3+0.2', type: 'tower', value: 1 }],
      cast: [{ id: 'milo', at: [-0.35, -11.2], face: BACK - 0.35, move: 'lookup', mood: 'awe', speaks: true, cues: [{ at: 0, look: [2.7, 7, -18.5] }, { at: 'w4', move: 'cheer', mood: 'joy' }, { at: 'w6+0.2', move: 'lookup' }] }],
    },
    {
      id: 'end', line: 'Some nights, you carry the light. Some nights, the light carries you.', place: 'canyon', light: 'night', cut: 'dissolve', pause: 1.3,
      shot: { from: [-0.25, 1.4, -4.9], to: [-0.1, 1.9, -1.6], look: [0.12, 1.95, -10.4], lookTo: [0.5, 2.45, -11], fov: 44, blur: 0.12 },
      events: [{ at: 0, type: 'fallen' }, { at: 0, type: 'fireflies', value: 1 }, { at: 0, type: 'towerNow', value: 1 }],
      cast: [{ id: 'milo', at: [-0.2, -10.3], face: 0.05, move: 'stand', mood: 'happy', speaks: true, cues: [
        { at: 'w2', move: 'talk' }, { at: 'w6', move: 'present', look: [1.4, 3.4, -8] }, { at: 'w9', mood: 'awe' }, { at: 'end-1.25', move: 'cheer', mood: 'joy', look: null }] }],
    },
  ],
};
