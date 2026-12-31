import * as T from 'three';
import type { Light } from './stage';

/** A painted sky with brush-stroke clouds, stars and a sun or moon. */
export class Sky {
  readonly mesh: T.Mesh;
  private readonly material = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new T.Color() }, b: { value: new T.Color() }, c: { value: new T.Color() }, uSun: { value: new T.Vector3() }, uSunColor: { value: new T.Color() }, uTime: { value: 0 }, uNight: { value: 0 }, uClouds: { value: 1 } },
    vertexShader: `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}`,
    fragmentShader: `varying vec3 vP;uniform vec3 a,b,c,uSun,uSunColor;uniform float uTime,uNight,uClouds;
    float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
    float fbm(vec2 p){float s=0.,k=.5;for(int i=0;i<5;i++){s+=n(p)*k;p=p*2.03+vec2(3.1,1.7);k*=.5;}return s;}
    void main(){vec3 d=normalize(vP);float y=max(d.y,0.);
      vec3 k=mix(c,b,smoothstep(0.,.2,y));k=mix(k,a,smoothstep(.12,.72,y));
      float s=max(dot(d,uSun),0.);k+=uSunColor*(pow(s,8.)*.16+pow(s,60.)*.35)*(1.-uNight*.5);
      k=mix(k,mix(uSunColor*2.2,vec3(1.6,1.7,1.9),uNight),smoothstep(.9985,.9989,s)*step(.5,uNight));
      vec2 q=d.xz/(d.y+.16);
      if(uClouds>0.){float w=fbm(q*vec2(.55,1.25)+vec2(uTime*.012,0.)+fbm(q*1.3)*.75);
        float m=smoothstep(.5,.62,w)*smoothstep(.02,.16,d.y);
        float edge=smoothstep(.5,.75,w+.1*fbm(q*4.));
        vec3 lit=mix(uSunColor,vec3(1.),.45),dark=mix(b,a,.35)+vec3(.05,.02,.05);
        k=mix(k,mix(lit,dark,edge*.85),m*mix(.88,.42,uNight)*uClouds);}
      if(uNight>.01){vec2 g=vec2(atan(d.x,d.z)*46.,d.y*58.);vec2 i=floor(g);float r=h(i);vec2 o=fract(g)-.5-(vec2(h(i+7.),h(i+13.))-.5)*.6;
        float t=smoothstep(.13*r,.0,length(o))*step(.8,r)*(.65+.35*sin(uTime*(2.+r*4.)+r*40.));k+=vec3(.9,.95,1.)*t*1.5*uNight*smoothstep(.04,.25,d.y);}
      gl_FragColor=vec4(k,1.);}`,
  });
  constructor() {
    this.mesh = new T.Mesh(new T.SphereGeometry(180, 40, 24), this.material);
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
  }
  set(light: Light, night: number, time: number, camera: T.Vector3, clouds = 1): void {
    const u = this.material.uniforms;
    (u.a!.value as T.Color).set(light.sky[0]);
    (u.b!.value as T.Color).set(light.sky[1]);
    (u.c!.value as T.Color).set(light.sky[2]);
    (u.uSun!.value as T.Vector3).set(...light.sunFrom).multiply(new T.Vector3(1, 0.6, -1)).normalize();
    (u.uSunColor!.value as T.Color).set(light.sun);
    u.uTime!.value = time;
    u.uNight!.value = night;
    u.uClouds!.value = clouds;
    this.mesh.position.copy(camera);
  }
}
