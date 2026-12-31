import * as T from 'three';
import { Actor, type ActorStyle, type CastMember } from './actor';
import { Canyon, Lantern } from './canyon';
import { EngineSet } from './engine';
import { CENTER, FPS, guessVoice, moment, timeFilm, type EventSpec, type Film, type FilmScene, type PlaceName, type Shot, type ShotName, type Timing, type Voice } from './film';
import { LIGHTS } from './lights';
import { clamp, mix, smooth, v3, wobble } from './look';
import { drawOverlay } from './overlay';
import type { Place } from './place';
import { isBurst, isProp, PROP_AT, Props, type PropName } from './props';
import { City, Meadow, StudioSet } from './sets';
import { Sky } from './sky';
import { PLAIN, Stage, type Finish } from './stage';

export const TICK = 1 / 60;
const DISSOLVE = 0.34;
export type PlaceMaker = () => Place;
const MAKERS: Partial<Record<PlaceName, PlaceMaker>> = { canyon: () => new Canyon(), engine: () => new EngineSet(), meadow: () => new Meadow(), city: () => new City(), studio: () => new StudioSet() };
export const addPlace = (name: PlaceName, make: PlaceMaker): void => void (MAKERS[name] = make);

/** Camera positions around a character at the origin facing +z. */
const SHOTS: Record<ShotName, Shot> = {
  wide: { from: [1.5, 1.7, 6.4], to: [1.1, 1.55, 5.6], look: [0, 1.05, 0], fov: 38, follow: true, blur: 0.35 },
  medium: { from: [0.75, 1.42, 3.7], to: [0.5, 1.38, 3.25], look: [0, 1.15, 0], fov: 36, follow: true, blur: 0.55 },
  close: { from: [0.42, 1.5, 2.25], to: [0.26, 1.48, 1.95], look: [0, 1.4, 0], fov: 35, follow: true, blur: 0.85 },
  low: { from: [0.9, 0.45, 3.5], to: [0.5, 0.5, 3.0], look: [0, 1.18, 0], fov: 40, follow: true, blur: 0.48 },
  side: { from: [3.6, 1.32, 1.6], to: [3.3, 1.32, 1.9], look: [0, 1.1, 0], fov: 36, follow: true, blur: 0.65 },
  orbit: { from: [2.7, 1.7, 3.0], to: [-1.7, 1.5, 3.6], look: [0, 1.12, 0], fov: 37, follow: true, blur: 0.5 },
  behind: { from: [1.1, 1.75, -3.6], to: [0.8, 1.65, -3.1], look: [0, 1.24, 2], fov: 40, follow: true, blur: 0.4 },
  present: { from: [0.75, 1.5, 5.2], to: [0.55, 1.46, 4.7], look: [0.4, 1.12, 0], fov: 38, follow: true, blur: 0.55 },
};
interface Timed {
  at: number;
  run: () => void;
}

/** Plays a storyboard. The same film and time always give the same picture. */
export class Movie {
  readonly stage: Stage;
  readonly output: HTMLCanvasElement;
  timings: Timing[] = [];
  private film!: Film;
  private voices: Readonly<Record<string, Voice>> = {};
  private readonly scene = new T.Scene();
  private readonly sky = new Sky();
  private readonly places = new Map<PlaceName, Place>();
  private readonly actors = new Map<string, Actor>();
  private readonly made = new Map<string, string>();
  private readonly lantern = new Lantern();
  private readonly props = new Props();
  private readonly pen: CanvasRenderingContext2D;
  private place: Place | null = null;
  private index = -1;
  private ticks = 0;
  private queue: Timed[] = [];
  private speaker: Actor | null = null;
  private holder: Actor | null = null;
  private jump: { actor: Actor; start: number; end: number; height: number } | null = null;
  private readonly eye = v3();
  private readonly aim = v3();
  private shot: Shot = SHOTS.medium;
  private shotEnd = 1;
  /** The second framing, and when the camera travels to it. */
  private then: { shot: Shot; named: boolean; at: number; over: number } | null = null;
  /** The end of the scene before, for dissolves. */
  private readonly ghost = document.createElement('canvas');
  private haunted = -1;
  private shake = 0;

