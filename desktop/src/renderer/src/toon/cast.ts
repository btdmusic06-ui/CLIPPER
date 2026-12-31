import type { CastMember } from './actor';

/** The recurring cast. A film keeps its own copy, so edits never change another film. */
export const CAST: Record<string, CastMember> = {
  milo: { id: 'milo', name: 'Milo', skin: '#fff4e2', hair: 'swoop', hairColor: '#4547a8', jacket: '#1fa39a', trim: '#ffd166', shoes: '#e8503a', scarf: '#f2a51f', glasses: false },
  bea: { id: 'bea', name: 'Bea', skin: '#ffe9d2', hair: 'bun', hairColor: '#c2402f', jacket: '#7a4fc0', trim: '#ffb3c7', shoes: '#2d6cdf', scarf: null, glasses: true },
  otto: { id: 'otto', name: 'Otto', skin: '#f3c79e', hair: 'curly', hairColor: '#3a2524', jacket: '#d94f45', trim: '#ffe3a3', shoes: '#2f8f6b', scarf: null, glasses: false },
  juno: { id: 'juno', name: 'Juno', skin: '#c98d62', hair: 'cap', hairColor: '#f0b429', jacket: '#2c6fbd', trim: '#ffffff', shoes: '#f0b429', scarf: '#e8503a', glasses: false },
};

/** Grounded, film-graded wardrobe and natural hair/skin palettes for the Cinematic 3D look. */
export const CINEMA_CAST: Record<string, CastMember> = {
  otto: { id: 'otto', name: 'Otto', skin: '#d8a67e', hair: 'curly', hairColor: '#231916', jacket: '#2c3645', trim: '#cbb697', shoes: '#2b201b', scarf: null, glasses: false },
  juno: { id: 'juno', name: 'Juno', skin: '#b87c53', hair: 'cap', hairColor: '#3d4654', jacket: '#243a56', trim: '#e2d7c5', shoes: '#563726', scarf: '#9f4736', glasses: false },
  bea: { id: 'bea', name: 'Bea', skin: '#e8cbb4', hair: 'bun', hairColor: '#56291f', jacket: '#4d2c3c', trim: '#d7c2ae', shoes: '#25242b', scarf: null, glasses: true },
  milo: { id: 'milo', name: 'Milo', skin: '#e6c3a8', hair: 'swoop', hairColor: '#2d211b', jacket: '#234a48', trim: '#c79a5b', shoes: '#362924', scarf: '#a67b48', glasses: false },
};

/** Upgrades stock toy-cartoon palette entries to cinema-graded natural colors while preserving custom edits. */
export function cinemaMember(member: CastMember): CastMember {
  const cartoon = CAST[member.id];
  const graded = CINEMA_CAST[member.id];
  if (!cartoon || !graded) return member;
  return {
    ...member,
    skin: member.skin === cartoon.skin ? graded.skin : member.skin,
    hairColor: member.hairColor === cartoon.hairColor ? graded.hairColor : member.hairColor,
    jacket: member.jacket === cartoon.jacket ? graded.jacket : member.jacket,
    trim: member.trim === cartoon.trim ? graded.trim : member.trim,
    shoes: member.shoes === cartoon.shoes ? graded.shoes : member.shoes,
    scarf: member.scarf === cartoon.scarf ? graded.scarf : member.scarf,
  };
}
