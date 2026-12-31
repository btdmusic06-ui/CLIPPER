import type { CastMember } from './actor';
import { CAST, cinemaMember } from './cast';
import type { Mood } from './face';
import { guessVoice, wordsOf, type Aspect, type CueSpec, type Cut, type EventSpec, type Film, type FilmScene, type Look, type PlaceName, type Role, type Shot, type ShotName } from './film';
import type { LightName } from './lights';
import type { MoveName } from './moves';
import { canHold, type PropName } from './props';

export const has = (text: string, words: string): boolean => new RegExp(`(?:^|[^\\p{L}])(?:${words})(?![\\p{L}])`, 'iu').test(text);

export const PLACES: ReadonlyArray<readonly [PlaceName, string]> = [
  ['engine', 'engines?|pistons?|cylinders?|crankshafts?|spark plugs?|exhaust|combustion|motors?|gearbox|turbines?|horsepower|torque|mechanical'],
  ['canyon', 'canyons?|bridges?|deserts?|cliffs?|mountains?|lighthouses?|adventure|cave|jungle|horizon|summit|peaks?|valleys?|ridge|trails?|expedition|wilderness|quest|ruins|tower|frontier'],
  ['city', 'city|cities|street|streets|town|shops?|stores?|office|traffic|cars?|bus|downtown|neighbou?rs?|boss|restaurant|market|school|caf[eé]|coffee|barista|startup|founder|workspace|desk|agency|metro|subway|skyline|rooftop|neon|commute|meeting|client|deadline|apartment|loft|urban|business|company|team'],
  ['meadow', 'farm|farmer|fields?|garden|village|forest|woods|trees?|flowers?|grass|park|countryside|hills?|windmill|nature|sheep|picnic|cottage|river|once upon|sky|clouds?|planet|earth|space|rockets?|solar|breeze|meadow|orchard|lake|spring|summer|sunlight|sunrise|outdoors?|outside'],
];
export const LIGHTS: ReadonlyArray<readonly [LightName, string]> = [
  ['night', 'nights?|midnight|dark|darkness|stars?|moon|asleep|dreams?|bedtime|shadows?'],
  ['dramatic', 'dramatic|noir|mystery|mysterious|thriller|tension|suspense|spotlight|thunder|storm'],
  ['dusk', 'dusk|evening|twilight|fading'],
  ['golden', 'gold(?:en)?|sunrise|dawn|golden hour|radiant|warmth|glow(?:ed|ing)?'],
  ['sunset', 'sunset|horizon|amber'],
  ['day', 'day|morning|noon|sunny|sunshine|afternoon|bright|clear'],
];
export const MOODS: ReadonlyArray<readonly [Mood, MoveName, string]> = [
  ['shock', 'startle', 'suddenly|crash(?:ed)?|boom|exploded|gone|stolen|what\\?!|oh no|screamed|gasped'],
  ['scared', 'scared', 'scared|afraid|terrified|fear|monster|ghost|danger|dangerous|trembled'],
  ['sad', 'sad', 'sad|cried|crying|tears|lonely|alone|lost|broke|broken|failed|miss(?:ed)?|sorry|gave up'],
  ['angry', 'talk', 'angry|furious|mad|hate[ds]?|shouted|yelled|unfair'],
  ['worried', 'think', 'worried|nervous|problem|trouble|risk|mistake|careful|stress(?:ed)?'],
  ['awe', 'lookup', 'amazing|incredible|wow|beautiful|magic(?:al)?|glow(?:ed|ing)?|wonder(?:ful)?|enormous|giant|gold(?:en)?|horizon|spark|watch'],
  ['joy', 'cheer', 'happy|won|win|yes!|celebrate[ds]?|laughed|finally|success|together|love[ds]?|best|hooray|perfect'],
  ['determined', 'talk', 'must|never give up|decided|ready|brave|promise[ds]?|start(?:ed)?|let.s go|work(?:ed)? hard|forward|step|begin(?:s|ning)?|build'],
  ['thinking', 'think', 'why|how|maybe|wonder(?:ed)?|thought|imagine|think|idea|question|guess|secret|quiet'],
  ['smug', 'proud', 'easy|simple|of course|trick|clever|smart|obviously'],
];
export const PROPS: ReadonlyArray<readonly [PropName, string]> = [
  ['battery', 'batter(?:y|ies)|charg(?:e|es|ed|er|ing)|recharge[ds]?'],
  ['panel', 'solar|panels?'],
  ['laptop', 'laptops?|computers?|websites?|software|code|coding|dashboard'],
  ['bottle', 'bottles?|shampoo|perfume|serum|lotion|sunscreen|cosmetics?'],
  ['headphones', 'headphones?|headsets?|earphones?|earbuds?|music|podcasts?|playlist'],
  ['bulb', 'ideas?|lights?|light ?bulbs?|electricity|inventions?|invented|brain|sparks?'],
  ['coin', 'money|coins?|dollars?|cash|savings?|save|price|cost|rich|pay|paid|budget|bank|profit'],
  ['clock', 'time|clock|hours?|minutes?|seconds?|late|deadline|wait(?:ed|ing)?|alarm'],
  ['book', 'books?|read(?:ing)?|learn(?:ed|ing)?|stud(?:y|ied)|stor(?:y|ies)|lessons?|history'],
  ['rocket', 'rockets?|space|launch(?:ed)?|astronauts?|fast(?:er)?|speed'],
  ['heart', 'hearts?|love[ds]?|kind(?:ness)?|blood|pulse|health(?:y)?'],
  ['phone', 'phones?|apps?|messages?|call(?:ed)?|texts?|screen|social media|online'],
  ['plant', 'plants?|grow(?:s|ing)?|grew|seeds?|leaf|leaves|photosynthesis|garden'],
  ['globe', 'world|earth|planet|countries|travel(?:ed|ling)?|global|climate|gravity'],
  ['gear', 'machines?|gears?|engineering|systems?|robots?|mechanism|process|works'],
  ['gift', 'gifts?|presents?|birthday|surprise[ds]?|box|package|delivery'],
  ['star', 'stars?|favou?rite|best|special|five.star|goal'],
  ['cup', 'coffee|tea|cup|mug|breakfast|drink'],
  ['key', 'keys?|locked|unlock(?:ed)?|secrets?|door|password'],
  ['chart', 'charts?|numbers?|percent|sales|business|results?|data|growth|statistics|stocks?'],
  ['house', 'house|home|rent|mortgage|roof'],
  ['sun', 'sun|sunlight|summer|heat|hot|warm'],
  ['moon', 'moon|sleep(?:ing)?|slept|night|bed|dreams?'],
  ['cloud', 'clouds?|rain(?:ed|y)?|storm|weather|water|oxygen|air'],
  ['magnet', 'magnets?|magnetic|attract(?:s|ed)?|pull(?:s|ed)?|force'],
  ['apple', 'apples?|food|fruit|hungry|eat(?:ing)?|ate|lunch|vitamins?'],
  ['trophy', 'troph(?:y|ies)|won|win(?:ner|ning)?|champion|victory|prize|first place'],
];
export const TINTS = ['#7cc6c0', '#f6b26b', '#8fa8e8', '#f39aa0', '#b9dd8a', '#c7a6ee'];
export const CINEMA_TINTS = ['#293545', '#34444c', '#3c3445', '#463b34', '#233442', '#323e39'];
export const find = <A extends readonly unknown[]>(table: ReadonlyArray<A>, text: string): A | undefined => table.find((row) => has(text, String(row[row.length - 1])));

