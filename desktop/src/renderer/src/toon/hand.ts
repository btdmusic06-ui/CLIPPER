import * as T from 'three';
import { mix, wobble } from './look';
import type { MoveName } from './moves';
import { FINGERS, fingerDir, handShape } from './parts';

/** How a hand is held. Curls go from 0, straight, to 1, closed. */
export interface Grip {
  index: number;
  rest: number;
  thumb: number;
  /** Turns the palm around the forearm. */
  twist: number;
  /** Bends the wrist toward the palm. */
  flex: number;
}
const grip = (index: number, rest: number, thumb = 0.2, twist = 0, flex = 0): Grip => ({ index, rest, thumb, twist, flex });
export const GRIPS = {
  relaxed: grip(0.3, 0.42, 0.25, 0, 0.08),
  open: grip(0.02, 0.06, -0.25, 0, -0.18),
  offer: grip(0.12, 0.2, -0.2, 0.9, -0.25),
  fist: grip(0.95, 1, 0.75),
  point: grip(0, 1, 0.7),
  hold: grip(0.72, 0.78, 0.55),
  chin: grip(0.45, 0.85, -0.1, 0.4, 0.2),
} as const;
export type GripName = keyof typeof GRIPS;

const HOW: Partial<Record<MoveName, readonly [left: GripName, right: GripName]>> = {
  talk: ['offer', 'offer'], present: ['offer', 'offer'], shrug: ['offer', 'offer'], wave: ['relaxed', 'open'], cheer: ['open', 'open'],
  panic: ['open', 'open'], startle: ['open', 'open'], fall: ['open', 'open'], leap: ['open', 'open'], lift: ['offer', 'offer'], creep: ['open', 'open'],
  run: ['fist', 'fist'], point: ['relaxed', 'point'], proud: ['fist', 'fist'], scared: ['fist', 'fist'], carry: ['hold', 'relaxed'],
  drop: ['relaxed', 'open'], think: ['relaxed', 'chin'], crank: ['relaxed', 'hold'], reach: ['open', 'relaxed'],
};
export const gripFor = (move: MoveName, side: 0 | 1): GripName => HOW[move]?.[side] ?? 'relaxed';

/** A hand with a palm, three fingers and a thumb that all bend. */
export class Hand {
  private readonly bones: T.Bone[] = [];
  private readonly wrist = new T.Group();
  private readonly now: Grip = { ...GRIPS.relaxed };

  constructor(parent: T.Group, private readonly side: 1 | -1, material: T.Material) {
    const palm = new T.Bone();
    this.bones.push(palm);
    for (const f of FINGERS) {
      const base = new T.Bone();
      base.position.set(f.at[0] * side, f.at[1], f.at[2]);
      const tip = new T.Bone();
      tip.position.copy(fingerDir(f, side)).multiplyScalar(f.long);
      base.add(tip);
      palm.add(base);
      this.bones.push(base, tip);
    }
    const skin = new T.SkinnedMesh(handShape(side), material);
    skin.castShadow = skin.receiveShadow = true;
    skin.frustumCulled = false;
    this.wrist.scale.setScalar(1.28);
    this.wrist.add(palm, skin);
    this.wrist.updateMatrixWorld(true);
    skin.bind(new T.Skeleton(this.bones));
    parent.add(this.wrist);
  }

  step(dt: number, name: GripName, time: number, seed: number): void {
    const want: Grip = GRIPS[name];
    const k = 1 - Math.exp(-dt * 13);
    for (const key of Object.keys(want) as Array<keyof Grip>) this.now[key] = mix(this.now[key], want[key], k);
    const { index, rest, thumb, twist, flex } = this.now;
    const s = this.side;
    this.wrist.rotation.set(0, s * twist * 1.3, -s * flex, 'YXZ');
    for (let i = 0; i < FINGERS.length; i += 1) {
      // Fingers never move quite together.
      const own = 0.05 * wobble(time * 0.9 + i * 0.4, seed + i);
      const curl = (i === 3 ? thumb : i === 0 ? index : rest * (1 + i * 0.04)) + own;
      const base = this.bones[1 + i * 2]!;
      const tip = this.bones[2 + i * 2]!;
      if (i === 3) {
        base.rotation.set(0, -s * curl * 0.9, -s * curl * 0.35);
        tip.rotation.set(0, -s * curl * 0.8, 0);
      } else {
        base.rotation.set((1 - i) * 0.09 * Math.max(0, 0.6 - curl), 0, -s * curl * 1.35);
        tip.rotation.z = -s * curl * 1.6;
      }
    }
  }
}
