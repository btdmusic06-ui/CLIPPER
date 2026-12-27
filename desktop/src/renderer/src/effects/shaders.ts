/**
 * Shader programs for transitions and overlays. All original.
 *
 * Each program is `vec4 asset(vec2 uv, float t)`, returning straight (not premultiplied) alpha.
 * uv runs 0-1 with y up; `p` space is centered and corrected for the frame's shape.
 *
 * A transition is an order field: 0-1 per pixel, saying when that pixel is covered. cover() turns it
 * into a clip that is empty at both ends and completely opaque across the middle, where the cut goes.
 *
 * An overlay loops: movement is always a whole number of cycles over t = 0-1.
 */
export const VERTEX = `#version 300 es
in vec2 aPos; out vec2 vUv; uniform float uFlip;
void main(){ vUv = aPos*.5+.5; if(uFlip>.5) vUv.y = 1.-vUv.y; gl_Position = vec4(aPos,0.,1.); }`;

export const COMMON = `#version 300 es
precision highp float; precision highp int;
in vec2 vUv; out vec4 outColor;
uniform vec2 uRes; uniform float uT, uFrame, uFrames, uSeed, uAmount, uScale, uSoft, uAngle, uCycles;
uniform vec3 uC1, uC2;
const float PI = 3.14159265, TAU = 6.2831853;
// Integer hashing gives the same scatter on every graphics card.
uint mixBits(uint v){ v=v*747796405u+2891336453u; v=((v>>((v>>28u)+4u))^v)*277803737u; return (v>>22u)^v; }
float h21(vec2 p){ uint a=mixBits(floatBitsToUint(p.x+.0)+uint(uSeed)*7919u); return float(mixBits(a^floatBitsToUint(p.y+.0))>>8u)/16777216.; }
float h11(float n){ return h21(vec2(n,.5)); }
vec2 h22(vec2 p){ return vec2(h21(p),h21(p+71.7)); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float v=0.,a=.5; mat2 r=mat2(.8,.6,-.6,.8); for(int i=0;i<5;i++){ v+=a*vnoise(p); p=r*p*2.03+17.; a*=.5; } return v/.97; }
float aspect(){ return uRes.x/uRes.y; }
vec2 centered(vec2 uv){ return (uv-.5)*vec2(aspect(),1.); }
vec2 dir(){ float a=radians(uAngle); return vec2(cos(a),sin(a)); }
// Position across the frame along the chosen direction, 0 at one edge and 1 at the other.
float along(vec2 p){ vec2 d=dir(); return dot(p,d)/(abs(d.x)*aspect()+abs(d.y))+.5; }
float across(vec2 p){ vec2 d=dir(); return dot(p,vec2(-d.y,d.x)); }
float cut(float d,float a,float s){ return clamp((a*(1.+s)-d)/s,0.,1.); }
float softness(){ return mix(.004,.55,uSoft*uSoft); }
vec4 cover(float dIn,float dOut,float t){
  dIn=clamp(dIn,0.,1.); dOut=clamp(dOut,0.,1.); float s=softness();
  float m=cut(dIn,smoothstep(0.,.42,t),s)*(1.-cut(dOut,smoothstep(.58,1.,t),s));
  float lag=.02+.12*uAmount;
  float body=cut(dIn,smoothstep(lag,.45,t),s);
  float tail=cut(dOut,smoothstep(.55,1.-lag,t),s);
  return vec4(mix(mix(uC2,uC1,body),uC2,tail),m);
}
vec4 cover(float d,float t){ return cover(d,d,t); }
// Straight alpha for something that glows: full color, with brightness carried by alpha.
vec4 glow(vec3 c){ float a=clamp(max(c.r,max(c.g,c.b)),0.,1.); return vec4(a>0.001?min(c/a,1.):uC1,a); }
vec4 over(vec4 top,vec4 under){ float a=top.a+under.a*(1.-top.a); return vec4(a>0.001?(top.rgb*top.a+under.rgb*under.a*(1.-top.a))/a:top.rgb,a); }
`;

export const MAIN = `
void main(){ vec4 c=asset(vUv,uT); outColor=vec4(clamp(c.rgb,0.,1.),clamp(c.a,0.,1.)); }`;