  constructor(output: HTMLCanvasElement = document.createElement('canvas')) {
    this.output = output;
    this.stage = new Stage(document.createElement('canvas'));
    const pen = output.getContext('2d', { alpha: false });
    if (!pen) throw new Error('This browser could not start 2D drawing.');
    this.pen = pen;
    this.scene.add(this.sky.mesh, this.lantern.group, this.props.group);
  }

  load(film: Film, voices: Readonly<Record<string, Voice>>, width: number, height: number): void {
    this.film = film;
    this.voices = voices;
    this.timings = timeFilm(film, voices);
    if (this.output.width !== width || this.output.height !== height) {
      this.output.width = width;
      this.output.height = height;
    }
    this.index = -1;
    this.haunted = -1;
  }
  get seconds(): number {
    const last = this.timings[this.timings.length - 1];
    return last ? last.start + last.seconds : 0;
  }
  /** Which scene plays at a film time, and how far into it. */
  locate(time: number): { index: number; t: number } {
    let index = this.timings.length - 1;
    while (index > 0 && time < this.timings[index]!.start - 1e-6) index -= 1;
    return { index, t: clamp(time - (this.timings[index]?.start ?? 0), 0, (this.timings[index]?.seconds ?? 0) - 1 / FPS) };
  }

  private actor(member: CastMember, order: number, style: ActorStyle): Actor {
    const recipe = JSON.stringify([member, style]);
    const known = this.actors.get(member.id);
    if (known && this.made.get(member.id) === recipe) return known;
    if (known) {
      this.scene.remove(known.root, ...known.extras);
      known.dispose();
    }
    const actor = new Actor(member, order, style);
    this.actors.set(member.id, actor);
    this.made.set(member.id, recipe);
    this.scene.add(actor.root, ...actor.extras);
    return actor;
  }