/** Splits a script into lines short enough for one shot each. */
export function splitScript(script: string, most = 17): Array<{ who: string | null; line: string }> {
  const out: Array<{ who: string | null; line: string }> = [];
  for (const paragraph of script.replace(/\r/g, '').split(/\n+/)) {
    let text = paragraph.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const speaker = /^\*{0,2}(milo|bea|otto|juno|narrator)\*{0,2}\s*[:—-]\s*/i.exec(text);
    const who = speaker ? speaker[1]!.toLowerCase() : null;
    if (speaker) text = text.slice(speaker[0].length);
    const sentences = text.match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)/g)?.map((s) => s.trim()).filter((s) => wordsOf(s).length) ?? [];
    let held = '';
    const push = (line: string): void => {
      if (line) out.push({ who, line });
    };
    for (const sentence of sentences) {
      const count = wordsOf(sentence).length;
      if (count > most) {
        push(held);
        held = '';
        // Long sentences break at a comma near the middle, or between words.
        const words = sentence.split(' ');
        const parts = Math.ceil(words.length / most);
        let from = 0;
        for (let p = 1; p <= parts; p += 1) {
          let to = p === parts ? words.length : Math.round((words.length * p) / parts);
          if (p < parts) for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4]) if (/[,;:—]$/.test(words[to + d - 1] ?? '')) {
            to += d;
            break;
          }
          push(words.slice(from, to).join(' '));
          from = to;
        }
      } else if (held && wordsOf(held).length + count > 10) {
        push(held);
        held = sentence;
      } else held = held ? `${held} ${sentence}` : sentence;
    }
    push(held);
  }
  return out;
}

