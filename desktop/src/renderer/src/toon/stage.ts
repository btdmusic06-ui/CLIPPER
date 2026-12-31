import * as T from 'three';
import { clamp, shared } from './look';

const VERT = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const DOWN = `varying vec2 vUv;uniform sampler2D tMap;uniform vec2 uPx;uniform float uFirst;
void main(){vec3 c=vec3(0.);float w=0.;
for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){float k=(x==0?2.:1.)*(y==0?2.:1.);vec3 s=min(texture2D(tMap,vUv+vec2(x,y)*uPx).rgb,vec3(12.));
if(uFirst>.5)k/=1.+max(s.r,max(s.g,s.b))*.35;c+=s*k;w+=k;}gl_FragColor=vec4(c/w,1.);}`;
const FINAL = `varying vec2 vUv;
uniform sampler2D tMap,tDepth,tB1,tB2,tB3,tB4,tAo;uniform vec3 uRay,uRayColor;uniform float uAo;
uniform vec2 uSize,uClip,uFocus;uniform vec4 uGrade;uniform vec3 uLift,uGain,uFade;
uniform float uBloom,uVignette,uGrain,uTime,uDof,uRetro,uFadeAmt,uBlurX,uZoom,uFlash,uIris,uLines;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float dist(vec2 uv){float d=texture2D(tDepth,uv).r*2.-1.;return 2.*uClip.x*uClip.y/(uClip.y+uClip.x-d*(uClip.y-uClip.x));}
vec3 film(vec3 x){x*=.92;vec3 a=x*(2.2*x+.08),b=x*(2.02*x+.72)+.12;return clamp(a/b*1.04,0.,1.);}
void main(){
 vec2 uv=vUv;
 if(uRetro>.5)uv=(floor(uv*uSize)+.5)/uSize;
 uv=(uv-.5)*(1.-uZoom)+.5;
 vec3 c;
 if(abs(uBlurX)>.0005){c=vec3(0.);for(int i=0;i<18;i++){c+=texture2D(tMap,clamp(uv+vec2((float(i)/17.-.5)*uBlurX,0.),.001,.999)).rgb;}c/=18.;}
 else c=texture2D(tMap,uv).rgb;
 if(uDof>0.){
  float z=dist(uv);float far=clamp((z-uFocus.x-uFocus.y)/(uFocus.x*1.6+uFocus.y*2.),0.,1.)*uDof;
  // Sharp things in front do not smear into the blurred background.
  float near=1.;vec2 px=3./uSize;
  for(int i=0;i<6;i++){float a=float(i)*1.0472;float zz=dist(uv+vec2(cos(a),sin(a))*px);near=min(near,smoothstep(uFocus.x+uFocus.y*.4,uFocus.x+uFocus.y*1.4,zz));}
  float k=far*mix(.35,1.,near);
  vec3 b1=texture2D(tB1,uv).rgb,b2=texture2D(tB2,uv).rgb;
  c=mix(c,mix(b1,b2,smoothstep(.45,1.,k)),smoothstep(0.,.45,k));
 }
 if(uAo>0.){float o=0.,w=0.;vec2 px=2./uSize;float z0=dist(uv);for(int x=-3;x<=3;x++)for(int y=-3;y<=3;y++){vec2 at=uv+vec2(x,y)*px;float k=exp(-abs(dist(at)-z0)*9./z0-float(x*x+y*y)*.07);o+=texture2D(tAo,at).r*k;w+=k;}
  o=mix(1.,o/max(w,.001),uAo);c*=mix(vec3(1.),mix(vec3(.2,.12,.16),vec3(1.),o),1.);}
 if(uRay.z>0.){vec2 to=(uRay.xy-uv);float len=length(to*vec2(uSize.x/uSize.y,1.));to*=min(1.,.62/max(len,.001));vec3 s=vec3(0.);float j=h(uv*uSize+uTime);
  for(int i=0;i<22;i++){vec2 at=uv+to*(float(i)+j)/22.;if(at.x<0.||at.y<0.||at.x>1.||at.y>1.)continue;float sky=step(.99995,texture2D(tDepth,at).r);s+=min(texture2D(tB2,at).rgb,vec3(3.))*sky*(1.-float(i)/24.);}
  c+=s/22.*uRayColor*uRay.z*exp(-len*1.5);}
 vec3 g=texture2D(tB2,uv).rgb*.4+texture2D(tB3,uv).rgb*.35+texture2D(tB4,uv).rgb*.25;
 c+=max(g-.62,0.)*uBloom;
 c*=uGrade.x*uGain;
 c=film(c);
 c=pow(c,vec3(1./2.2));
 float l=dot(c,vec3(.299,.587,.114));
 c=mix(vec3(l),c,uGrade.y);
 c=mix(vec3(.5),c,uGrade.z);
 c+=uLift*(1.-l)*(1.-l);
 vec2 q=vUv-.5;c*=1.-uVignette*smoothstep(.25,.85,length(q*vec2(.95,1.05)));
 if(uLines>0.){float a=atan(q.y*uSize.y/uSize.x,q.x);float n=h(vec2(floor(a*42.),floor(uTime*14.)));float r=length(q*vec2(uSize.x/uSize.y,1.)*1.6);
  c=mix(c,vec3(1.),step(.84,n)*smoothstep(.42,.95,r)*uLines*.75);}
 if(uRetro>.5){
  vec2 p=floor(vUv*uSize);float b=mod(p.x+p.y*2.,4.)/4.-.375+.25*mod(p.x*.5+p.y,1.);
  c=floor(c*31.+.5+b*.9)/31.;c*=.94+.06*step(.5,fract(vUv.y*uSize.y));
 }
 c+=(h(vUv*uSize+uTime)-.5)*uGrain;
 c=mix(c,vec3(1.),uFlash);
 c=mix(c,uFade,uFadeAmt);
 if(uIris<1.){vec2 a=q*vec2(uSize.x/uSize.y,1.);c*=smoothstep(uIris*.62+.004,uIris*.62,length(a-vec2(0.,.06)));}
 gl_FragColor=vec4(c,1.);
}`;

