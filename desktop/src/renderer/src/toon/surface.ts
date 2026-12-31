import * as T from 'three';
import { shared } from './look';

/** What a thing is made of. Each has its own grain, bumps and way of catching light. */
export type Surface = 'plain' | 'rock' | 'cloth' | 'skin' | 'wood' | 'leaf' | 'soil' | 'hair' | 'metal' | 'plaster';
const NUMBER: Record<Surface, number> = { plain: 0, rock: 1, cloth: 2, skin: 3, wood: 4, leaf: 5, soil: 6, hair: 7, metal: 8, plaster: 9 };
export const ROUGH: Record<Surface, number> = { plain: 0.55, rock: 0.92, cloth: 0.88, skin: 0.52, wood: 0.72, leaf: 0.62, soil: 0.95, hair: 0.62, metal: 0.28, plaster: 0.85 };

const NOISE = `
float nh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float nz(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(nh(i),nh(i+vec3(1,0,0)),f.x),mix(nh(i+vec3(0,1,0)),nh(i+vec3(1,1,0)),f.x),f.y),mix(mix(nh(i+vec3(0,0,1)),nh(i+vec3(1,0,1)),f.x),mix(nh(i+vec3(0,1,1)),nh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p,float detail){float s=0.,k=.5,w=0.;for(int i=0;i<4;i++){float on=clamp(2.2-detail*exp2(float(i)),0.,1.);s+=mix(.5,nz(p),on)*k;w+=k;p=p*2.03+vec3(7.1,3.3,5.7);k*=.5;}return s/w;}
vec3 bump(vec3 n,vec3 pos,float h){vec3 sx=dFdx(pos),sy=dFdy(pos),r1=cross(sy,n),r2=cross(n,sx);float det=dot(sx,r1);vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-g);}
`;
/** Changes the base color and the bump height `H`, in metres. `P` is the point, `F` its size on screen. */
const GRAIN = `
#if SURFACE==1
 float warp=fb(P*vec3(.16,.05,.16),F*.16)*3.4;float band=P.y+warp;
 float layer=nz(vec3(3.,floor(band*1.15)*1.7,1.)),thin=nz(vec3(P.x*.35,band*7.,P.z*.35)),lump=fb(P*1.35,F*1.35);
 float crack=smoothstep(.0,.1,abs(nz(P*vec3(.8,.28,.8)+4.)-.5));
 vec3 deep=vec3(.62,.5,.52),pale=vec3(1.24,1.1,.94);
 diffuseColor.rgb*=mix(deep,pale,layer)*mix(.74,1.14,thin)*mix(.72,1.12,lump)*mix(.62,1.,crack);
 H=(thin*.075+lump*.2+crack*.07+layer*.06);R*=mix(.8,1.1,lump);
#elif SURFACE==2
 float fold=fb(P*vec3(9.,5.,9.),F*9.);float weave=(sin(P.y*1150.)+sin((P.x+P.z)*1150.))*clamp(1.4-F*900.,0.,1.);
 diffuseColor.rgb*=.93+.11*fold+.012*weave;H=fold*.006+weave*.00009;
#elif SURFACE==3
 float pore=fb(P*34.,F*34.);diffuseColor.rgb*=.975+.05*pore;H=pore*.0007;
#elif SURFACE==4
 float ring=nz(vec3(P.x*1.6,P.y*22.,P.z*1.6))*.5+fb(P*vec3(3.,14.,3.),F*14.)*.5;H=ring*.006;diffuseColor.rgb*=.86+.24*ring;
#elif SURFACE==5
 float vein=fb(P*3.1,F*3.1);diffuseColor.rgb*=mix(vec3(.72,.84,.62),vec3(1.16,1.1,.92),vein);H=vein*.02;
#elif SURFACE==6
 float clod=fb(P*vec3(2.6),F*2.6),grit=fb(P*21.,F*21.),big=fb(P*.35,F*.35);
 diffuseColor.rgb*=mix(.76,1.18,clod)*mix(.86,1.1,grit)*mix(.84,1.12,big);H=clod*.05+grit*.012;
#elif SURFACE==7
 float strand=mix(fb(P*vec3(26.,5.,26.),F*26.),fb(P*vec3(70.,9.,70.),F*70.),.4);
 diffuseColor.rgb*=.72+.5*strand;H=strand*.0024;R*=.8+.4*strand;
#elif SURFACE==8
 float brush=nz(vec3(P.x*8.,P.y*210.,P.z*8.));R*=.8+.45*brush*clamp(1.2-F*100.,0.,1.);
#elif SURFACE==9
 float trowel=fb(P*vec3(5.,7.,5.),F*7.);diffuseColor.rgb*=.92+.14*trowel;H=trowel*.012;
#endif
`;
const FOG = `
#ifdef USE_FOG
 {float d=max(0.,vFogDepth-fogNear*.25)/(fogFar*.6);float f=1.-exp(-pow(d,1.3));
 float s=max(0.,dot(normalize(-vViewPosition),normalize((viewMatrix*vec4(uGlowDir,0.)).xyz)));
 gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,uGlow,pow(s,5.)*.75),f);}
#endif`;