export type CameraStyle = 'cinematic' | 'dynamic' | 'intimate';
export interface PlanOptions {
  title?: string;
  aspect?: Aspect;
  look?: Look;
  /** Who tells the story when the script does not say. `'auto'` lets the director cast from the script. */
  host?: string;
  /** Uses one place for every scene instead of choosing from the words. */
  place?: PlaceName | 'auto';
  /** Uses one lighting mood for every scene instead of choosing a narrative lighting arc. */
  light?: LightName | 'auto';
  /** Camera pacing and lens style. */
  camera?: CameraStyle;
  voice?: Film['voice'];
}
export const VOICES: Record<string, Film['voice']> = {
  milo: { id: 'en-US-AndrewMultilingualNeural', rate: 4, pitch: 4 },
  bea: { id: 'en-US-AvaMultilingualNeural', rate: 6, pitch: 0 },
  otto: { id: 'en-US-BrianMultilingualNeural', rate: 2, pitch: 0 },
  juno: { id: 'en-US-EmmaMultilingualNeural', rate: 6, pitch: 4 },
};
export const pick = <V>(list: readonly V[], n: number): V => list[Math.abs(Math.floor(n)) % list.length]!;
export const newId = (): string => Math.random().toString(36).slice(2, 9).padEnd(7, '0');

/** Picks a rich living 3D environment from the whole script, avoiding sterile studio fallback unless requested. */
export function chooseHomePlace(whole: string, dialogue = false): PlaceName {
  const matched = find(PLACES, whole)?.[0];
  if (matched) return matched;
  if (has(whole, 'studio|stage|backdrop|minimal|whiteboard|showcase')) return 'studio';
  if (dialogue || has(whole, 'money|dollars?|phone|laptop|app|code|chart|cup|clock|work|friend|sales|brand')) return 'city';
  if (has(whole, 'dark|spark|fire|climb|brave|dream|future|bold|step|forward|gold|power|hero|light')) return 'canyon';
  return 'meadow';
}

/** Picks a grounded cinema lead when the user leaves casting on auto. */
export function chooseLead(whole: string, talk: readonly string[], host?: string): string {
  if (talk[0]) return talk[0];
  if (host && host !== 'auto' && CAST[host]) return host;
  // Honor explicit cast names mentioned in third-person narratives (e.g. "Milo was happy...").
  const mentioned = (['milo', 'bea', 'otto', 'juno'] as const).find((id) => has(whole, id));
  if (mentioned) return mentioned;
  if (has(whole, 'science|engine|data|code|software|study|book|idea|learn|solar|energy|power')) return 'bea';
  if (has(whole, 'adventure|canyon|journey|dream|horizon|spark|gold|stars?|explore|future')) return 'juno';
  return 'otto';
}

/** Two people in frame, seen from a slightly different side each time. */
export const twoShot = (x: number, z: number, n: number): FilmScene['shot'] => ({
  from: [x + pick([1.35, -1.35, 0.45], n), 1.58, z + 5.9],
  to: [x + pick([0.85, -0.85, 0.12], n), 1.5, z + 5.4],
  look: [x, 1.24, z], fov: 37, fovTo: 35, blur: 0.46,
});
/** Cuts between both people and whoever is speaking. `side` is where the speaker stands: -1 left, 1 right. */
const talkShot = (x: number, z: number, side: number, n: number): FilmScene['shot'] => pick<FilmScene['shot']>([
  twoShot(x, z, n),
  { from: [-side * 0.95, 1.54, 2.75], to: [-side * 0.8, 1.5, 2.38], look: [0, 1.38, 0], fov: 36, fovTo: 34, follow: true, blur: 0.86 },
  { from: [side * 0.25, 1.42, 3.3], to: [side * 0.05, 1.4, 2.9], look: [side * 0.06, 1.24, 0], fov: 36, follow: true, blur: 0.72 },
  { from: [x + side * 0.52, 0.48, z + 5.3], to: [x + side * 0.2, 0.54, z + 4.8], look: [x, 1.28, z], fov: 38, blur: 0.5 },
  { from: [-side * 0.78, 1.48, 2.55], to: [-side * 0.96, 1.5, 2.85], look: [0, 1.38, 0], fov: 36, follow: true, blur: 0.88 },
], n);
/** Moves in on the speaker, beside whoever they are talking to. */
const closeOn = (side: number, n: number): FilmScene['shot'] => pick<FilmScene['shot']>([
  { from: [-side * 0.82, 1.52, 2.65], to: [-side * 0.68, 1.5, 2.32], look: [0, 1.38, 0], fov: 35, fovTo: 33, follow: true, blur: 0.88 },
  { from: [side * 0.22, 1.38, 2.85], to: [side * 0.06, 1.4, 2.55], look: [side * 0.05, 1.3, 0], fov: 35, follow: true, blur: 0.85 },
], n);