  private open(index: number): void {
    const film = this.film;
    const spec = film.scenes[index]!;
    const timing = this.timings[index]!;
    let place = this.places.get(spec.place);
    if (!place) {
      const make = MAKERS[spec.place];
      if (!make) throw new Error(`There is no set called ${spec.place}.`);
      place = make();
      this.places.set(spec.place, place);
      this.scene.add(place.group);
    }
    for (const p of this.places.values()) p.group.visible = p === place;
    this.place = place;
    this.index = index;
    this.ticks = 0;
    this.jump = null;
    this.speaker = this.holder = null;
    this.queue = [];
    place.reset();
    this.props.reset();
    if ('tint' in place) (place as { tint: string }).tint = spec.tint ?? '#7cc6c0';
    for (const a of this.actors.values()) {
      a.root.visible = false;
      for (const extra of a.extras) extra.visible = false;
    }
    const activeLook = spec.look ?? film.look;
    const actorStyle: ActorStyle = activeLook === 'cinema' ? 'cinema' : activeLook === 'stickman' ? 'stickman' : 'cartoon';
    spec.cast.forEach((role) => {
      const order = film.cast.findIndex((c) => c.id === role.id);
      const actor = this.actor(film.cast[order]!, order, actorStyle);
      actor.root.visible = true;
      for (const extra of actor.extras) extra.visible = true;
      actor.reset(role.at[0], role.at[1], role.face, role.move, role.mood, (x, z) => place.ground(x, z));
      if (role.speaks) this.speaker = actor;
      if (role.holds === 'lantern') {
        this.holder = actor;
        actor.holding[0] = 'hold';
      }
      for (const cue of role.cues ?? []) {
        const at = moment(cue.at, timing, 0);
        const until = cue.to ? moment(cue.until, timing, at + 1.5) : undefined;
        this.queue.push({ at, run: () => {
          actor.play({ ...cue, at, until });
          if (cue.jump && until !== undefined) this.jump = { actor, start: at, end: until, height: cue.jump };
        } });
      }
    });
    // After the cast is in place, because some things start in someone's hand.
    for (const e of spec.events ?? []) {
      const at = moment(e.at, timing, 0);
      const run = (): void => (e.type === 'shake' ? void (this.shake = e.value ?? 1) : e.type === 'lantern' ? void (this.lantern.power = e.value ?? 1) : e.type === 'dropLantern' ? this.dropLantern(e.value ?? 1) : e.type === 'burst' ? this.burst(e.name ?? '', Math.max(0, at), e.value ?? 1, e.place ?? null) : e.type === 'prop' || e.type === 'stand' || e.type === 'hero' ? this.showProp(e, at) : e.type === 'toss' ? this.toss(e, at) : e.type === 'fill' ? this.props.fill(e.value ?? 0) : place.event(e.type, e.value ?? 1, e.place ?? null));
      if (at <= 0) run();
      else this.queue.push({ at, run });
    }
    this.queue.sort((a, b) => a.at - b.at);
    this.shot = typeof spec.shot === 'string' ? SHOTS[spec.shot] : spec.shot;
    this.shotEnd = moment(this.shot.until, timing, timing.seconds);
    this.shake = 0;
    this.then = null;
    if (spec.then) {
      const named = typeof spec.then.shot === 'string';
      const shot = typeof spec.then.shot === 'string' ? SHOTS[spec.then.shot] : spec.then.shot;
      const at = moment(spec.then.at, timing, timing.seconds / 2);
      const a = this.pose(this.shot, typeof spec.shot === 'string', 1);
      const b = this.pose(shot, named, 0);
      const turn = a.aim.clone().sub(a.eye).angleTo(b.aim.clone().sub(b.eye)) * T.MathUtils.RAD2DEG;
      // Never faster than about two degrees a frame, so the eye can follow.
      this.then = { shot, named, at, over: clamp((turn * 1.5) / 54, 0.7, 1.7) };
      this.shotEnd = Math.min(this.shotEnd, Math.max(0.3, at + this.then.over));
    }
    const holder = this.holder as Actor | null;
    this.lantern.group.visible = Boolean(holder || spec.lantern);
    this.lantern.power = spec.lantern?.power ?? 1;
    this.lantern.reset(spec.lantern?.at ? v3(...spec.lantern.at) : holder ? holder.grip('L') : v3());
    this.runQueue(0);
    this.frameCamera(0);
    // Cloth and hair settle before the scene opens.
    for (let i = 0; i < 40; i += 1) this.advanceActors(TICK, 0, true);
    for (const role of spec.cast) this.actors.get(role.id)!.settle();
  }
  /** Whoever holds an object: the person it names, or the speaker when that person has left. */
  private keeper(e: EventSpec): Actor | null {
    const { cast } = this.film.scenes[this.index]!;
    const role = cast.find((c) => c.id === e.by) ?? cast.find((c) => c.speaks) ?? cast[0];
    return (e.by && role && this.actors.get(role.id)) || null;
  }
  private toss(e: EventSpec, at: number): void {
    if (!isProp(e.name ?? '') || !e.place) return;
    this.props.toss(e.name as PropName, at, clamp(e.value ?? 0.5, 0.1, 3), e.place);
    const keeper = this.keeper(e);
    if (keeper) keeper.holding[1] = null;
  }
  private showProp(e: EventSpec, when: number): void {
    const name = e.name ?? '';
    if (!isProp(name)) return;
    // Things that are there from the start do not pop in.
    const time = when <= 0 && (e.by || e.type === 'stand') ? -2 : Math.max(0, when);
    const at = e.place;
    const keeper = e.type === 'prop' ? this.keeper(e) : null;
    const size = (e.value ?? 1) * (keeper && (this.film.scenes[this.index]!.look ?? this.film.look) !== 'cartoon' ? 0.72 : 1);
    if (keeper) keeper.holding[1] = 'hold';
    const lead = this.film.scenes[this.index]!.cast[0];
    this.props.show(name, time, size, at ?? [PROP_AT[0] + (lead?.at[0] ?? 0), PROP_AT[1], PROP_AT[2] + (lead?.at[1] ?? 0)], keeper ? () => keeper.held() : null, e.type === 'stand', e.type === 'hero');
  }
  private burst(name: string, time: number, size: number, at: readonly [number, number, number] | null): void {
    if (!isBurst(name)) return;
    const lead = this.film.scenes[this.index]!.cast[0];
    const [x, y, z] = at ?? [lead?.at[0] ?? 0, this.place!.ground(lead?.at[0] ?? 0, lead?.at[1] ?? 0), lead?.at[1] ?? 0];
    this.props.burst(name, time, size, [x, y, z]);
  }
  private dropLantern(kick: number): void {
    this.lantern.drop(0.9 * kick, 2.4 * kick, 0.5 * kick);
    if (this.holder) this.holder.holding[0] = null;
    this.holder = null;
  }
  private runQueue(time: number): void {
    while (this.queue.length && this.queue[0]!.at <= time + 1e-6) this.queue.shift()!.run();
  }
  private advanceActors(dt: number, time: number, still = false): void {
    const place = this.place!;
    const words = this.timings[this.index]!.words;
    for (const role of this.film.scenes[this.index]!.cast) {
      const actor = this.actors.get(role.id)!;
      if (this.jump?.actor === actor) {
        const k = clamp((time - this.jump.start) / (this.jump.end - this.jump.start));
        actor.lift = 4 * this.jump.height * k * (1 - k);
        if (k >= 1) this.jump = null;
      }
      actor.step(dt, (x, z) => place.ground(x, z), this.eye, !still && actor === this.speaker ? words : null, place.wind, still);
    }
  }
  private advance(): void {
    this.ticks += 1;
    const time = this.ticks * TICK;
    this.runQueue(time);
    this.advanceActors(TICK, time);
    const lead = this.actors.get(this.film.scenes[this.index]!.cast[0]?.id ?? '')?.position ?? this.aim;
    this.place!.step({ time, dt: TICK, lead, camera: this.stage.camera });
    this.lantern.step(TICK, this.holder ? this.holder.grip('L') : null);
    this.shake *= Math.exp(-TICK * 3.4);
    this.frameCamera(time);
  }
  /** Where the camera stands and points, `k` of the way through a move. */
  private pose(shot: Shot, named: boolean, k: number): { eye: T.Vector3; aim: T.Vector3; fov: number } {
    const spec = this.film.scenes[this.index]!;
    const lead = this.actors.get(spec.cast[0]?.id ?? '');
    const base = v3();
    let turn = 0;
    if (shot.follow && lead) {
      base.copy(lead.position);
      base.y -= lead.lift * 0.45;
      if (named) turn = spec.cast[0]!.face;
    } else if (named) base.set(CENTER[spec.place][0], 0, CENTER[spec.place][1]);
    const at = (a: readonly [number, number, number], b: readonly [number, number, number] | undefined): T.Vector3 => {
      const p = v3(...a);
      if (b) p.lerp(v3(...b), k);
      return p.applyAxisAngle(v3(0, 1, 0), turn).add(base);
    };
    return { eye: at(shot.from, shot.to), aim: at(shot.look, shot.lookTo), fov: mix(shot.fov ?? 36, shot.fovTo ?? shot.fov ?? 36, k) };
  }
  private frameCamera(time: number): void {
    const { shot, then } = this;
    const view = this.pose(shot, typeof this.film.scenes[this.index]!.shot === 'string', smooth(0, 1, clamp(time / Math.max(0.1, this.shotEnd))));
    if (then && time > then.at) {
      const end = this.timings[this.index]!.seconds;
      const next = this.pose(then.shot, then.named, smooth(0, 1, clamp((time - then.at) / Math.max(0.1, end - then.at))));
      const k = smooth(0, 1, clamp((time - then.at) / then.over));
      view.eye.lerp(next.eye, k);
      view.aim.lerp(next.aim, k);
      view.fov = mix(view.fov, next.fov, k);
    }
    this.eye.copy(view.eye);
    this.aim.copy(view.aim);
    const camera = this.stage.camera;
    // Wide pictures need the camera closer to fill the frame the same way.
    camera.fov = view.fov * (this.film.aspect === '16:9' ? 0.82 : 1);
    const power = (shot.shake ?? 0.25) * 0.02 + this.shake * 0.11;
    camera.position.copy(this.eye).add(v3(wobble(time * 1.1, 1), wobble(time * 1.3, 2), 0).multiplyScalar(0.03)).add(v3(wobble(time * 17, 3), wobble(time * 19, 4), wobble(time * 16, 5)).multiplyScalar(power));
    camera.lookAt(this.aim);
    camera.rotateZ(wobble(time * 0.7, 6) * 0.006 + wobble(time * 15, 7) * power * 0.25);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
  /** What a film check looks at: the steady camera and where everyone is. */
  view(): { eye: T.Vector3; aim: T.Vector3; people: Array<{ id: string; head: T.Vector3; points: T.Vector3[] }> } {
    return {
      eye: this.eye.clone(), aim: this.aim.clone(),
      people: this.film.scenes[this.index]!.cast.map((role) => {
        const actor = this.actors.get(role.id)!;
        const head = actor.headAt();
        return { id: role.id, head, points: [head, actor.grip('L'), actor.grip('R')] };
      }),
    };
  }

  /** Moves to a moment. Forward is quick; backward replays the scene from its start. */
  seek(index: number, t: number): void {
    const want = Math.round(t / TICK);
    if (index !== this.index || want < this.ticks) {
      if (index && this.film.scenes[index]!.cut === 'dissolve' && want * TICK < DISSOLVE && this.haunted !== index) this.haunt(index);
      this.open(index);
    }
    while (this.ticks < want) this.advance();
  }

  /** Keeps the last picture of the scene before `index`. Playing straight on, it is already on the stage. */
  private haunt(index: number): void {
    const last = Math.round((this.timings[index - 1]!.seconds - 1 / FPS) / TICK);
    if (this.index !== index - 1 || this.ticks < last - 8 || this.ticks > last) {
      this.open(index - 1);
      while (this.ticks < last) this.advance();
      this.picture();
    }
    const { canvas } = this.stage;
    this.ghost.width = canvas.width;
    this.ghost.height = canvas.height;
    this.ghost.getContext('2d')!.drawImage(canvas, 0, 0);
    this.haunted = index;
  }

  /** Draws the current moment to `output`. */
  draw(): void {
    this.picture();
    const spec = this.film.scenes[this.index]!;
    const time = this.ticks * TICK;
    const { width, height } = this.output;
    this.pen.drawImage(this.stage.canvas, 0, 0, width, height);
    if (this.haunted === this.index && time < DISSOLVE) {
      this.pen.globalAlpha = 1 - smooth(0, DISSOLVE, time);
      this.pen.drawImage(this.ghost, 0, 0, width, height);
      this.pen.globalAlpha = 1;
    }
    // Words leave with the picture when a circle closes over it.
    const left = this.timings[this.index]!.seconds - time;
    if (this.film.scenes[this.index + 1]?.cut === 'iris' && left < 0.2) return;
    drawOverlay(this.pen, this.film, spec, this.timings[this.index]!, time, width, height, (name) => this.find(name), this.stage.camera);
  }
  /** The 3D picture without words. */
  private picture(): void {
    const spec = this.film.scenes[this.index]!;
    const timing = this.timings[this.index]!;
    const time = this.ticks * TICK;
    const { width, height } = this.output;
    const look = spec.look ?? this.film.look;
    const retro = look === 'retro';
    const cinema = look === 'cinema';
    const stick = look === 'stickman';
    this.stage.resize(width, height, retro);
    const light = LIGHTS[spec.light];
    const night = spec.light === 'night' ? 1 : spec.light === 'dramatic' ? 0.72 : spec.light === 'dusk' ? 0.55 : 0;
    const lead = this.actors.get(spec.cast[0]?.id ?? '');
    const centre = lead ? lead.position.clone().setY(lead.position.y + 0.8) : this.aim.clone();
    this.stage.camera.userData.height = retro ? 576 : height;
    this.stage.camera.userData.night = night;
    this.stage.light(this.scene, light, centre, this.place!.reach);
    const outdoor = spec.place !== 'studio' && spec.place !== 'engine';
    this.sky.set(light, night, time + this.index * 9, this.stage.camera.position, outdoor ? 1 : 0);
    this.sky.mesh.visible = outdoor;
    if (this.place instanceof Canyon) this.place.haze(light.fog);
    this.place!.draw(time, this.stage.camera);
    this.lantern.draw(time, night);
    this.props.draw(time);
    for (const role of spec.cast) this.actors.get(role.id)!.finish();

    const focus = lead ? lead.headAt().distanceTo(this.stage.camera.position) : this.aim.distanceTo(this.stage.camera.position);
    const shafts = !outdoor || retro ? 0 : spec.light === 'golden' || spec.light === 'sunset' ? 0.34 : spec.light === 'dusk' ? 0.2 : spec.light === 'day' && cinema ? 0.14 : 0;
    const focusRange = cinema ? 0.52 + focus * 0.26 : stick ? 0.68 + focus * 0.34 : 0.9 + focus * 0.5;
    const finish: Finish = {
      ...PLAIN, retro, focus, focusRange, blur: this.shot.blur ?? (cinema ? 0.82 : 0.75), lines: this.shot.lines ?? 0,
      shafts, ink: cinema ? 0 : stick ? 0.28 : 1, vignette: cinema ? 0.32 : stick ? 0.26 : 0.24, grain: cinema ? 0.015 : 0.018,
    };
    this.transition(finish, time, timing.seconds, spec, this.film.scenes[this.index + 1]);
    this.stage.render(this.scene, light, finish, time + this.index * 9);
  }
  private find(name: string): T.Vector3 | null {
    return this.place?.anchor?.(name) ?? this.props.find(name) ?? this.actors.get(name)?.headAt() ?? null;
  }
  /** Each cut is split between the end of one scene and the start of the next. */
  private transition(out: Finish, t: number, seconds: number, spec: FilmScene, next: FilmScene | undefined): void {
    const inn = this.index === 0 ? 'fade' : spec.cut ?? 'cut';
    const end = next ? next.cut ?? 'cut' : 'fade';
    const left = seconds - t;
    const a = (n: number): number => clamp(1 - t / n);
    const b = (n: number): number => clamp(1 - left / n);
    if (inn === 'fade') out.fade = Math.max(out.fade, a(this.index ? 0.35 : 0.2));
    if (end === 'fade') out.fade = Math.max(out.fade, b(next ? 0.35 : 0.5));
    if (inn === 'whip') out.whip = a(0.2) ** 2 * 0.5;
    if (end === 'whip') out.whip = -(b(0.17) ** 2) * 0.5;
    if (inn === 'flash') out.flash = a(0.28) ** 1.6;
    if (inn === 'zoom') out.zoom = a(0.26) ** 2 * 0.34;
    if (end === 'zoom') out.zoom = b(0.2) ** 2 * 0.42;
    if (inn === 'iris') out.iris = smooth(0, 0.55, t) * 1.0 + (t > 0.55 ? 1 : 0);
    if (end === 'iris') out.iris = Math.min(out.iris, smooth(0, 0.5, left - 0.04));
  }

  dispose(): void {
    for (const p of this.places.values()) p.dispose();
    for (const a of this.actors.values()) a.dispose();
    this.props.dispose();
    this.stage.dispose();
  }
  /** Timing for a scene that has no recording yet. */
  static estimate = guessVoice;
}