export const TRANSITION_SHADERS: Record<string, string> = {
  slab: `vec4 asset(vec2 uv,float t){ return cover(along(centered(uv)),t); }`,
  ink: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float n=smoothstep(.22,.78,fbm(p*3.5*uScale+uSeed));
    float r=length(p)/length(vec2(aspect(),1.)*.5); return cover(mix(r,n,.55),mix(1.-r,n,.55),t); }`,
  iris: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float r=length(p)/length(vec2(aspect(),1.)*.5); return cover(1.-r,r,t); }`,
  blinds: `vec4 asset(vec2 uv,float t){ float q=along(centered(uv)); float n=max(2.,floor(9.*uScale)); float x=q*n;
    return cover(fract(x)*.7+floor(x)/n*.3,t); }`,
  blocks: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec2 id=floor(p*8.*uScale+100.); float q=along(p);
    float d=h21(id)*.65+q*.35; vec4 c=cover(d,t); c.rgb=mix(c.rgb,uC2,step(.86,h21(id+9.))*uAmount); return c; }`,
  dots: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv)*mat2(.8,.6,-.6,.8)*11.*uScale; float r=length(fract(p)-.5)/.7072; float q=along(centered(uv));
    return cover(r*.5+q*.5,(1.-r)*.5+q*.5,t); }`,
  glitch: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float k=floor(uFrame/2.); float row=floor(p.y*22.*uScale+50.);
    float wide=floor(p.x*3.+h11(row+k)*4.); float d=h21(vec2(row,wide)); vec4 c=cover(d,t);
    float pick=h21(vec2(row*1.7+k,wide+k)); c.rgb=pick<.3?uC2:pick<.42?vec3(1.):pick<.5?vec3(0.):uC1;
    c.rgb*=1.-.35*uAmount*step(.5,fract(p.y*160.)); return c; }`,
  burn: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float n=smoothstep(.2,.8,fbm(p*2.6*uScale+vec2(uSeed,t*.8)));
    float q=along(p); float d=mix(q,n,.6); vec4 c=cover(d,1.-d,t);
    float a=smoothstep(0.,.42,t),b=smoothstep(.58,1.,t); float heat=t<.5?clamp((a-d)*3.,0.,1.):clamp((1.-b-d)*3.+.2,0.,1.);
    c.rgb=mix(uC2,mix(uC1,vec3(1.),smoothstep(.55,1.,heat+n*.25*uAmount)),smoothstep(0.,.55,heat)); return c; }`,
  brush: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float w=across(p)*7.*uScale+50.; float row=floor(w);
    float edge=fbm(vec2(w*9.,row)); float q=along(p); float d=q*.5+h11(row)*.36+edge*.14;
    vec4 c=cover(d,t); c.rgb*=1.-.16*uAmount*fbm(vec2(w*14.,q*3.)); return c; }`,
  shards: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv)*4.5*uScale; vec2 i=floor(p),f=fract(p); float best=9.,second=9.; vec2 id=i;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 r=g+h22(i+g)-f; float d=dot(r,r); if(d<best){ second=best; best=d; id=i+g; } else if(d<second) second=d; }
    float q=along(centered(uv)); vec4 c=cover(h21(id+3.)*.5+q*.5,t); c.rgb*=1.-.25*uAmount*h21(id+11.); return c; }`,
  smoke: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec2 w=vec2(fbm(p*2.*uScale+t*.7),fbm(p*2.*uScale+9.-t*.5));
    float n=fbm(p*2.2*uScale+w*1.6); float d=mix(along(p),smoothstep(.25,.75,n),.6); vec4 c=cover(d,t);
    c.rgb=mix(uC1,uC2,smoothstep(.3,.75,n)*(.35+.5*uAmount)); return c; }`,
  clock: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); return cover(fract(atan(p.x,p.y)/TAU+uAngle/360.+1.),t); }`,
  streaks: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float w=across(p)*46.*uScale+200.; float row=floor(w); float q=along(p);
    float d=q*.42+h11(row)*.58; vec4 c=cover(d,t); c.rgb=mix(c.rgb,uC2,step(.62,h11(row+7.))*(.3+.6*uAmount)); return c; }`,
  flash: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv)-dir()*.35*vec2(aspect(),1.); float r=clamp(length(p)/(aspect()*.7+.7),0.,1.);
    vec4 c=cover(r*.8,1.-r*.8,t); float hot=smoothstep(1.,0.,r)*(1.-abs(t-.5)*1.2); c.rgb=mix(mix(uC2,uC1,1.-r),vec3(1.),hot*uAmount); return c; }`,
  chevron: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec2 d=dir(); float half_=.5*(abs(d.y)*aspect()+abs(d.x));
    float k=.45*uScale; float q=(along(p)+abs(across(p))/half_*k)/(1.+k); return cover(q,t); }`,
  wave: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float amp=.09; float w=sin(across(p)*7.*uScale+uSeed+t*4.)*.6+sin(across(p)*13.*uScale-t*5.)*.4;
    return cover((along(p)+w*amp+amp)/(1.+2.*amp),t); }`,
  diamonds: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec2 f=abs(fract(p*6.*uScale)-.5); float r=f.x+f.y; float q=along(p);
    return cover(r*.45+q*.55,(1.-r)*.45+q*.55,t); }`,
  spiral: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float r=length(p)/length(vec2(aspect(),1.)*.5); float a=atan(p.y,p.x)/TAU;
    float d=fract(a+r*2.*uScale); return cover(d*.6+(1.-r)*.4,d*.6+r*.4,t); }`,
  'paper-rip': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float q=along(p); float x=across(p)*8.*uScale;
    float tear=fbm(vec2(x*1.1,uSeed*.23))*.23 + vnoise(vec2(x*9.,7.))*.045;
    float d=clamp((q+tear-.04)/1.23,0.,1.); vec4 c=cover(d,1.-d,t);
    float a=smoothstep(0.,.42,t), b=smoothstep(.58,1.,t);
    float boundary=min(abs(a-d),abs(b-(1.-d))); float edge=exp(-boundary*90.);
    float fiber=fbm(vec2(x*35.,q*220.)); float crinkle=fbm(p*19.*uScale);
    c.rgb=mix(c.rgb,uC2,edge*(.5+.5*uAmount)); c.rgb*=.87+.10*crinkle+.07*fiber;
    return c; }`,
  'prism-sweep': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float q=along(p); float bend=sin(across(p)*3.2*uScale+uSeed*.23)*.12;
    float d=(q+bend+.12)/1.24; vec4 c=cover(d,1.-d,t);
    float focus=t<.5?smoothstep(0.,.42,t):1.-smoothstep(.58,1.,t);
    float edge=exp(-pow((d-focus)*12.,2.));
    vec3 spectral=.55+.45*cos(TAU*(vec3(.0,.32,.66)+d*4.5+across(p)*uScale));
    c.rgb=mix(c.rgb,mix(uC2,spectral,.55),edge*(.5+.45*uAmount));
    c.rgb=mix(c.rgb,vec3(1.),exp(-pow((d-focus)*45.,2.))*.55);
    return c; }`,
  'aperture-blade': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float sides=clamp(floor(6.*uScale),4.,12.);
    float angle=atan(p.y,p.x)+radians(uAngle)+uSeed*.035+(t-.5)*.8;
    float sector=TAU/sides; float facet=fract(angle/sector+.5);
    float r=length(p)*cos((facet-.5)*sector)/(.5*length(vec2(aspect(),1.)));
    float d=clamp(1.-r,0.,1.); vec4 c=cover(d,r,t);
    float metal=.3+.65*abs(sin((facet+.08)*PI)); float seam=1.-smoothstep(.0,.026,min(facet,1.-facet));
    c.rgb=mix(c.rgb,uC2,(seam*.7+.2*metal)*uAmount);
    c.rgb*=.52+.48*metal; return c; }`,
  'frost-growth': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); vec2 origin=dir()*.28; vec2 r=p-origin;
    float angle=atan(r.y,r.x); float branch=abs(cos(angle*3.+uSeed*.15));
    float n=fbm(p*7.*uScale); float fractal=pow(branch,8.)*(.25+.75*vnoise(p*15.*uScale));
    float d=clamp(length(r)/(.8*length(vec2(aspect(),1.)))-fractal*.25+n*.13,0.,1.);
    vec4 c=cover(d,1.-d,t); float ice=step(.73,fbm(p*65.*uScale));
    c.rgb=mix(c.rgb,uC2,clamp(fractal*.65+ice*.35*uAmount,0.,1.)); return c; }`,
  'silk-fold': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float q=along(p); float x=across(p);
    float fold=sin(x*14.*uScale+.8*sin(q*8.+uSeed*.15)+t*2.);
    float r=(q+.13*fold+.13)/1.26; vec4 c=cover(r,1.-r,t);
    float sheen=pow(max(0.,.5+.5*cos(x*14.*uScale+.8*sin(q*8.+uSeed*.15)+t*2.)),4.);
    float waves=.65+.35*cos(x*14.*uScale+t*2.+q*.7);
    c.rgb=mix(c.rgb,uC2,sheen*(.3+.65*uAmount)); c.rgb*=waves; return c; }`,
  'film-splice': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float q=along(p); float w=across(p);
    float cell=fract(w*9.*uScale+uSeed*.17); float hole=step(.25,cell)*(1.-step(.75,cell));
    float sprocket=(1.-smoothstep(.025,.065,min(q,1.-q)))*hole;
    float d=clamp(q*.92+.04+sin(w*9.+uSeed)*.03,0.,1.); vec4 c=cover(d,1.-d,t);
    float glowline=exp(-pow((q-(t<.5?t*2.:2.-t*2.))*14.,2.));
    float grit=h21(floor(uv*uRes*vec2(.4,.42)))*.1;
    c.rgb=mix(c.rgb,uC2,clamp((sprocket*.55+glowline*.75)*uAmount,0.,1.)); c.rgb*=.87+grit; return c; }`,
  'foam-front': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float q=along(p); float a=across(p);
    float swell=.12*sin(a*8.*uScale+uSeed*.31)+.06*fbm(p*14.*uScale);
    float d=(q+swell+.18)/1.36; vec4 c=cover(d,1.-d,t);
    float phase=t<.5?smoothstep(0.,.42,t):1.-smoothstep(.58,1.,t);
    float lace=fbm(p*49.*uScale+uSeed*.11);
    float foam=exp(-pow((d-phase)*11.,2.))*smoothstep(.25,.68,lace);
    c.rgb=mix(c.rgb,uC2,clamp(foam*(.45+.7*uAmount),0.,1.));
    c.rgb*=.88+.12*sin(p.x*11.+p.y*7.+t*4.); return c; }`,

  'defocus-veil': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float q=along(p); float softgrain=fbm(p*2.*uScale);
    float d=clamp(q*.7+softgrain*.3,0.,1.); vec4 c=cover(d,1.-d,t);
    vec3 col=vec3(0.); float sum=0.;
    for(int i=0;i<7;i++){float j=float(i);vec2 o=(h22(vec2(j,9.))-.5)*vec2(aspect(),1.);
      float r=(.13+.10*h11(j))*uScale;float g=exp(-dot(p-o,p-o)/(r*r*(.4+uSoft)));
      col+=mix(uC1,uC2,h11(j+6.))*g;sum+=g;}
    c.rgb=mix(c.rgb,col/max(sum,.001),clamp(sum*.55*uAmount,0.,.9));
    return c; }`,
  'radial-rush': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv)-dir()*.04;float r=length(p)/(.55*length(vec2(aspect(),1.)));
    float a=atan(p.y,p.x)/TAU;float angular=floor((a+.5)*max(16.,floor(130.*uScale)));
    float streak=h11(angular+uSeed);float d=clamp((1.-r)*.65+streak*.35,0.,1.);
    vec4 c=cover(d,1.-d,t);float streakLong=pow(max(0.,cos(r*11.-t*8.+streak*4.)),3.);
    c.rgb=mix(c.rgb,uC2,clamp(streakLong*pow(streak,4.)*uAmount,0.,1.));
    c.rgb*=.72+.28*streak;return c; }`,

};

export const OVERLAY_SHADERS: Record<string, string> = {
  grain: `vec4 asset(vec2 uv,float t){ vec2 g=floor(uv*uRes/max(1.,uRes.y/1080.*1.6*uScale)); float n=h21(g+uFrame*vec2(17.3,31.7))+h21(g*1.3+uFrame*vec2(41.,7.9))-1.;
    return vec4(vec3(step(0.,n)),abs(n)*.55*uAmount); }`,
  dust: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float k=floor(uFrame/2.); float a=0.,w=0.;
    for(int i=0;i<14;i++){ float fi=float(i)+k*19.; if(h11(fi*.71)>uAmount) continue; vec2 c=(vec2(h21(vec2(fi,.3)),h21(vec2(fi,.7)))-.5)*vec2(aspect(),1.);
      vec2 q=p-c; float an=h21(vec2(fi,2.))*TAU; q=mat2(cos(an),sin(an),-sin(an),cos(an))*q; q.y+=sin(q.x*40.+fi)*.004;
      float hair=step(.72,h21(vec2(fi,5.))); vec2 size=mix(vec2(.0016,.0013)*(1.+3.*h21(vec2(fi,4.))),vec2(.035,.0009),hair)*uScale;
      float m=1.-smoothstep(.6,1.,length(q/size)); a=max(a,m*(.5+.5*h21(vec2(fi,8.)))); w=max(w,m*step(.35,h21(vec2(fi,6.)))); }
    return vec4(mix(uC2,uC1,w),a); }`,
  scratches: `vec4 asset(vec2 uv,float t){ float a=0.; for(int i=0;i<7;i++){ float fi=float(i); float k=floor(uFrame/(2.+fi)); if(h11(fi*7.+k)>uAmount*.7) continue;
      float x=h11(fi*3.+k*1.3)+.0012*sin(uv.y*30.+k); float w=(.0004+.0009*h11(fi+k))*uScale/aspect()*1.6; a=max(a,(1.-smoothstep(w*.5,w,abs(uv.x-x)))*(.35+.65*vnoise(vec2(uv.y*9.,k+fi)))); }
    return vec4(uC1,a); }`,
  leak: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float a=TAU*t*uCycles; vec3 c=vec3(0.);
    for(int i=0;i<4;i++){ float fi=float(i); vec2 o=dir()*vec2(aspect(),1.)*(.45+.12*sin(a+fi*1.7))+vec2(-dir().y,dir().x)*(.5*sin(a*(i%2==0?1.:-1.)+fi*2.1));
      float g=exp(-dot(p-o,p-o)*(2.2+fi*1.3)/(uScale*uScale)); c+=mix(uC1,uC2,fi/3.)*g*(.55+.25*sin(a*2.+fi*2.6)); }
    return glow(c*uAmount*1.25); }`,
  bokeh: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec4 acc=vec4(uC1,0.);
    for(int i=0;i<34;i++){ float fi=float(i); float r=(.04+.09*h21(vec2(fi,1.)))*uScale; vec2 c=(vec2(h21(vec2(fi,2.)),h21(vec2(fi,3.)))-.5)*vec2(aspect(),1.)*1.15;
      float ph=TAU*(t*uCycles+h21(vec2(fi,4.))); c+=vec2(sin(ph),cos(ph))*.05*(.4+h21(vec2(fi,6.))); float d=length(p-c)/r;
      float disc=1.-smoothstep(1.-.08-.6*uSoft,1.,d); float ring=.55+.45*smoothstep(.55,.95,d); float tw=.35+.65*pow(.5+.5*sin(ph*2.+fi),2.);
      acc=over(vec4(mix(uC1,uC2,h21(vec2(fi,7.))),disc*ring*tw*.8*uAmount),acc); }
    return acc; }`,
  snow: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float a=0.;
    for(int i=0;i<220;i++){ float fi=float(i); if(fi>220.*uAmount) break; float z=h21(vec2(fi,1.)); float n=floor(1.+z*2.)*uCycles; float y=fract(h21(vec2(fi,2.))-t*n)*1.2-.6;
      float x=(h21(vec2(fi,3.))-.5)*aspect()*1.1+.05*sin(TAU*(t*uCycles+h21(vec2(fi,4.)))); float r=(.0028+.011*z*z)*uScale;
      a=max(a,(1.-smoothstep(r*(.2+.5*(1.-uSoft)),r,length(p-vec2(x,y))))*(.45+.55*z)); }
    return vec4(uC1,a); }`,
  rain: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); p.x+=p.y*tan(radians(clamp(uAngle,-40.,40.))); float a=0.;
    for(int i=0;i<200;i++){ float fi=float(i); if(fi>200.*uAmount) break; float z=h21(vec2(fi,1.)); float n=floor(5.+z*5.)*uCycles; float y=fract(h21(vec2(fi,2.))-t*n)*1.5-.75;
      float x=(h21(vec2(fi,3.))-.5)*aspect()*1.5; float len=(.05+.12*z)*uScale; vec2 q=p-vec2(x,y); float body=(1.-smoothstep(.0006,.0018*(.6+z),abs(q.x)))*smoothstep(-len,len,q.y)*step(abs(q.y),len);
      a=max(a,body*(.2+.5*z)); }
    return vec4(uC1,a); }`,
  embers: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec3 c=vec3(0.);
    for(int i=0;i<110;i++){ float fi=float(i); if(fi>110.*uAmount) break; float z=h21(vec2(fi,1.)); float life=fract(h21(vec2(fi,2.))+t*floor(1.+z*2.)*uCycles);
      float ph=TAU*h21(vec2(fi,5.)); vec2 q=p-vec2((h21(vec2(fi,3.))-.5)*aspect()*1.1+.09*sin(life*7.+ph),life*1.25-.62); float r=(.0022+.005*z)*uScale; float d=length(q);
      float fl=(.55+.45*sin(life*70.+ph))*smoothstep(0.,.1,life)*(1.-smoothstep(.6,1.,life));
      c+=mix(uC2,uC1,z)*fl*((1.-smoothstep(r*.4,r,d))*1.4+exp(-d*d/(r*r*14.))*.35); }
    return glow(c); }`,
  confetti: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec4 acc=vec4(uC1,0.);
    for(int i=0;i<120;i++){ float fi=float(i); if(fi>120.*uAmount) break; float z=h21(vec2(fi,1.)); float n=floor(1.+z*2.)*uCycles; float f=fract(h21(vec2(fi,2.))-t*n);
      vec2 c=vec2((h21(vec2(fi,3.))-.5)*aspect()*1.1+.05*sin(TAU*(f*2.+z)),f*1.3-.65); float an=TAU*(f*(2.+3.*z)+h21(vec2(fi,4.))); vec2 q=mat2(cos(an),sin(an),-sin(an),cos(an))*(p-c);
      vec2 s=vec2(.015,.0095*(.25+.75*abs(cos(an*1.7))))*uScale*(.7+.6*z); vec2 e=abs(q)-s; float m=1.-smoothstep(0.,.0015,max(e.x,e.y));
      float k=h21(vec2(fi,6.)); vec3 col=k<.4?uC1:k<.8?uC2:vec3(1.); acc=over(vec4(col*(.78+.22*cos(an)),m),acc); }
    return acc; }`,
  tape: `vec4 asset(vec2 uv,float t){ vec4 line=vec4(0.,0.,0.,(.5+.5*sin(uv.y*uRes.y*PI/max(2.,uRes.y/360.)))*.16*uAmount);
    float band=fract(uv.y+t*uCycles); float tr=smoothstep(.0,.03,band)*(1.-smoothstep(.05,.11,band)); float n=h21(vec2(floor(uv.x*220.),floor(uv.y*260.)+uFrame*13.));
    vec4 noise=vec4(vec3(.85),tr*step(.45,n)*.75*uAmount); float bottom=(1.-smoothstep(.0,.035,uv.y+.008*sin(uFrame*1.3)))*step(.35,h21(vec2(floor(uv.x*90.),uFrame)));
    vec4 tint=vec4(mix(uC1,uC2,vnoise(vec2(uv.y*7.,floor(uFrame/3.)))),.09*uAmount); return over(vec4(vec3(1.),bottom*.7*uAmount),over(noise,over(line,tint))); }`,
  screen: `vec4 asset(vec2 uv,float t){ float n=max(120.,floor(300./uScale)); float l=.5+.5*sin(uv.y*n*TAU); float roll=.5+.5*sin(TAU*(uv.y-t*uCycles));
    vec2 q=uv-.5; float v=smoothstep(.45,.95,length(q*1.25)); return over(vec4(uC1,roll*.05*uAmount),vec4(0.,0.,0.,clamp(l*.42*uAmount+v*.75*uAmount,0.,1.))); }`,
  vignette: `vec4 asset(vec2 uv,float t){ vec2 q=(uv-.5)*2.; q=pow(abs(q),vec2(2.4)); float v=q.x+q.y; float b=1.+.03*sin(TAU*t*uCycles);
    return vec4(uC1,smoothstep(mix(.9,.05,uSoft),2.05,v*b*uScale)*uAmount); }`,
  bars: `vec4 asset(vec2 uv,float t){ float a=aspect(); float target=uScale; float h=a<target?(1.-a/target)*.5:0.; float w=a>target?(1.-target/a)*.5:0.;
    float m=max(step(uv.y,h)+step(1.-h,uv.y),step(uv.x,w)+step(1.-w,uv.x)); return vec4(uC1,clamp(m,0.,1.)*step(.0001,h+w)*uAmount); }`,
  finder: `float box(vec2 p,vec2 s){ vec2 d=abs(p)-s; return max(d.x,d.y); }
    vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec2 e=vec2(aspect(),1.)*.5-.07; vec2 c=abs(p); float w=.0022*uScale; float m=0.;
      m=max(m,step(box(c-vec2(e.x-.045,e.y),vec2(.045,w)),0.)); m=max(m,step(box(c-vec2(e.x,e.y-.045),vec2(w,.045)),0.));
      m=max(m,step(box(p,vec2(.028,w*.7)),0.)); m=max(m,step(box(p,vec2(w*.7,.028)),0.)); m*=.9*uAmount;
      vec2 r=p-vec2(-e.x+.04,e.y-.05); float on=step(fract(t*max(1.,uCycles*4.)),.5); float dotm=(1.-smoothstep(.011,.013,length(r)))*on; return over(vec4(uC2,dotm),vec4(uC1,m)); }`,
  flare: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float a=TAU*t*uCycles; vec2 o=vec2(sin(a)*aspect()*.38,.16+.04*cos(a)); vec2 q=p-o; float s=uScale;
      vec3 c=uC1*exp(-abs(q.y)*150./s)*exp(-abs(q.x)*1.5/s)*.95; c+=uC1*exp(-abs(q.y)*26./s)*exp(-abs(q.x)*3.)*.22; c+=vec3(1.)*exp(-dot(q,q)*420./(s*s)); c+=uC2*exp(-dot(q,q)*16./(s*s))*.42;
      for(int i=1;i<5;i++){ float fi=float(i); vec2 g=p+o*(.35*fi); float r=.02+.018*fi; float d=length(g)/(r*s); c+=mix(uC1,uC2,fi/4.)*(1.-smoothstep(.85,1.,d))*(.25+.75*d*d)*.13; }
      return glow(c*uAmount); }`,
  fog: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv)*1.6*uScale; vec2 v=dir()*1.4*uCycles; float a=fbm(p+v*t+fbm(p*1.7+v*t)*.6),b=fbm(p+v*(t-1.)+fbm(p*1.7+v*(t-1.))*.6);
      float n=mix(a,b,t); n=smoothstep(.34,.78,n/ mix(1.,.93,4.*t*(1.-t))); float low=mix(1.,1.-smoothstep(.1,.95,uv.y),uSoft); return vec4(mix(uC2,uC1,n),n*low*uAmount); }`,
  sparkle: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); vec3 c=vec3(0.); for(int i=0;i<34;i++){ float fi=float(i); if(fi>34.*uAmount) break;
      vec2 o=(vec2(h21(vec2(fi,1.)),h21(vec2(fi,2.)))-.5)*vec2(aspect(),1.); vec2 q=abs(p-o); float tw=pow(max(0.,sin(TAU*(t*uCycles+h21(vec2(fi,3.))))),6.); float r=(.02+.05*h21(vec2(fi,4.)))*uScale*tw+.0001;
      float star=max(0.,1.-(sqrt(q.x/r)+sqrt(q.y/r))); c+=mix(uC1,uC2,h21(vec2(fi,5.)))*(star*2.6+exp(-dot(q,q)/(r*r*.12))*.8)*tw; } return glow(c); }`,
  gate: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float k=floor(uFrame/2.); p+=(vec2(h11(k),h11(k+.5))-.5)*.004*uAmount; vec2 e=vec2(aspect(),1.)*.5-.045*uScale; float r=.045;
      float d=length(max(abs(p)-e+r,0.))-r; d+=(fbm(p*26.+k*.13)-.5)*.007*uAmount; float m=smoothstep(-.0015,.0025,d); float rim=smoothstep(-.02,0.,d)*(1.-m); return over(vec4(uC1,m),vec4(uC2,rim*.35)); }`,
  rays: `vec4 asset(vec2 uv,float t){ vec2 o=vec2(.5)+dir()*.62; vec2 q=(uv-o)*vec2(aspect(),1.); float a=atan(q.y,q.x); float ph=TAU*t*uCycles; float n=0.;
      n+=.5+.5*sin(a*17.*uScale+sin(ph)*1.3+uSeed); n*=.5+.5*sin(a*29.*uScale-cos(ph)*1.1); n+=.35*(.5+.5*sin(a*7.*uScale+sin(ph+1.)*.8)); float f=exp(-length(q)*1.25); return glow(mix(uC2,uC1,f)*n*f*1.7*uAmount); }`,
  lines: `vec4 asset(vec2 uv,float t){ vec2 p=centered(uv); float k=floor(uFrame/2.); float a=(atan(p.y,p.x)/TAU+.5)*floor(110.*uScale); float id=floor(a); float r=length(p)/length(vec2(aspect(),1.)*.5);
      float on=step(1.-uAmount*.6,h21(vec2(id,k))); float start=.42+.4*h21(vec2(id+5.,k)); float w=smoothstep(start,1.1,r)*.5; return vec4(uC1,on*(1.-smoothstep(w*.75,w+.0001,abs(fract(a)-.5)))*step(start,r)); }`,
  aurora: `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); vec2 d=dir(); p=mat2(d.x,d.y,-d.y,d.x)*p;
    float phase=TAU*t*uCycles+uSeed*.13; vec3 c=vec3(0.);
    for(int i=0;i<4;i++){ float j=float(i);
      float wave=.16*sin(p.x*(3.+j*.8)+phase+j*1.6)+.05*sin(p.x*8.-phase+j);
      float band=abs(p.y-.33+j*.065-wave);
      float width=mix(.018,.072,uSoft)*uScale;
      float plume=exp(-band/width)*(.45+.55*fbm(vec2(p.x*10.+sin(phase),p.y*2.+j)));
      c+=mix(uC1,uC2,j/3.)*plume*(.63+.15*sin(phase+j)); }
    return glow(c*uAmount*1.75); }`,
  caustics: `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv)*9.*uScale; float a=TAU*t*uCycles+uSeed*.19; vec2 f=p+vec2(sin(a),cos(a))*.32;
    vec2 cell=floor(f); float first=10.,second=10.;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 id=cell+vec2(x,y);
      vec2 loc=id+.5+.35*sin(a+TAU*h22(id)); float k=length(loc-f);
      if(k<first){second=first;first=k;}else second=min(second,k);}
    float ridge=exp(-pow((second-first)/mix(.035,.18,uSoft),2.));
    float fine=.55+.45*vnoise(p*1.4+sin(a)); return glow(mix(uC1,uC2,fine)*ridge*fine*uAmount*.78); }`,
  condensation: `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); vec4 c=vec4(uC1,0.);
    for(int i=0;i<48;i++){ float j=float(i); if(j>48.*uAmount) break;
      float z=h11(j+14.); float life=fract(h11(j+24.)-t*floor(1.+z*2.)*uCycles);
      vec2 o=vec2((h11(j+34.)-.5)*aspect()*1.08,life*1.1-.55);
      float r=(.007+.025*z*z)*uScale; vec2 q=(p-o)/vec2(r,r*1.4); float rr=length(q);
      float ring=exp(-pow((rr-.83)/mix(.05,.2,uSoft),2.));
      float glint=exp(-dot(q-vec2(-.35,.42),q-vec2(-.35,.42))*11.);
      float trail=exp(-abs(q.x)*8.)*smoothstep(.8,2.1,q.y)*(1.-smoothstep(2.2,4.5,q.y));
      c=over(vec4(mix(uC2,uC1,glint+.2),clamp(ring*.36+glint*.65+trail*.10,0.,1.)*(.45+.55*z)),c);}
    return c; }`,
  'prism-reflections': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); vec2 d=dir(); p=mat2(d.x,d.y,-d.y,d.x)*p;
    float a=TAU*t*uCycles+uSeed*.19; vec3 col=vec3(0.);
    for(int i=0;i<6;i++){ float j=float(i); float x=-.27+j*.105+.15*sin(a+j*.6);
      float w=(.012+j*.006+uSoft*.045)*uScale;
      float strip=exp(-pow((p.x-x-.15*p.y)/w,2.))*exp(-pow((p.y+.15*sin(a+j))/.62,2.));
      vec3 spectrum=.55+.45*cos(TAU*(vec3(.02,.35,.68)+j*.16));
      col+=mix(mix(uC1,uC2,j/5.),spectrum,.4)*strip*(.40+.18*sin(a+j)); }
    return glow(col*uAmount*.8); }`,
  fireworks: `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); vec3 total=vec3(0.);
    for(int i=0;i<4;i++){ float j=float(i); float life=fract(t*uCycles+j*.27+h11(j));
      vec2 o=vec2((h11(j+9.)-.5)*aspect()*.76,(h11(j+45.)-.5)*.56);
      vec2 q=p-o; float ring=.015+life*.30*uScale; float angle=atan(q.y,q.x);
      float rays=abs(cos(angle*(11.+floor(h11(j+3.)*9.))+j));
      float spokes=pow(rays,18.); float radius=length(q); float glowWidth=mix(.005,.035,uSoft);
      float m=exp(-pow((radius-ring)/glowWidth,2.))*spokes;
      float tail=exp(-pow((radius-ring*.7)/(glowWidth*2.),2.))*pow(rays,10.)*.24;
      float fade=smoothstep(.0,.08,life)*(1.-smoothstep(.42,.95,life));
      total+=mix(uC1,uC2,h11(j+12.))*(m+tail)*fade;}
    return glow(total*uAmount); }`,
  pollen: `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); vec4 c=vec4(uC1,0.);
    for(int i=0;i<75;i++){ float j=float(i); if(j>75.*uAmount) break;
      float z=h11(j+3.); float ph=TAU*(t*uCycles+h11(j+7.));
      vec2 o=vec2((h11(j+2.)-.5)*aspect()*1.17+.08*sin(ph),fract(h11(j+9.)+t*uCycles)*1.3-.65);
      float r=(.002+.008*z)*uScale; float d=length(p-o)/r;
      float dotm=1.-smoothstep(mix(.4,.05,uSoft),1.2,d);
      float halo=exp(-d*d*.16)*uSoft*.28;
      c=over(vec4(mix(uC2,uC1,z),clamp(dotm*.8+halo,0.,1.)*(.4+.6*z)),c);}
    return c; }`,
  'holo-waves': `vec4 asset(vec2 uv,float t){
    vec2 p=centered(uv); float ph=TAU*t*uCycles+uSeed*.23;
    float a=sin((p.x*6.+p.y*13.)*uScale+ph)*.08;
    float b=sin((p.x*10.-p.y*8.)*uScale-ph)*.06;
    float field=p.y+a+b; float band=abs(sin(field*43.*uScale+ph));
    float luminous=exp(-pow(band/mix(.045,.3,uSoft),2.));
    float nodes=.35+.65*pow(.5+.5*sin(p.x*11.+p.y*7.+ph),2.);
    return glow(mix(uC1,uC2,nodes)*luminous*nodes*uAmount*.65); }`,

};

/** Demo footage and the final preview picture: footage, then the look, then the effect on top. */
export const COMPOSITE = `
uniform sampler2D uAsset, uFootage; uniform highp sampler3D uLut; uniform float uHasAsset,uHasFootage,uHasLut,uSplit,uScene,uClock; uniform vec2 uFootageSize;
float ridge(float x,float s,float h){ return h*(.5+.5*fbm(vec2(x*s+4.,s)))+.0; }
vec3 dusk(vec2 uv){ float a=aspect(); vec2 p=vec2((uv.x-.5)*a,uv.y); vec3 c=mix(vec3(.96,.63,.42),vec3(.22,.34,.56),smoothstep(.38,1.,uv.y)); c=mix(c,vec3(.98,.80,.56),exp(-pow((uv.y-.45)*7.,2.))*.7);
  vec2 sun=p-vec2(.16,.56); c+=vec3(1.,.72,.42)*exp(-dot(sun,sun)*14.)*.5; c=mix(c,vec3(1.,.95,.83),1.-smoothstep(.05,.053,length(sun)));
  float cl=fbm(vec2(p.x*2.2+uClock*.02,uv.y*9.)); c=mix(c,vec3(1.,.83,.72),smoothstep(.56,.8,cl)*smoothstep(.55,.8,uv.y)*.55);
  float m1=.36+ridge(p.x,2.1,.24); c=mix(c,vec3(.45,.43,.55),smoothstep(.003,-.003,uv.y-m1)); float m2=.26+ridge(p.x+3.,3.2,.2); c=mix(c,vec3(.24,.27,.36),smoothstep(.003,-.003,uv.y-m2));
  if(uv.y<.30){ vec2 r=vec2(p.x,.60-uv.y); float w=sin(uv.y*190.+uClock*1.2+p.x*6.)*.5+.5; vec3 wa=mix(vec3(.17,.25,.34),vec3(.93,.62,.42),smoothstep(.0,.30,uv.y)*.75); wa+=vec3(1.,.70,.4)*exp(-abs(p.x-.16)*9.)*w*.42; c=mix(c,wa,smoothstep(.30,.297,uv.y)); }
  float g=.095+.035*sin(p.x*3.+1.); c=mix(c,vec3(.13,.17,.11)+.05*fbm(p*30.),smoothstep(.003,-.003,uv.y-g));
  vec2 q=p-vec2(-.17,.085); float tent=max(abs(q.x)*1.25+q.y-.15,-q.y); vec3 tc=mix(vec3(.86,.35,.17),vec3(.97,.60,.27),smoothstep(-.02,.05,q.x)); c=mix(c,tc,smoothstep(.002,-.002,tent)); float door=max(abs(q.x)*3.4+q.y-.115,-q.y); return mix(c,vec3(1.,.87,.56),smoothstep(.002,-.002,door)); }
