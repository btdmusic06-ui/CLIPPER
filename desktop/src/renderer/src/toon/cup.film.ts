import { CAST } from './cast';
import type { EventSpec, Film, FilmScene, Role } from './film';

/** Where the coin lands, just inside the jar's neck. */
const JAR = [0.02, 0.97, 0.12] as const;
/** The cafe table with the savings jar on it. */
const table = (coins: number): EventSpec[] => [
  { at: 0, type: 'stand', name: 'table', value: 0.86, place: [0.02, 0.6, 0.12] },
  { at: 0, type: 'stand', name: 'jar', value: 0.62, place: [0.02, 0.795, 0.12] },
  { at: 0, type: 'fill', name: 'jar', value: coins },
];
const juno = (role: Partial<Role>): Role => ({ id: 'juno', at: [-0.74, 0], face: 0.62, move: 'stand', mood: 'calm', ...role });
const otto = (role: Partial<Role>): Role => ({ id: 'otto', at: [0.76, 0], face: -0.62, move: 'stand', mood: 'calm', ...role });
const base = { place: 'city', light: 'day' } as const satisfies Partial<FilmScene>;

/** "The 5 Dollar Cup": the built-in conversation between two friends. */
export const CUP_FILM: Film = {
  version: 1,
  id: 'five-dollar-cup',
  title: 'The 5 Dollar Cup',
  aspect: '9:16',
  look: 'cartoon',
  cast: [
    { ...CAST.juno!, voice: { id: 'en-US-EmmaMultilingualNeural', rate: 6, pitch: 4 } },
    { ...CAST.otto!, voice: { id: 'en-US-BrianMultilingualNeural', rate: 4, pitch: 0 } },
  ],
  voice: { id: 'en-US-BrianMultilingualNeural', rate: 4, pitch: 0 },
  music: 'bright',
  captions: { style: 'pop', color: '#ffd23e' },
  scenes: [
    {
      ...base, id: 'ask', line: 'Otto, why are you staring at that coffee?', lead: 0.7,
      title: { text: 'The 5 Dollar\nCup', at: 'w0', y: 0.13, color: '#ffd23e' },
      shot: { from: [0.3, 1.2, 2.5], to: [0.24, 1.25, 2.85], look: [0.62, 1.16, 0.1], fov: 38, blur: 0.8 },
      then: { at: 'w0-0.1', shot: { from: [-0.5, 1.6, 6.9], to: [-0.2, 1.5, 6.4], look: [0, 1.16, 0], fov: 37 } },
      events: [...table(5), { at: 0, type: 'prop', name: 'cup', by: 'otto' }],
      cast: [juno({ speaks: true, mood: 'thinking', cues: [{ at: 0, look: [0.8, 1.4, 0] }, { at: 'w1', move: 'point' }, { at: 'w4', move: 'shrug', mood: 'worried' }] }),
        otto({ move: 'hold', mood: 'worried', cues: [{ at: 0, look: [0.4, 0.8, 0.4] }, { at: 'w5', mood: 'sad' }, { at: 'end-0.4', look: [-0.8, 1.45, 0], mood: 'worried' }] })],
    },
    {
      ...base, id: 'price', line: 'This cup costs me five dollars. Every single day.', cut: 'cut', pause: 0.5,
      shot: { from: [-0.42, 1.0, 2.75], to: [-0.2, 1.08, 2.35], look: [0.0, 1.22, 0], fov: 37, follow: true },
      events: [...table(5), { at: 0, type: 'prop', name: 'cup', by: 'otto' }],
      cast: [otto({ speaks: true, face: -0.4, move: 'hold', mood: 'worried', cues: [{ at: 0, look: [0.4, 0.9, 0.6] }, { at: 'w3', look: [-0.8, 1.45, 0.2], mood: 'angry' }, { at: 'w6', look: null, mood: 'sad' }, { at: 'w8+0.2', move: 'sip', mood: 'smug' }] }),
        juno({ cues: [{ at: 0, look: [0.8, 1.4, 0] }] })],
    },
    {
      ...base, id: 'relax', line: 'That is only five dollars. Relax.', cut: 'cut', pause: 0.45,
      shot: { from: [1.5, 1.52, 1.9], to: [1.25, 1.48, 1.7], look: [0.02, 1.34, 0], fov: 38, follow: true, blur: 0.9 },
      events: table(5),
      cast: [juno({ speaks: true, move: 'talk', mood: 'happy', cues: [{ at: 0, look: [0.8, 1.42, 0] }, { at: 'w3', move: 'shrug', mood: 'smug' }, { at: 'w5', move: 'proud', mood: 'joy' }] }),
        otto({ mood: 'worried', cues: [{ at: 0, look: [-0.8, 1.45, 0] }] })],
    },
    {
      ...base, id: 'numbers', line: 'That is what I thought. Then I did the numbers.', cut: 'dissolve', pause: 0.4,
      shot: { from: [-1.35, 1.5, 2.1], to: [-0.95, 1.46, 1.9], look: [-0.02, 1.3, 0], fov: 38, follow: true, blur: 0.8 },
      events: [...table(5), { at: 'w5', type: 'prop', name: 'phone', by: 'otto' }],
      cast: [otto({ speaks: true, move: 'talk', mood: 'smug', cues: [{ at: 0, look: [-0.8, 1.45, 0] }, { at: 'w3', move: 'shrug' }, { at: 'w5', move: 'hold', mood: 'thinking', look: [0.45, 1.0, 0.5] }, { at: 'w9', mood: 'shock' }] }),
        juno({ mood: 'happy', cues: [{ at: 0, look: [0.8, 1.42, 0] }, { at: 'w5', move: 'think', mood: 'thinking' }] })],
    },
    {
      ...base, id: 'year', line: 'Five dollars a day is over eighteen hundred dollars a year!', cut: 'zoom', pause: 0.8,
      title: { text: '$1,825\na year', at: 'w6', y: 0.12, color: '#7be07b' },
      shot: { from: [0.5, 0.42, 5.5], to: [0.1, 0.5, 6.1], look: [0, 1.28, 0], fov: 42, blur: 0.4 },
      events: [...table(5), { at: 0, type: 'prop', name: 'phone', by: 'otto' }, { at: 'w6', type: 'burst', name: 'coins', value: 1.15 }, { at: 'w6+0.7', type: 'shake', value: 0.6 }],
      cast: [otto({ speaks: true, face: -0.3, move: 'hold', mood: 'worried', cues: [{ at: 0, look: [-0.8, 1.45, 0.4] }, { at: 'w3', look: null, mood: 'determined' }, { at: 'w6', mood: 'shock', move: 'startle', look: [0.2, 3, 1] }, { at: 'end-0.7', move: 'hold', mood: 'worried' }] }),
        juno({ face: 0.35, mood: 'happy', cues: [{ at: 0, look: [0.8, 1.42, 0] }, { at: 'w6+0.3', move: 'startle', mood: 'shock', look: [-0.2, 3, 1] }] })],
    },
    {
      ...base, id: 'holiday', line: 'What?! That is a holiday. I have been drinking my holiday!', cut: 'whip', pause: 0.6,
      shot: { from: [0.62, 1.3, 2.7], to: [0.3, 1.36, 2.15], look: [0, 1.24, 0], fov: 38, follow: true, shake: 0.4 },
      events: [...table(5), { at: 'w5-0.1', type: 'prop', name: 'cup', by: 'juno' }],
      cast: [juno({ speaks: true, face: 0.3, move: 'startle', mood: 'shock', cues: [{ at: 0, look: [0.8, 1.42, 0.4] }, { at: 'w1', move: 'talk', mood: 'worried' }, { at: 'w5-0.1', move: 'hold', mood: 'shock', look: [-0.9, 1.05, 0.6] }, { at: 'w9', mood: 'sad', look: null }] }),
        otto({ mood: 'smug', cues: [{ at: 0, look: [-0.8, 1.45, 0] }] })],
    },
    {
      ...base, id: 'rule', line: 'So I made one rule. Coffee shop on Fridays. Home-made the rest of the week.', cut: 'dissolve', pause: 0.45,
      shot: { from: [-0.5, 1.35, 3.1], to: [0.35, 1.42, 2.8], look: [0, 1.18, 0], fov: 38, follow: true },
      then: { at: 'w9', shot: { from: [0.4, 1.62, 6.8], to: [0.15, 1.55, 6.4], look: [0, 1.12, 0], fov: 37 } },
      events: [...table(5), { at: 'w8-0.2', type: 'prop', name: 'cup', by: 'otto' }],
      cast: [otto({ speaks: true, face: -0.3, move: 'talk', mood: 'determined', cues: [{ at: 0, look: null }, { at: 'w3', move: 'point', mood: 'smug' }, { at: 'w5', move: 'talk', mood: 'happy', look: [-0.8, 1.45, 0] }, { at: 'w8-0.2', move: 'hold' }, { at: 'w10', move: 'sip', mood: 'joy' }] }),
        juno({ mood: 'thinking', cues: [{ at: 0, look: [0.8, 1.42, 0] }, { at: 'w9', move: 'think' }] })],
    },
    {
      ...base, id: 'save', line: 'And the money you save?', cut: 'cut', lead: 0.3, pause: 0.6,
      shot: { from: [1.35, 1.45, 1.75], to: [1.1, 1.42, 1.5], look: [0.03, 1.33, 0], fov: 38, follow: true, blur: 0.9 },
      events: table(5),
      cast: [juno({ speaks: true, move: 'think', mood: 'thinking', cues: [{ at: 0, look: [0.8, 1.42, 0] }, { at: 'w2', move: 'shrug', mood: 'awe' }, { at: 'end-0.5', look: [0.05, 0.85, 0.15] }] }),
        otto({ mood: 'smug', cues: [{ at: 0, look: [-0.8, 1.45, 0] }] })],
    },
    {
      ...base, id: 'jar', line: 'It goes in a jar, every morning, before I can spend it.', cut: 'cut', pause: 0.6,
      shot: { from: [-0.3, 1.32, 3.5], to: [-0.1, 1.24, 3.1], look: [0.46, 1.14, 0], lookTo: [0.46, 1.1, 0.05], fov: 40, blur: 0.5, until: 'w5' },
      then: { at: 'w7', shot: { from: [-0.9, 1.5, 3.4], to: [-0.6, 1.45, 3.1], look: [0.35, 1.18, 0], fov: 38 } },
      events: [...table(5), { at: 0, type: 'prop', name: 'coin', by: 'otto' }, { at: 'w4+0.1', type: 'toss', name: 'coin', value: 0.42, place: JAR, by: 'otto' }, { at: 'w4+0.52', type: 'fill', name: 'jar', value: 7 }, { at: 'w6+0.4', type: 'fill', name: 'jar', value: 13 }, { at: 'w8', type: 'fill', name: 'jar', value: 22 }],
      cast: [otto({ speaks: true, move: 'hold', mood: 'happy', cues: [{ at: 0, look: [0.3, 1.0, 0.3] }, { at: 'w4-0.35', move: 'drop', look: JAR }, { at: 'w6', move: 'talk', mood: 'smug', look: [-0.8, 1.45, 0] }, { at: 'w9', move: 'proud', look: null }] }),
        juno({ mood: 'awe', cues: [{ at: 0, look: JAR }, { at: 'w6', mood: 'joy', move: 'cheer' }, { at: 'w8', move: 'stand', mood: 'happy' }] })],
    },
    {
      ...base, id: 'friday', line: 'Small habits get big when you repeat them. See you on Friday!', cut: 'dissolve', pause: 1.2, light: 'sunset',
      shot: { from: [0.6, 1.35, 6.0], to: [0.15, 1.55, 6.8], look: [0, 1.12, 0], fov: 38 },
      events: [...table(38), { at: 'w8', type: 'burst', name: 'confetti' }],
      cast: [juno({ speaks: true, face: 0.3, move: 'present', mood: 'happy', cues: [{ at: 0, look: JAR }, { at: 'w3', move: 'talk', look: null }, { at: 'w8', move: 'wave', mood: 'joy' }] }),
        otto({ face: -0.3, mood: 'happy', cues: [{ at: 0, look: [-0.8, 1.45, 0] }, { at: 'w3', move: 'proud', mood: 'smug' }, { at: 'w8', move: 'wave', mood: 'joy', look: null }] })],
    },
  ],
};