/** How much each point is tucked into a corner. */
const AO = `varying vec2 vUv;uniform sampler2D tDepth;uniform vec2 uClip,uTan;uniform vec2 uSize;uniform float uTime;
float dist(vec2 uv){float d=texture2D(tDepth,uv).r*2.-1.;return 2.*uClip.x*uClip.y/(uClip.y+uClip.x-d*(uClip.y-uClip.x));}
vec3 at(vec2 uv){float z=dist(uv);return vec3((uv*2.-1.)*uTan*z,-z);}
void main(){vec3 p=at(vUv);if(-p.z>uClip.y*.9){gl_FragColor=vec4(1.);return;}
 vec2 e=1./uSize;vec3 l=p-at(vUv-vec2(e.x,0.)),r=at(vUv+vec2(e.x,0.))-p,d=p-at(vUv-vec2(0.,e.y)),u=at(vUv+vec2(0.,e.y))-p;
 vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
 // Close up, the reach shrinks as a whole; cutting it off on each axis would draw square shadows.
 vec2 span=.65/(uTan*-p.z)*.5;float fit=min(1.,.16/max(span.x,span.y));
 float turn=fract(52.9829189*fract(dot(floor(vUv*uSize)+uTime*5.588,vec2(.06711056,.00583715))))*6.2832;float sum=0.;
 for(int i=0;i<14;i++){float k=(float(i)+.5)/14.;float a=turn+float(i)*2.39996;float R=.62*k*k+.03;
  vec2 o=vec2(cos(a),sin(a))*R/(uTan*-p.z)*.5*fit;vec3 v=at(vUv+o)-p;float vv=dot(v,v);
  sum+=max(0.,dot(v,n)-.012-.004*-p.z)/(vv+.012)*smoothstep(.3,.04,vv)*R;}
 gl_FragColor=vec4(vec3(pow(clamp(1.-sum*.62,0.,1.),1.25)),1.);}`;