vec3 city(vec2 uv){ float a=aspect(); vec2 p=vec2((uv.x-.5)*a,uv.y); vec3 c=mix(vec3(.16,.13,.30),vec3(.04,.06,.14),smoothstep(.3,1.,uv.y)); c+=vec3(.8,.3,.45)*exp(-uv.y*3.2)*.42;
  for(int l=0;l<3;l++){ float fl=float(l); float w=5.+fl*2.; float x=p.x*w+fl*7.3; float id=floor(x); float h=(.62-.13*fl)*(.45+.55*h21(vec2(id,fl+2.))); if(uv.y<h){ vec3 b=mix(vec3(.10,.10,.20),vec3(.035,.035,.075),fl/2.); vec2 g=vec2(fract(x)*4.,uv.y*w*7.); vec2 gi=floor(g),gf=fract(g);
    float lit=step(.62,h21(gi+id*13.+fl*31.))*step(.22,gf.x)*step(gf.x,.78)*step(.25,gf.y)*step(gf.y,.75); b+=mix(vec3(1.,.73,.38),vec3(.45,.8,1.),step(.72,h21(gi+id)))*lit*(.5+.25*fl); c=b; } }
  return c+vec3(.9,.45,.3)*exp(-abs(uv.y-.05)*30.)*(.3+.3*sin(p.x*20.+uClock)); }
vec3 footage(vec2 uv){ if(uHasFootage>.5){ float fa=uFootageSize.x/uFootageSize.y,a=aspect(); vec2 q=uv-.5; if(fa>a) q.x*=a/fa; else q.y*=fa/a; return texture(uFootage,q+.5).rgb; } return clamp(uScene>.5?city(uv):dusk(uv),0.,1.); }
void main(){ vec3 c=footage(vUv);
  if(uHasLut>.5 && vUv.x>=uSplit){ float n=float(textureSize(uLut,0).x); c=texture(uLut,c*(n-1.)/n+.5/n).rgb; }
  if(uHasLut>.5 && uSplit>0. && abs(vUv.x-uSplit)<1./uRes.x) c=vec3(1.);
  if(uHasAsset>.5){ vec4 a=texture(uAsset,vUv); c=mix(c,a.rgb,a.a); } outColor=vec4(c,1.); }`;
