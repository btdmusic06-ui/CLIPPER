import { buildLut, LUT_SIZE } from './looks';
import { COMMON, COMPOSITE, MAIN, OVERLAY_SHADERS, TRANSITION_SHADERS, VERTEX } from './shaders';
import { drawTitle } from './titles';
import { hexToRgb, num, settingsHash, str, type Effect, type Params } from './types';

interface Program {
  program: WebGLProgram;
  uniform: (name: string) => WebGLUniformLocation | null;
}

export interface FrameOptions {
  effect: Effect;
  params: Params;
  /** Position in the clip, 0-1, with the frame number and count it belongs to. */
  t: number;
  frame: number;
  frames: number;
}

export interface PreviewOptions extends FrameOptions {
  footage?: HTMLVideoElement | null;
  /** 0-1: how much of the picture, from the left, stays ungraded for comparison. */
  split?: number;
  clock?: number;
}

/**
 * Draws effects with WebGL. The preview and the export both go through asset(), so an exported
 * file always matches what was shown.
 */
export class EffectRenderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly programs = new Map<string, Program>();
  private readonly titleCanvas = document.createElement('canvas');
  private readonly target: WebGLFramebuffer;
  private readonly assetTexture: WebGLTexture;
  private readonly footageTexture: WebGLTexture;
  private readonly lutTexture: WebGLTexture;
  private lutKey = '';
  private size = '';

  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This PC cannot draw effect previews: WebGL 2 is not available.');
    this.gl = gl;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.BLEND);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    this.target = gl.createFramebuffer()!;
    this.assetTexture = this.texture();
    this.footageTexture = this.texture();
    this.lutTexture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, key, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  private texture(): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return texture;
  }

  private program(key: string, body: string): Program {
    const known = this.programs.get(key);
    if (known) return known;
    const { gl } = this;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, COMMON + body]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`${key}: ${gl.getShaderInfoLog(shader) ?? 'shader failed'}`);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'aPos');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${key}: ${gl.getProgramInfoLog(program) ?? 'link failed'}`);
    const locations = new Map<string, WebGLUniformLocation | null>();
    const entry: Program = {
      program,
      uniform: (name) => {
        if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
        return locations.get(name) ?? null;
      },
    };
    this.programs.set(key, entry);
    return entry;
  }

  /** Draws the effect alone, with straight alpha, into the asset texture. */
  private asset({ effect, params, t, frame, frames }: FrameOptions, width: number, height: number, topDown: boolean): void {
    const { gl } = this;
    const source = effect.kind === 'transitions' ? TRANSITION_SHADERS[effect.engine] : OVERLAY_SHADERS[effect.engine];
    if (!source) throw new Error(`Unknown effect: ${effect.engine}`);
    if (this.size !== `${width}x${height}`) {
      gl.bindTexture(gl.TEXTURE_2D, this.assetTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.size = `${width}x${height}`;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.assetTexture, 0);
    const { program, uniform } = this.program(`${effect.kind}/${effect.engine}`, source + MAIN);
    gl.useProgram(program);
    gl.viewport(0, 0, width, height);
    gl.uniform1f(uniform('uFlip'), topDown ? 1 : 0);
    gl.uniform2f(uniform('uRes'), width, height);
    gl.uniform1f(uniform('uT'), t);
    gl.uniform1f(uniform('uFrame'), frame);
    gl.uniform1f(uniform('uFrames'), frames);
    gl.uniform1f(uniform('uSeed'), num(params, 'seed', 1));
    gl.uniform1f(uniform('uAmount'), num(params, 'amount', 0.5));
    gl.uniform1f(uniform('uScale'), num(params, 'scale', 1));
    gl.uniform1f(uniform('uSoft'), num(params, 'soft', 0.5));
    gl.uniform1f(uniform('uAngle'), num(params, 'angle'));
    gl.uniform1f(uniform('uCycles'), Math.max(1, Math.round(num(params, 'speed', 1))));
    gl.uniform3f(uniform('uC1'), ...hexToRgb(str(params, 'color1', '#ffffff')));
    gl.uniform3f(uniform('uC2'), ...hexToRgb(str(params, 'color2', '#ffffff')));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private title({ effect, params, t }: FrameOptions, width: number, height: number): HTMLCanvasElement {
    if (this.titleCanvas.width !== width || this.titleCanvas.height !== height) {
      this.titleCanvas.width = width;
      this.titleCanvas.height = height;
    }
    drawTitle(this.titleCanvas, effect.engine, params, t * num(params, 'duration', 4));
    return this.titleCanvas;
  }

  /** One export frame: RGBA, straight alpha, top row first. */
  pixels(options: FrameOptions, width: number, height: number): Uint8Array<ArrayBuffer> {
    if (options.effect.kind === 'titles') {
      const context = this.title(options, width, height).getContext('2d')!;
      return new Uint8Array(context.getImageData(0, 0, width, height).data);
    }
    const { gl } = this;
    // A lost graphics context reads back as blank frames, which must never reach a file.
    if (gl.isContextLost()) throw new Error('The graphics card reset. Try again.');
    this.asset(options, width, height, true);
    const out = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  }

  /** Apply the same exported LUT to an existing editor canvas; straight-alpha top-down output. */
  gradeCanvasPixels(source: HTMLCanvasElement, params: Params): Uint8Array<ArrayBuffer> {
    const { gl } = this, { width, height } = source;
    if (gl.isContextLost()) throw new Error('The graphics card reset. Try again.');
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.footageTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    const key = settingsHash(params);
    if (key !== this.lutKey) {
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGB, gl.UNSIGNED_BYTE,
        Uint8Array.from(buildLut(params), value => Math.round(value * 255)));
      this.lutKey = key;
    }
    gl.activeTexture(gl.TEXTURE0);
    if (this.size !== `${width}x${height}`) {
      gl.bindTexture(gl.TEXTURE_2D, this.assetTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.size = `${width}x${height}`;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.assetTexture, 0);
    const { program, uniform } = this.program('editor-grade', `
      uniform sampler2D uFootage; uniform highp sampler3D uLut;
      void main(){ vec4 c=texture(uFootage,vUv); float n=float(textureSize(uLut,0).x);
        outColor=vec4(texture(uLut,c.rgb*(n-1.)/n+.5/n).rgb,c.a); }
    `);
    gl.useProgram(program);
    gl.viewport(0,0,width,height);
    gl.uniform1f(uniform('uFlip'),0);
    gl.uniform1i(uniform('uFootage'),1);
    gl.uniform1i(uniform('uLut'),2);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const out = new Uint8Array(width*height*4);
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,out);
    if (gl.getError() !== gl.NO_ERROR) throw new Error('Could not render the editor look.');
    return out;
  }

  /** The effect over footage, drawn to this renderer's canvas. */
  preview(options: PreviewOptions, width: number, height: number): HTMLCanvasElement {
    const { gl } = this;
    const { effect, params, footage } = options;
    const isLook = effect.kind === 'looks';
    const hasAsset = !isLook && effect.kind !== 'sounds';
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (effect.kind === 'titles') {
      const canvas = this.title(options, width, height);
      gl.bindTexture(gl.TEXTURE_2D, this.assetTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      this.size = `${width}x${height}`;
    } else if (hasAsset) this.asset(options, width, height, false);

    const ready = Boolean(footage && footage.readyState >= 2 && footage.videoWidth);
    if (ready) {
      gl.bindTexture(gl.TEXTURE_2D, this.footageTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, footage!);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }
    if (isLook) {
      const key = settingsHash(params);
      if (key !== this.lutKey) {
        const table = buildLut(params);
        const bytes = Uint8Array.from(table, (value) => Math.round(value * 255));
        gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGB, gl.UNSIGNED_BYTE, bytes);
        this.lutKey = key;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const { program, uniform } = this.program('composite', COMPOSITE);
    gl.useProgram(program);
    gl.viewport(0, 0, width, height);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.footageTexture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.assetTexture);
    gl.uniform1i(uniform('uAsset'), 0);
    gl.uniform1i(uniform('uFootage'), 1);
    gl.uniform1i(uniform('uLut'), 2);
    gl.uniform1f(uniform('uFlip'), 0);
    gl.uniform2f(uniform('uRes'), width, height);
    gl.uniform1f(uniform('uSeed'), 1);
    gl.uniform1f(uniform('uHasAsset'), hasAsset ? 1 : 0);
    gl.uniform1f(uniform('uHasFootage'), ready ? 1 : 0);
    gl.uniform1f(uniform('uHasLut'), isLook ? 1 : 0);
    gl.uniform1f(uniform('uSplit'), options.split ?? 0);
    gl.uniform1f(uniform('uScene'), effect.kind === 'transitions' && options.t >= 0.5 ? 1 : 0);
    gl.uniform1f(uniform('uClock'), options.clock ?? 0);
    gl.uniform2f(uniform('uFootageSize'), footage?.videoWidth || 1, footage?.videoHeight || 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** How many frames a clip has, and where in the clip a frame sits. */
export function frameCount(params: Params, fps: number): number {
  return Math.max(2, Math.round(num(params, 'duration', 1) * fps));
}
export function framePosition(effect: Effect, frame: number, frames: number): number {
  // Loops stop one frame short of the start; everything else has to reach its end.
  return effect.kind === 'overlays' ? frame / frames : frame / (frames - 1);
}