/** Bespoke cinema-grade camera framings for solo storytelling, calibrated for both 9:16 and 16:9. */
function soloShot(mood: Mood, prop: boolean, index: number, camera: CameraStyle): Shot {
  if (prop) {
    return pick<Shot>([
      { from: [0.85, 1.48, 3.85], to: [0.55, 1.44, 3.3], look: [0.16, 1.22, 0], lookTo: [0.12, 1.26, 0], fov: 37, fovTo: 35, follow: true, blur: 0.74 },
      { from: [-0.72, 1.52, 3.65], to: [-0.45, 1.46, 3.15], look: [-0.08, 1.24, 0], lookTo: [0.05, 1.28, 0], fov: 36, fovTo: 34, follow: true, blur: 0.78 },
    ], index);
  }
  if (mood === 'shock' || mood === 'scared') {
    return { from: [0.52, 0.72, 3.4], to: [0.22, 0.82, 2.65], look: [0, 1.32, 0], fov: 40, fovTo: 35, follow: true, shake: 0.42, blur: 0.62 };
  }
  if (mood === 'sad' || mood === 'worried' || mood === 'thinking' || camera === 'intimate') {
    return pick<Shot>([
      { from: [0.42, 1.5, 2.65], to: [0.22, 1.48, 2.25], look: [0, 1.4, 0], fov: 35, fovTo: 33, follow: true, blur: 0.88 },
      { from: [-0.48, 1.48, 2.75], to: [-0.26, 1.47, 2.35], look: [0, 1.38, 0], fov: 35, fovTo: 33, follow: true, blur: 0.88 },
    ], index);
  }
  if (index === 0) {
    // Cinematic opening push-in establishing character + environment depth.
    return { from: [1.05, 1.56, 4.9], to: [0.55, 1.48, 3.9], look: [0, 1.22, 0], lookTo: [0, 1.3, 0], fov: 39, fovTo: 36, follow: true, blur: 0.52 };
  }
  if (mood === 'awe' || mood === 'determined' || camera === 'dynamic') {
    return pick<Shot>([
      { from: [0.78, 0.68, 3.85], to: [0.42, 0.92, 3.2], look: [0, 1.28, 0], fov: 40, fovTo: 37, follow: true, blur: 0.54 },
      { from: [-1.1, 1.54, 4.25], to: [-0.55, 1.48, 3.45], look: [0, 1.28, 0], fov: 38, fovTo: 35, follow: true, blur: 0.62 },
    ], index);
  }
  return pick<Shot>([
    { from: [0.75, 1.48, 3.6], to: [0.45, 1.44, 3.1], look: [0, 1.28, 0], fov: 36, fovTo: 34, follow: true, blur: 0.68 },
    { from: [-0.82, 1.52, 4.15], to: [-0.46, 1.46, 3.45], look: [0, 1.24, 0], fov: 38, fovTo: 36, follow: true, blur: 0.56 },
    { from: [0.46, 1.5, 2.55], to: [0.24, 1.48, 2.2], look: [0, 1.4, 0], fov: 35, fovTo: 33, follow: true, blur: 0.88 },
    { from: [0.88, 0.62, 3.7], to: [0.48, 0.78, 3.15], look: [0, 1.26, 0], fov: 39, fovTo: 36, follow: true, blur: 0.55 },
  ], index);
}

const NEXT: Partial<Record<ShotName, ShotName>> = { wide: 'medium', medium: 'close', close: 'medium', low: 'medium', side: 'medium' };

/** A second framing that suits a scene's first one, or null when the scene is already on the move. */
export function secondShot(scene: Pick<FilmScene, 'shot' | 'cast' | 'place'>, n: number): FilmScene['shot'] | null {
  const { shot, cast, place } = scene;
  const lead = cast[0];
  if (place === 'engine' || !lead || lead.cues?.some((c) => c.to)) return null;
  const other = cast[1];
  if (!other) {
    if (typeof shot === 'string') return NEXT[shot] ?? null;
    // Smooth cinema lens progression: wide/medium glides into an intimate portrait, close-up opens to medium.
    const z = Math.abs(shot.from[2]);
    if (z > 3.1) {
      const side = shot.from[0] >= 0 ? -1 : 1;
      return { from: [side * 0.44, 1.5, 2.48], to: [side * 0.24, 1.48, 2.18], look: [0, 1.38, 0], fov: 35, fovTo: 33, follow: true, blur: 0.88 };
    }
    const side = shot.from[0] >= 0 ? -1 : 1;
    return { from: [side * 0.86, 1.52, 3.85], to: [side * 0.58, 1.48, 3.4], look: [0, 1.24, 0], fov: 37, follow: true, blur: 0.58 };
  }
  const side = lead.at[0] < other.at[0] ? -1 : 1;
  return typeof shot !== 'string' && !shot.follow ? closeOn(side, n) : twoShot((lead.at[0] + other.at[0]) / 2, lead.at[1], n + 1);
}