/** The mood of the light and the colors for one place and time. */
export interface Light {
  sky: readonly [string, string, string];
  sun: string;
  sunPower: number;
  sunFrom: readonly [number, number, number];
  up: string;
  down: string;
  fill: number;
  fog: string;
  fogNear: number;
  fogFar: number;
  rim: string;
  exposure: number;
  saturation: number;
  contrast: number;
  lift: readonly [number, number, number];
  gain: readonly [number, number, number];
  bloom: number;
}
export interface Finish {
  retro: boolean;
  focus: number;
  focusRange: number;
  blur: number;
  lines: number;
  flash: number;
  fade: number;
  whip: number;
  /** Contact shading, 0 to 1. */
  depth: number;
  /** Light shafts from the sun in the sky. */
  shafts: number;
  zoom: number;
  iris: number;
  ink?: number;
  vignette?: number;
  grain?: number;
}
export const PLAIN: Finish = { retro: false, focus: 4, focusRange: 2.2, blur: 0.8, lines: 0, flash: 0, fade: 0, whip: 0, depth: 1, shafts: 0, zoom: 0, iris: 1 };

export class NoGraphics extends Error {
  constructor() {
    super('This browser could not start 3D graphics. Turn on hardware acceleration, or try Chrome or Edge.');
  }
}