/** Gives a physical material its grain, rim light, sunlit haze and the retro wobble. */
export function dress(material: T.MeshStandardMaterial, surface: Surface, rim: number, bumpMap: number, sway = 0): T.MeshStandardMaterial {
  const uAmount = { value: rim };
  const uMapBump = { value: bumpMap };
  const uSway = { value: sway };
  // Three.js reads `defines` on every material, but its types list it only on shader materials.
  const open = material as T.MeshStandardMaterial & { defines?: Record<string, unknown> };
  open.defines = { ...open.defines, SURFACE: NUMBER[surface] };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uRim: shared.uRim, uRimDir: shared.uRimDir, uGlow: shared.uGlow, uGlowDir: shared.uGlowDir, uSun: shared.uSun, uAmount, uMapBump, uSway, uTime: shared.uTime, uSnap: shared.uSnap, uAspect: shared.uAspect });
    // Fixed things take their grain from the world; anything that can move keeps its own.
    const space = surface === 'rock' || surface === 'soil' ? '(modelMatrix*vec4(transformed,1.)).xyz' : 'position';
    shader.vertexShader = `varying vec3 vP;varying vec2 vUvS;uniform float uSnap,uAspect,uTime,uSway;\n${shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vUvS=uv;
        if(uSway>0.){vec3 o=vec3(0.);
        #ifdef USE_INSTANCING
          o=instanceMatrix[3].xyz;
        #endif
        float bend=uSway*max(0.,position.y);float w=sin(uTime*1.7+o.x*.55+o.z*.4)+.5*sin(uTime*3.9+o.x*1.7);transformed.x+=bend*(w*.5+.35);transformed.z+=bend*.4*cos(uTime*2.3+o.z);}`)
      .replace('#include <project_vertex>', `vP=${space};\n#include <project_vertex>\n${SNAP}`)}`;
    shader.fragmentShader = `varying vec3 vP;varying vec2 vUvS;uniform vec3 uRim,uRimDir,uGlow,uGlowDir,uSun;uniform float uAmount,uMapBump;${NOISE}\n${shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 P=vP;float F=length(fwidth(P))*.7,H=0.,R=1.;${GRAIN}
        #ifdef USE_MAP
          if(uMapBump>0.)H+=dot(sampledDiffuseColor.rgb,vec3(.33))*uMapBump;
        #endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*R,.04,1.);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(H!=0.)normal=bump(normal,-vViewPosition,H);')
      .replace('#include <opaque_fragment>', `{vec3 V=normalize(vViewPosition);float f=1.-clamp(dot(normal,V),0.,1.);
        vec3 S=normalize((viewMatrix*vec4(uRimDir,0.)).xyz);float side=smoothstep(-.1,.8,dot(normal,S));
        outgoingLight+=uRim*uAmount*(pow(f,2.6)*side*.95+pow(f,4.)*.08)*(.35+.65*diffuseColor.rgb);
        vec3 L=normalize((viewMatrix*vec4(uSun,0.)).xyz);float nl=dot(normal,L);
        #if SURFACE==3
          outgoingLight+=diffuseColor.rgb*vec3(.34,.085,.05)*smoothstep(-.55,.05,nl)*smoothstep(.62,.0,nl);
        #elif SURFACE==5
          outgoingLight+=diffuseColor.rgb*vec3(.9,1.,.35)*max(0.,-nl)*.42*(.4+.6*pow(max(0.,dot(-V,L)),2.));
        #elif SURFACE==2
          outgoingLight+=diffuseColor.rgb*pow(f,2.)*.16;
        #endif
        }
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', FOG)}`;
  };
  // Materials with the same recipe share one program.
  material.customProgramCacheKey = () => `clipex-${surface}`;
  return material;
}
export const SNAP = `if(uSnap>0.){gl_Position.xy=floor(gl_Position.xy/gl_Position.w*uSnap*vec2(uAspect,1.)+.5)/(uSnap*vec2(uAspect,1.))*gl_Position.w;}`;