const SMALL: Record<string, number> = Object.fromEntries('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').map((w, i) => [w, i + 1]));
const TENS: Record<string, number> = Object.fromEntries('twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').map((w, i) => [w, (i + 2) * 10]));
const SCALES: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9 };
/** Money, percentages and big numbers in a line, written the way they look on screen. */
export function figureOf(words: readonly string[]): { text: string; word: number; money: boolean; value: number } | null {
  const bare = words.map((w) => w.toLowerCase().replace(/^[("“']+|[).,;:!?…"”']+$/g, ''));
  let best: { text: string; word: number; money: boolean; value: number } | null = null;
  for (let i = 0; i < bare.length; i += 1) {
    let value = 0;
    let part = 0;
    let to = i;
    const digits = /^([$£€]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(%?)$/.exec(bare[i]!);
    if (digits) {
      value = Number(digits[2]!.replace(/,/g, '') + (digits[3] ?? ''));
      to = i + 1;
      if (SCALES[bare[to] ?? '']) value *= SCALES[bare[to++]!]!;
    } else {
      for (; to < bare.length; to += 1) {
        const [head, tail] = bare[to]!.split('-');
        const n = SMALL[head!] ?? TENS[head!];
        if (n !== undefined && (tail === undefined || SMALL[tail] !== undefined)) part += n + (tail ? SMALL[tail]! : 0);
        else if (bare[to] === 'hundred' && part) part *= 100;
        else if (SCALES[bare[to]!] && part) {
          value += part * SCALES[bare[to]!]!;
          part = 0;
        } else if (!(bare[to] === 'and' && to > i && /^(hundred|thousand|million)$/.test(bare[to - 1]!) && (SMALL[bare[to + 1] ?? ''] ?? TENS[bare[to + 1] ?? '']))) break;
      }
      value += part;
    }
    if (to === i || !value) continue;
    const unit = bare[to] ?? '';
    const sign = digits?.[1] || (/^dollars?$|^bucks?$/.test(unit) ? '$' : /^pounds?$/.test(unit) ? '£' : /^euros?$/.test(unit) ? '€' : '');
    const percent = digits?.[4] === '%' || /^percent$/.test(unit);
    // Years and small counts are not worth a big number.
    const year = Boolean(digits) && !sign && !percent && value >= 1500 && value < 2100 && !digits![2]!.includes(',');
    if ((sign || percent || (value >= 100 && !year)) && (!best || value > best.value)) best = { text: `${sign}${value.toLocaleString('en-US')}${percent ? '%' : ''}`, word: i, money: Boolean(sign), value };
    i = to - 1;
  }
  return best;
}
/** Shows an object: in the speaker's hand when it fits there, otherwise beside one person or above two. */
export function propEvent(cast: readonly Role[], name: PropName, word: number): EventSpec {
  const [a, b] = cast;
  const speaker = cast.find((c) => c.speaks) ?? a;
  if (speaker && canHold(name)) return { at: `w${word}`, type: 'prop', name, by: speaker.id };
  return { at: `w${word}`, type: 'prop', name, ...(a && b ? { value: 0.85, place: [(a.at[0] + b.at[0]) / 2, 2.2, Math.min(a.at[1], b.at[1])] as const } : {}) };
}

/** What the listener does about it, a moment after hearing it. */
const react = (mood: Mood, word: number, n: number): CueSpec => ({ at: `w${word}+0.25`, ...(({
  shock: { move: 'startle', mood: 'shock' }, scared: { move: 'scared', mood: 'scared' }, sad: { move: 'sad', mood: 'sad' }, joy: { move: 'cheer', mood: 'joy' }, awe: { move: 'lookup', mood: 'awe' }, thinking: { move: 'shrug', mood: 'thinking' },
} as Partial<Record<Mood, Pick<CueSpec, 'move' | 'mood'>>>)[mood] ?? pick([{ move: 'think', mood: 'thinking' }, { move: 'proud', mood: 'happy' }, { move: 'shrug', mood: 'worried' }] as const, n)) });

/** Chooses everything about one scene from its words. */
export function planScene(line: string, { id, index, who, partner, side = -1, place, light, last, look = 'cinema', camera = 'cinematic' }: { id: string; index: number; who: string; partner: string | null; side?: number; place: PlaceName; light: LightName; last: boolean; look?: Look; camera?: CameraStyle }): FilmScene {
  const words = wordsOf(line);
  const [mood, move] = find(MOODS, line) ?? (/!\s*$/.test(line) && has(line, '\\d[\\d,.]*|hundreds?|thousands?|millions?|billions?') ? (['shock', 'startle', ''] as const) : /!\s*$/.test(line) ? (['joy', 'cheer', ''] as const) : /\?\s*$/.test(line) ? (['thinking', 'shrug', ''] as const) : ([pick(['calm', 'happy', 'determined', 'happy'] as const, index), 'talk', ''] as const));
  // The first thing that is mentioned is the one to show.
  const named = PROPS.map((row) => ({ row, at: words.findIndex((w) => has(w, row[1])) })).filter((p) => p.at >= 0).sort((a, b) => a.at - b.at)[0];
  const prop = named?.row;
  const spoken = named?.at ?? 0;
  const walking = has(line, 'walk(?:s|ed|ing)?|went|travel(?:s|ed|ling)?|journey|wandered|left home|set off|step forward|steps? forward|move forward|stride') && place !== 'studio' && place !== 'engine';
  const running = has(line, 'ran|run(?:s|ning)?|chase[ds]?|escape[ds]?|hurr(?:y|ied)|rushed|sprint') && place !== 'studio' && place !== 'engine';
  const cues: CueSpec[] = [];
  const middle = Math.max(1, Math.floor(words.length / 2));
  // The canyon's near side is open ground; its bridge starts in the middle.
  const spot: readonly [number, number] = place === 'canyon' ? [0, 11.4] : place === 'engine' ? [-0.9, 2.2] : [0, 0];

  // Expressive gesture, mood-evolution & eye-gaze choreography so characters feel alive, not robotic.
  const stepGap = words.length < 8 ? 3 : 4;
  for (let w = words.length < 7 ? 2 : 3, n = move === 'talk' ? 0 : 1; w < words.length; w += stepGap, n += 1) {
    const nextMove = n % 2 ? 'talk' : pick(['present', 'point', 'shrug', 'proud'] as const, index + Math.floor(n / 2));
    const shiftMood: Mood | undefined = w >= middle && mood === 'thinking' ? 'awe' : w >= middle && mood === 'worried' ? 'determined' : undefined;
    cues.push({ at: `w${w}`, move: nextMove, ...(shiftMood ? { mood: shiftMood } : {}) });
  }
  if (prop && !walking && !running && place !== 'engine') {
    cues.push({ at: `w${spoken}`, look: [spot[0] + 0.38, 1.18, spot[1] + 0.55] });
    if (spoken + 2 < words.length) cues.push({ at: `w${spoken + 2}`, look: null });
  } else if ((mood === 'awe' || has(line, 'horizon|sky|stars?|gold|watch|sun|future')) && !walking && !running) {
    cues.push({ at: 0, look: [spot[0] + 1.3, 2.35, spot[1] - 4.5] });
    cues.push({ at: `w${middle}`, look: null, mood: 'awe' });
  }
  if (last) cues.push({ at: 'end-1.1', move: look === 'cinema' ? 'proud' : 'wave', mood: 'joy', look: null });

  const role: Role = { id: who, at: spot, face: prop ? 0.2 : pick([0.14, -0.12, 0.18, -0.06], index), move, mood, speaks: true, cues };
  if (walking || running) {
    const forward = has(line, 'step forward|steps? forward|move forward');
    if (forward) {
      role.at = [spot[0] - 0.15, spot[1] + 0.9];
      role.face = 0.08;
      role.move = 'walk';
      const settle = Math.min(words.length - 1, middle + 3);
      role.cues = [
        { at: 0, move: 'walk', to: [spot[0] + 0.1, spot[1] + 2.5], until: `w${middle}`, look: [spot[0] + 0.6, 1.8, spot[1] + 6] },
        { at: `w${middle}`, move: 'lookup', mood: 'awe', look: [spot[0] + 1.4, 2.5, spot[1] + 8] },
        ...(settle > middle ? [{ at: `w${settle}`, move: 'present' as const, mood: 'joy' as const, look: null }] : []),
        ...(last ? [{ at: 'end-0.9', move: 'proud' as const, mood: 'joy' as const, look: null }] : []),
      ];
    } else {
      role.at = [spot[0] - 1.8, spot[1] - 0.2];
      role.face = 1.05;
      role.move = running ? 'run' : 'walk';
      role.cues = [{ at: 0, move: role.move, to: [spot[0] + (running ? 6 : 1.4), spot[1] + (running ? 1.4 : 0.9)], until: 'end' }];
    }
  }
  const cast: Role[] = [role];
  if (partner && !walking && !running) {
    // Each person keeps their side for the whole conversation, looking naturally at each other.
    role.at = [spot[0] + side * 0.56, spot[1]];
    role.face = -side * 0.52;
    const otherX = spot[0] - side * 0.56;
    role.cues = [{ at: 0, look: [otherX, 1.44, spot[1]] }, ...(role.cues ?? []), { at: `w${Math.max(1, words.length - 2)}`, look: null }];
    cast.push({
      id: partner, at: [otherX, spot[1] - 0.03], face: side * 0.56, move: 'stand',
      mood: mood === 'sad' || mood === 'scared' || mood === 'shock' ? 'worried' : 'calm',
      cues: [{ at: 0, look: [role.at[0], 1.44, spot[1]] }, react(mood, middle, index)],
    });
  }

  const shot: ShotName | FilmScene['shot'] = walking || running
    ? { from: [2.1, 1.38, 3.6], to: [1.45, 1.28, 3.1], look: [0.15, 1.22, 0], fov: 39, fovTo: 36, follow: true, lines: running ? 0.7 : 0, blur: 0.48 }
    : place === 'engine'
      ? { from: [-0.6, 1.9, 7.6], to: [-0.4, 1.8, 6.9], look: [-0.3, 1.6, 0], fov: 40, blur: 0.2 }
      : cast.length > 1
        ? prop ? twoShot(spot[0], spot[1], index) : talkShot(spot[0], spot[1], side, index)
        : soloShot(mood, Boolean(prop), index, camera);

  const number = /^(?:(?:number|step|reason|tip|rule)\s+)?(one|two|three|four|five|six|seven|\d{1,2})\s*[.:,]/i.exec(line);
  const step = number ? ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 } as Record<string, number>)[number[1]!.toLowerCase()] ?? Number(number[1]) : 0;
  const long = guessVoice(line).seconds;
  const still = (walking && !has(line, 'step forward|steps? forward|move forward')) || running || place === 'engine';
  // Longer lines get a second framing, reached by smoothly moving the camera instead of cutting.
  const turnAt = Math.max(2, Math.round(words.length * (long > 4.2 ? 0.45 : 0.55)), prop ? spoken + 3 : 0);
  const forwardReveal = has(line, 'step forward|steps? forward|move forward') && walking
    ? { from: [-1.05, 1.45, 3.85] as const, to: [-0.45, 1.52, 3.05] as const, look: [0.1, 1.36, 0] as const, fov: 37, fovTo: 34, follow: true, blur: 0.72 }
    : null;
  const second = still || long < 2.1 || turnAt >= words.length ? null : (forwardReveal ?? secondShot({ shot, cast, place }, index));
  const figure = step || still ? null : figureOf(words);
  const party = has(line, 'birthday|won|win|celebrate[ds]?|hooray|trophy|champion|success');
  const tints = look === 'cinema' || look === 'stickman' ? CINEMA_TINTS : TINTS;
  const motivatedCut: Cut = index === 0
    ? 'cut'
    : step || mood === 'shock' || figure
      ? 'zoom'
      : mood === 'angry' || running
        ? 'whip'
        : cast.length > 1
          ? pick<Cut>(['dissolve', 'cut', 'dissolve', 'cut', 'dissolve'], index)
          : pick<Cut>(['dissolve', 'dissolve', 'cut', 'whip', 'dissolve'], index);

  return {
    id, line, place, light, shot, ...(second ? { then: { at: `w${turnAt}`, shot: second } } : {}), cast, tint: pick(tints, index),
    cut: motivatedCut,
    ...(index === 0 ? { lead: 0.3 } : {}),
    ...(last ? { pause: 1.1 } : {}),
    events: [
      ...(prop && place !== 'engine' && !walking && !running ? [propEvent(cast, prop[0], spoken)] : []),
      ...(figure?.money && figure.value >= 100 ? [{ at: `w${figure.word}+0.2`, type: 'burst', name: 'coins' }] : party && !still ? [{ at: `w${middle}`, type: 'burst', name: 'confetti' }] : []),
      ...(place === 'engine' ? [{ at: 0, type: 'turn', value: 0.8 }] : []),
      ...((light === 'night' || light === 'dramatic') && (place === 'meadow' || place === 'canyon') ? [{ at: 0, type: 'fireflies', value: 0.65 }] : []),
    ],
    title: step ? { text: String(step), at: 'w0', until: 1.6, y: 0.13, color: '#f5c451' } : figure ? { text: figure.text, at: `w${figure.word}`, y: 0.13, color: figure.money ? '#7be07b' : '#f5c451' } : null,
  };
}

/** Turns a script into a storyboard. The same script always gives the same film. */
export function planFilm(script: string, { title, aspect = '9:16', look = 'cinema', host = 'auto', place = 'auto', light: fixedLight = 'auto', camera = 'cinematic', voice }: PlanOptions = {}): Film {
  const lines = splitScript(script).slice(0, 40);
  if (!lines.length) throw new Error('Write a script first.');
  const talk = [...new Set(lines.map((l) => l.who).filter((w): w is string => Boolean(w && w !== 'narrator')))];
  const whole = lines.map((l) => l.line).join(' ');
  const lead = chooseLead(whole, talk, host);
  const home: PlaceName = place !== 'auto' ? place : chooseHomePlace(whole, talk.length > 1);
  const defaultOutdoorLight: LightName = home === 'canyon' ? 'sunset' : look === 'cinema' ? 'golden' : 'day';
  let light: LightName = fixedLight !== 'auto' ? fixedLight : home === 'engine' ? 'studio' : home === 'studio' ? (has(whole, 'dark|night|dramatic|spark|mystery') ? 'dramatic' : 'studio') : find(LIGHTS, lines[0]!.line)?.[0] ?? defaultOutdoorLight;
  let now = home;

  const scenes = lines.map(({ who, line }, index) => {
    if (place === 'auto') now = find(PLACES, line)?.[0] ?? now;
    const isLast = index === lines.length - 1;
    if (fixedLight !== 'auto') {
      light = fixedLight;
    } else if (now === 'engine') {
      light = 'studio';
    } else if (now === 'studio') {
      light = has(line, 'dark|night|dramatic|spark|mystery') ? 'dramatic' : 'studio';
    } else {
      const explicit = find(LIGHTS, line)?.[0];
      if (explicit) light = explicit;
      else if (isLast && lines.length > 1 && (light === 'day' || light === 'night' || light === 'dramatic') && has(line, 'gold|horizon|future|light|hope|win|happy|together|morning|clean|new')) light = 'golden';
      else if (light === 'studio') light = defaultOutdoorLight;
    }
    const speaker = who && who !== 'narrator' ? who : lead;
    // Two people talking share the frame.
    const other = who && talk.length > 1 ? talk.find((t) => t !== speaker) ?? null : null;
    return planScene(line, { id: `s${index + 1}`, index, who: speaker, partner: other, side: talk.indexOf(speaker) % 2 ? 1 : -1, place: now, light, last: isLast && lines.length > 2, look, camera });
  });

  // The same number is only news once, and a new place or lighting shift arrives with its own transition.
  const told = new Set<string>();
  scenes.forEach((s, i) => {
    if (s.title && /\d/.test(s.title.text)) {
      if (told.has(s.title.text)) s.title = null;
      else told.add(s.title.text);
    }
    const before = scenes[i - 1];
    if (before && before.place !== s.place) s.cut = look === 'cinema' ? 'dissolve' : 'iris';
    else if (before && before.light !== s.light) s.cut = 'fade';
  });
  const heading = (title ?? '').trim();
  if (heading) {
    const firstWords = wordsOf(scenes[0]!.line).length;
    scenes[0]!.title = { text: heading, at: 0.15, until: firstWords > 4 ? 'w4' : 2.0, y: 0.12, color: look === 'cinema' ? '#f5c451' : '#ffd23e' };
  }
  const cast: CastMember[] = [...new Set(scenes.flatMap((s) => s.cast.map((c) => c.id)))].map((id) => {
    const base = look === 'cinema' || look === 'stickman' ? cinemaMember(CAST[id]!) : CAST[id]!;
    return { ...base, ...(talk.length > 1 ? { voice: VOICES[id]! } : {}) };
  });
  const feeling = scenes.filter((s) => ['shock', 'scared', 'worried', 'angry'].includes(s.cast[0]!.mood)).length;
  return {
    version: 1, id: newId(), title: heading || wordsOf(lines[0]!.line).slice(0, 5).join(' '), aspect, look, cast,
    voice: voice ?? VOICES[lead] ?? VOICES.otto!,
    music: feeling > scenes.length * 0.4 ? 'tense' : home === 'studio' || home === 'engine' || home === 'city' ? 'bright' : 'hopeful',
    captions: { style: look === 'cartoon' || look === 'retro' ? 'pop' : 'clean', color: look === 'cinema' ? '#f5c451' : '#ffd23e' },
    scenes,
  };
}
