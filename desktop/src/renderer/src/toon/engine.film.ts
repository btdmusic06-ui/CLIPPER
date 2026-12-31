import { CAST } from './cast';
import type { Film, FilmScene } from './film';

const base = { place: 'engine', light: 'studio' } as const satisfies Partial<FilmScene>;

/** "Four Strokes": the built-in machine explainer. */
export const ENGINE_FILM: Film = {
  version: 1,
  id: 'four-strokes',
  title: 'How an Engine Works',
  aspect: '9:16',
  look: 'cartoon',
  cast: [CAST.bea!],
  voice: { id: 'en-US-AvaMultilingualNeural', rate: 6, pitch: 0 },
  music: 'bright',
  captions: { style: 'pop', color: '#ffd23e' },
  scenes: [
    {
      ...base, id: 'hook', line: 'At cruising speed, every cylinder in a petrol car does this twenty times a second.', tint: '#ffd9a0', lead: 0.3,
      title: { text: 'Inside an\nengine', until: 'w7', at: 0.1, y: 0.12, color: '#ff6b3d' },
      shot: { from: [1.9, 3.0, 11.2], to: [0.5, 2.75, 10.2], look: [-0.05, 1.95, 0], fov: 40, blur: 0 },
      then: { at: 'w7', shot: { from: [-0.9, 2.1, 8.3], to: [-0.6, 2.05, 7.7], look: [-0.3, 1.8, 0], fov: 40, blur: 0 } },
      events: [{ at: 0, type: 'turn', value: 1.7 }],
      cast: [{ id: 'bea', at: [-0.98, 1.95], face: 0.2, move: 'present', mood: 'happy', speaks: true, cues: [{ at: 'w5', move: 'talk' }, { at: 'w10', mood: 'awe', look: [0, 2.4, 0] }, { at: 'end-0.8', mood: 'smug', look: null }] }],
    },
    {
      ...base, id: 'slow', line: 'So let us slow it right down. It only takes four moves.', tint: '#bfe3df', cut: 'whip',
      shot: { from: [-0.5, 1.75, 6.9], to: [-0.6, 1.65, 6.1], look: [-0.55, 1.45, 0], fov: 38, blur: 0.35 },
      events: [{ at: 0, type: 'turn', value: 1.2 }, { at: 'w3', type: 'stroke', value: 4, place: [1.8, 0, 0] }],
      cast: [{ id: 'bea', at: [-0.75, 2.1], face: 0.05, move: 'talk', mood: 'happy', speaks: true, cues: [{ at: 'w7', move: 'present', mood: 'smug' }, { at: 'w10', move: 'proud' }] }],
    },
    {
      ...base, id: 'intake', line: 'One. Intake. The piston drops, this valve opens, and air and fuel rush in.', tint: '#a9d8f2', cut: 'zoom', pause: 0.5,
      title: { text: '1 Intake', at: 'w0', until: 'w7', y: 0.1, color: '#4cc3ff' },
      labels: [{ text: 'Intake valve', on: 'invalve', at: 'w5', color: '#4cc3ff', side: 'left' }, { text: 'Air + fuel', on: 'gas', at: 'w9', color: '#ffd23e' }],
      shot: { from: [-1.0, 3.5, 5.9], to: [-0.35, 3.05, 5.1], look: [-0.1, 2.65, 0], lookTo: [-0.05, 2.5, 0], fov: 42, blur: 0 },
      then: { at: 'w6', shot: { from: [-1.7, 3.7, 3.7], to: [-1.25, 3.5, 3.4], look: [-0.3, 2.95, 0], fov: 42, blur: 0 } },
      events: [{ at: 0, type: 'set', value: 0 }, { at: 'w2', type: 'stroke', value: 1, place: [3.4, 0, 0] }], cast: [],
    },
    {
      ...base, id: 'squeeze', line: 'Two. Compression. Both valves shut, and the mix is squeezed to a tenth of its size.', tint: '#f7dc8c', cut: 'cut', pause: 0.45,
      title: { text: '2 Squeeze', at: 'w0', until: 'w8', y: 0.1, color: '#ffb21f' },
      labels: [{ text: 'Valves closed', on: 'outvalve', at: 'w3', until: 'w8', color: '#ffb21f' }, { text: '10 to 1', on: 'gas', at: 'w12', color: '#ff6b3d', side: 'left' }],
      shot: { from: [0.9, 2.5, 5.4], to: [0.3, 3.0, 4.6], look: [0, 2.45, 0], lookTo: [0, 2.75, 0], fov: 42, blur: 0 },
      then: { at: 'w7', shot: { from: [-1.3, 3.3, 3.8], to: [-0.8, 3.2, 3.3], look: [0, 2.9, 0], fov: 42, blur: 0 } },
      events: [{ at: 0, type: 'set', value: 1 }, { at: 'w4', type: 'stroke', value: 1.93, place: [2.7, 0, 0] }], cast: [],
    },
    {
      ...base, id: 'power', line: 'Three. Power! A spark lights it, and the hot gas slams the piston down.', tint: '#ffab7d', cut: 'cut', pause: 0.5,
      title: { text: '3 Power', until: 'w7', at: 'w1', y: 0.1, color: '#ff4d2e' },
      labels: [{ text: 'Spark plug', on: 'spark', at: 'w2', until: 'w7', color: '#ffd23e' }, { text: 'Burning gas', on: 'gas', at: 'w8', color: '#ff6b3d', side: 'left' }],
      shot: { from: [0.35, 3.15, 4.0], to: [0.7, 2.75, 5.6], look: [0, 2.95, 0], lookTo: [0, 2.25, 0], fov: 42, blur: 0, shake: 0.3 },
      then: { at: 'w7', shot: { from: [-1.7, 2.0, 5.6], to: [-1.2, 1.8, 5.1], look: [0, 1.95, 0], fov: 44, blur: 0 } },
      events: [{ at: 0, type: 'set', value: 1.93 }, { at: 'w3+0.1', type: 'stroke', value: 3, place: [2.6, 0, 0] }, { at: 'w3+0.15', type: 'spark' }, { at: 'w3+0.2', type: 'shake', value: 1.3 }], cast: [],
    },
    {
      ...base, id: 'crank', line: 'That push spins the crankshaft, and that is what turns the wheels.', tint: '#d6c6f0', cut: 'whip',
      labels: [{ text: 'Crankshaft', on: 'crank', at: 'w3', color: '#b18cff' }],
      shot: { from: [1.7, 1.5, 4.6], to: [0.6, 1.25, 4.3], look: [0, 1.15, 0], fov: 42, blur: 0 },
      then: { at: 'w6', shot: { from: [-1.8, 1.7, 5.2], to: [-1.2, 1.6, 5.6], look: [0, 1.5, 0], fov: 42, blur: 0 } },
      events: [{ at: 0, type: 'set', value: 2.05 }, { at: 0.05, type: 'turn', value: 0.72 }], cast: [],
    },
    {
      ...base, id: 'exhaust', line: 'Four. Exhaust. The other valve opens, and the piston sweeps the burnt gas out.', tint: '#c9ccd4', cut: 'zoom', pause: 0.45,
      title: { text: '4 Exhaust', at: 'w0', until: 'w7', y: 0.1, color: '#ff8a5c' },
      labels: [{ text: 'Exhaust valve', on: 'outvalve', at: 'w3', color: '#ff8a5c' }, { text: 'Burnt gas', on: 'exhaust', at: 'w10', color: '#c9c3cc', side: 'left' }],
      shot: { from: [1.3, 3.3, 5.7], to: [0.45, 3.15, 5.1], look: [0.15, 2.65, 0], fov: 42, blur: 0 },
      then: { at: 'w6', shot: { from: [1.9, 3.7, 4.0], to: [1.5, 3.6, 3.6], look: [0.5, 3.0, 0], fov: 42, blur: 0 } },
      events: [{ at: 0, type: 'set', value: 3 }, { at: 'w2', type: 'stroke', value: 4, place: [3.5, 0, 0] }], cast: [],
    },
    {
      ...base, id: 'again', line: 'Four moves. Two turns. One bang. And then, it does it all again!', tint: '#ffd9a0', cut: 'flash', pause: 1.1,
      title: { text: 'Four strokes\none bang', at: 'w4', y: 0.12, color: '#ff6b3d' },
      shot: { from: [-0.5, 2.5, 9.2], to: [-0.9, 3.0, 11.2], look: [0.08, 1.95, 0], fov: 40, blur: 0 },
      then: { at: 'w6', shot: { from: [1.7, 2.0, 7.9], to: [1.1, 2.0, 8.5], look: [0.3, 1.85, 0], fov: 40, blur: 0 } },
      events: [{ at: 0, type: 'turn', value: 0.9 }, { at: 'w6', type: 'turn', value: 2 }],
      cast: [{ id: 'bea', at: [0.98, 1.95], face: -0.15, move: 'talk', mood: 'happy', speaks: true, cues: [{ at: 'w4', move: 'startle', mood: 'shock' }, { at: 'w6', move: 'talk', mood: 'happy' }, { at: 'end-1.3', move: 'cheer', mood: 'joy' }] }],
    },
  ],
};