/** Draws a scene with soft light, glow, depth and film color. */
export class Stage {
  readonly renderer: T.WebGLRenderer;
  readonly camera = new T.PerspectiveCamera(36, 9 / 16, 0.1, 260);
  readonly sun = new T.DirectionalLight(0xffffff, 3);
  readonly fill = new T.HemisphereLight(0xffffff, 0x444444, 1);
  private target!: T.WebGLRenderTarget;
  private readonly mips: T.WebGLRenderTarget[] = [];
  private readonly quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  private readonly flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly small = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: DOWN, depthTest: false, depthWrite: false, uniforms: { tMap: { value: null }, uPx: { value: new T.Vector2() }, uFirst: { value: 0 } } });
  private readonly last = new T.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FINAL, depthTest: false, depthWrite: false,
    uniforms: Object.fromEntries(Object.entries({
      tMap: null, tDepth: null, tB1: null, tB2: null, tB3: null, tB4: null, tAo: null, uAo: 0, uRay: new T.Vector3(), uRayColor: new T.Color(), uSize: new T.Vector2(), uClip: new T.Vector2(), uFocus: new T.Vector2(), uGrade: new T.Vector4(1, 1, 1, 0), uLift: new T.Vector3(), uGain: new T.Vector3(1, 1, 1), uFade: new T.Color('#0a0712'),
      uBloom: 0.6, uVignette: 0.24, uGrain: 0.018, uTime: 0, uDof: 0, uRetro: 0, uFadeAmt: 0, uBlurX: 0, uZoom: 0, uFlash: 0, uIris: 1, uLines: 0,
    }).map(([key, value]) => [key, { value }])),
  });
  private readonly nook = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: AO, depthTest: false, depthWrite: false, uniforms: { tDepth: { value: null }, uClip: { value: new T.Vector2() }, uTan: { value: new T.Vector2() }, uSize: { value: new T.Vector2() }, uTime: { value: 0 } } });
  private readonly add = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'varying vec2 vUv;uniform sampler2D tMap;uniform float uPart;void main(){gl_FragColor=vec4(min(texture2D(tMap,vUv).rgb,vec3(24.))*uPart,1.);}', depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, uniforms: { tMap: { value: null }, uPart: { value: 1 } } });
  private ao!: T.WebGLRenderTarget;
  /** Several moments added together: real motion blur. */
  private film!: T.WebGLRenderTarget;
  private exposed = 0;
  private readonly rooms = new Map<string, T.WebGLRenderTarget>();
  private pmrem: T.PMREMGenerator | null = null;
  private width = 0;
  private height = 0;
  private retro = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    try {
      this.renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    } catch {
      throw new NoGraphics();
    }
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.outputColorSpace = T.LinearSRGBColorSpace;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.022;
    this.sun.shadow.radius = 3;
    this.quad.frustumCulled = false;
  }

  resize(width: number, height: number, retro = false): void {
    if (width === this.width && height === this.height && retro === this.retro) return;
    this.width = width;
    this.height = height;
    this.retro = retro;
    this.renderer.setSize(width, height, false);
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.ao?.dispose();
    this.film?.dispose();
    this.mips.forEach((m) => m.dispose());
    this.mips.length = 0;
    const k = retro ? 324 / Math.min(width, height) : 1;
    const w = Math.round(width * k);
    const h = Math.round(height * k);
    this.target = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: retro ? 0 : 4, minFilter: retro ? T.NearestFilter : T.LinearFilter, magFilter: retro ? T.NearestFilter : T.LinearFilter });
    this.target.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType);
    this.ao = new T.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), { depthBuffer: false });
    this.film = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, depthBuffer: false });
    this.exposed = 0;
    for (let i = 1; i <= 4; i += 1) this.mips.push(new T.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), { type: T.HalfFloatType, depthBuffer: false }));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    shared.uAspect.value = width / height;
    shared.uSnap.value = retro ? 150 : 0;
    shared.uInk.value = retro ? 0 : 1;
  }

  /** Light that arrives from the whole sky, so round and shiny things show where they are. */
  private room(light: Light): T.Texture {
    const key = [...light.sky, light.down, light.sun].join();
    let made = this.rooms.get(key);
    if (!made) {
      const inside = new T.Scene();
      const material = new T.ShaderMaterial({ side: T.BackSide, uniforms: { a: { value: new T.Color(light.sky[0]) }, b: { value: new T.Color(light.sky[1]) }, c: { value: new T.Color(light.sky[2]) }, d: { value: new T.Color(light.down) }, s: { value: new T.Color(light.sun) }, uDir: { value: new T.Vector3(...light.sunFrom).normalize() } },
        vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec3 vP;uniform vec3 a,b,c,d,s,uDir;void main(){vec3 n=normalize(vP);vec3 k=mix(c,b,smoothstep(0.,.3,n.y));k=mix(k,a,smoothstep(.2,.85,n.y));k=mix(k,d*.55,smoothstep(.04,-.12,n.y));float w=max(0.,dot(n,uDir));k+=s*(pow(w,24.)*3.+pow(w,4.)*.35);gl_FragColor=vec4(k,1.);}' });
      const ball = new T.Mesh(new T.SphereGeometry(10, 32, 20), material);
      inside.add(ball);
      this.pmrem ??= new T.PMREMGenerator(this.renderer);
      made = this.pmrem.fromScene(inside, 0.02);
      this.rooms.set(key, made);
      ball.geometry.dispose();
      material.dispose();
    }
    return made.texture;
  }

  /** Points the shadow at what matters, so it stays sharp. */
  light(scene: T.Scene, light: Light, centre: T.Vector3, reach: number): void {
    this.sun.color.set(light.sun);
    this.sun.intensity = light.sunPower;
    this.sun.target.position.copy(centre);
    this.sun.position.set(...light.sunFrom).normalize().multiplyScalar(40).add(centre);
    const camera = this.sun.shadow.camera;
    camera.left = camera.bottom = -reach;
    camera.right = camera.top = reach;
    camera.near = 1;
    camera.far = 90;
    camera.updateProjectionMatrix();
    this.fill.color.set(light.up);
    this.fill.groundColor.set(light.down);
    this.fill.intensity = light.fill * 0.5;
    scene.environment = this.room(light);
    scene.environmentIntensity = 0.62;
    shared.uSun.value.set(...light.sunFrom).normalize();
    // The sun we see in the sky sits behind the scene.
    shared.uGlowDir.value.set(light.sunFrom[0], light.sunFrom[1] * 0.6, -light.sunFrom[2]).normalize();
    shared.uGlow.value.set(light.sun).lerp(new T.Color(light.sky[2]), 0.35).multiplyScalar(1.25);
    shared.uRim.value.set(light.rim);
    shared.uRimDir.value.set(-light.sunFrom[0] * 0.6 || 0.5, 0.55, -Math.abs(light.sunFrom[2]) - 0.4).normalize();
    if (scene.fog instanceof T.Fog) {
      scene.fog.color.set(light.fog);
      scene.fog.near = light.fogNear;
      scene.fog.far = light.fogFar;
    } else scene.fog = new T.Fog(light.fog, light.fogNear, light.fogFar);
    if (!this.sun.parent) scene.add(this.sun, this.sun.target, this.fill);
    else if (this.sun.parent !== scene) scene.add(this.sun, this.sun.target, this.fill);
  }

  /** Draws one moment. Several `parts` make one blurred frame; the last one develops it. */
  render(scene: T.Scene, light: Light, finish: Finish, time: number, parts = 1): void {
    const { renderer, target, mips, quad, flat, small, last, camera } = this;
    shared.uTime.value = time;
    shared.uInk.value = finish.retro ? 0 : (finish.ink ?? 1);
    if (parts > 1) camera.setViewOffset(target.width, target.height, ((this.exposed * 0.618) % 1) - 0.5, ((this.exposed * 0.382 + 0.25) % 1) - 0.5, target.width, target.height);
    else if (camera.view) camera.clearViewOffset();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    let picture = target.texture;
    if (parts > 1) {
      this.add.uniforms.tMap!.value = target.texture;
      this.add.uniforms.uPart!.value = 1 / parts;
      quad.material = this.add;
      renderer.setRenderTarget(this.film);
      if (!this.exposed) {
        renderer.setClearColor(0, 0);
        renderer.clear();
      }
      renderer.autoClear = false;
      renderer.render(quad, flat);
      renderer.autoClear = true;
      this.exposed += 1;
      if (this.exposed < parts) return;
      this.exposed = 0;
      picture = this.film.texture;
    }
    const deep = finish.retro ? 0 : finish.depth;
    if (deep) {
      const n = this.nook.uniforms;
      n.tDepth!.value = target.depthTexture;
      (n.uClip!.value as T.Vector2).set(camera.near, camera.far);
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      (n.uTan!.value as T.Vector2).set(tan * camera.aspect, tan);
      (n.uSize!.value as T.Vector2).set(this.ao.width, this.ao.height);
      quad.material = this.nook;
      renderer.setRenderTarget(this.ao);
      renderer.render(quad, flat);
    }
    quad.material = small;
    let source = picture;
    mips.forEach((mip, i) => {
      small.uniforms.tMap!.value = source;
      (small.uniforms.uPx!.value as T.Vector2).set(1 / mip.width, 1 / mip.height).multiplyScalar(0.75);
      small.uniforms.uFirst!.value = i ? 0 : 1;
      renderer.setRenderTarget(mip);
      renderer.render(quad, flat);
      source = mip.texture;
    });
    const u = last.uniforms;
    u.tMap!.value = picture;
    u.tAo!.value = this.ao.texture;
    u.uAo!.value = deep * 0.85;
    const sun = shared.uGlowDir.value.clone().multiplyScalar(100).add(camera.position).project(camera);
    (u.uRay!.value as T.Vector3).set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5, sun.z < 1 && finish.shafts ? deep * finish.shafts : 0);
    (u.uRayColor!.value as T.Color).copy(shared.uGlow.value);
    u.tDepth!.value = target.depthTexture;
    mips.forEach((mip, i) => (u[`tB${i + 1}`]!.value = mip.texture));
    (u.uSize!.value as T.Vector2).set(target.width, target.height);
    (u.uClip!.value as T.Vector2).set(this.camera.near, this.camera.far);
    (u.uFocus!.value as T.Vector2).set(finish.focus, finish.focusRange);
    (u.uGrade!.value as T.Vector4).set(light.exposure, light.saturation * (finish.retro ? 0.86 : 1), light.contrast, 0);
    (u.uLift!.value as T.Vector3).set(...light.lift);
    (u.uGain!.value as T.Vector3).set(...light.gain);
    u.uBloom!.value = light.bloom;
    u.uVignette!.value = finish.vignette ?? 0.24;
    u.uGrain!.value = finish.grain ?? 0.018;
    u.uDof!.value = finish.retro ? 0 : finish.blur;
    u.uRetro!.value = finish.retro ? 1 : 0;
    u.uTime!.value = time % 61;
    u.uFlash!.value = clamp(finish.flash);
    u.uFadeAmt!.value = clamp(finish.fade);
    u.uBlurX!.value = finish.whip;
    u.uZoom!.value = finish.zoom;
    u.uIris!.value = finish.iris;
    u.uLines!.value = finish.lines;
    quad.material = last;
    renderer.setRenderTarget(null);
    renderer.render(quad, flat);
  }

  dispose(): void {
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.mips.forEach((m) => m.dispose());
    this.ao?.dispose();
    this.film?.dispose();
    for (const made of this.rooms.values()) made.dispose();
    this.pmrem?.dispose();
    this.nook.dispose();
    this.add.dispose();
    this.small.dispose();
    this.last.dispose();
    this.quad.geometry.dispose();
    this.renderer.dispose();
  }
}
