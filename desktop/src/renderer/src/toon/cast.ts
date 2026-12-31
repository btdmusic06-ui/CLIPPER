import type { CastMember } from './actor';

/** The recurring cast. A film keeps its own copy, so edits never change another film. */
export const CAST: Record<string, CastMember> = {
  milo: { id: 'milo', name: 'Milo', skin: '#fff4e2', hair: 'swoop', hairColor: '#4547a8', jacket: '#1fa39a', trim: '#ffd166', shoes: '#e8503a', scarf: '#f2a51f', glasses: false },
  bea: { id: 'bea', name: 'Bea', skin: '#ffe9d2', hair: 'bun', hairColor: '#c2402f', jacket: '#7a4fc0', trim: '#ffb3c7', shoes: '#2d6cdf', scarf: null, glasses: true },
  otto: { id: 'otto', name: 'Otto', skin: '#f3c79e', hair: 'curly', hairColor: '#3a2524', jacket: '#d94f45', trim: '#ffe3a3', shoes: '#2f8f6b', scarf: null, glasses: false },
  juno: { id: 'juno', name: 'Juno', skin: '#c98d62', hair: 'cap', hairColor: '#f0b429', jacket: '#2c6fbd', trim: '#ffffff', shoes: '#f0b429', scarf: '#e8503a', glasses: false },
};
