/** Shaders of the 3D scene engine. Written for CLIPEX; no outside assets. */

export const POST_VERTEX = 'varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}';

/** Lighting, canyon shape and haze shared by every material. */
export const COMMON = `
precision highp float;
uniform vec3 uL,uSun,uSky,uBounce,uCam; uniform float uT,uD,uG,uH,uR,uClip,uDisk; uniform sampler2D uNoise;
float cx(float z){return 60.*sin(z*.0035)+26.*sin(z*.0091+1.3);}
float hw(float z){return 43.+6.*sin(z*.006+2.);}
float rim(float z){return 80.+18.*sin(z*.004+.5)+9.*sin(z*.013);}
float hs(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return vn(p)*.53+vn(p*2.1+7.)*.27+vn(p*4.3+3.)*.13+vn(p*8.7)*.07;}
float lit(vec3 p){float o=0.;for(int i=1;i<9;i++){float s=9.*pow(float(i),1.55);vec3 q=p+uL*s;float H=rim(q.z);
 float d=abs(q.x-cx(q.z))-hw(q.z)-10.-q.y*.22;o=max(o,min(smoothstep(0.,9.,d),smoothstep(0.,14.,H-q.y)));}return 1.-o;}
vec3 hazeCol(vec3 d){float m=max(dot(d,uL),0.);
 vec3 g=mix(vec3(.62,.36,.31),vec3(1.05,.62,.36),pow(m,3.))+vec3(1.3,.7,.28)*pow(m,14.)*.55;return mix(vec3(.55,.72,.92),g,uG);}
vec3 fog(vec3 c,vec3 p){vec3 v=p-uCam;float l=length(v);float k=mix(.00012,.00115,uH)*exp(-max(p.y+uCam.y,0.)*.0045);
 return mix(c,hazeCol(v/l),1.-exp(-l*k));}
`;

/** Displacement mapping: flat walls pushed into ledges, buttresses and cracks. */
export const ROCK_VERTEX = `
#ifdef SPIRE
uniform vec4 uS;
#endif
varying vec3 vP,vN; varying float vLit,vAO,vSide;
float gAO;
vec3 S(float a,float v,float s){
#ifdef SPIRE
 float h=mix(-6.,uS.w,min(v*1.12,1.)),t=clamp(h/uS.w,0.,1.),cap=max(v*1.12-1.,0.)/.12;
 float an=a*6.28318; vec2 d=vec2(cos(an),sin(an));
 float n=fb(d*1.6+vec2(uS.x*.1,h*.05)), l=vn(vec2(h*.5,uS.x));
 float r=uS.z*(1.25-.5*t+.28*smoothstep(.72,.9,t)+(n-.5)*.9+(l-.5)*.3); gAO=n;
 float r0=uS.z*(1.-.2*t); r=mix(r0,r,uD)*(1.-cap);
 return vec3(uS.y+d.x*r,h+cap*1.5,uS.x+d.y*r);
#else
 float z=a,H=rim(z),k=min(v/.74,1.),pl=max(v-.74,0.)/.26,sd=s*37.;
 float h=mix(-6.,H,k),t=clamp(h/H,0.,1.);
 float f=t*5.+vn(vec2(z*.011,sd))*1.3, st=(floor(f)+smoothstep(.5,1.,fract(f)))*5.6;
 float big=fb(vec2(z*.015+sd,h*.007)), med=fb(vec2(z*.075+sd,h*.055)), led=vn(vec2(h*.55,z*.012+sd));
 float crack=1.-smoothstep(0.,.13,abs(vn(vec2(z*.05+sd,h*.006))-.5));
 float o=st+12.*smoothstep(0.,.2,t)+(big-.5)*40.+(med-.5)*10.+(led-.5)*3.6*uD+crack*6.;
 gAO=clamp(.35+(1.-med)*.75-crack*.45,0.,1.);
 float y=h+k*k*(fb(vec2(z*.03,sd+pl*4.))-.5)*16.;
 float ox=pl*pl*620.; y+=smoothstep(.5,.62,fb(vec2(z*.004+sd,pl*3.)))*54.*smoothstep(.1,.4,pl);
 float b=hs(vec2(floor(z/30.),sd)); float o0=b*20.+4.; float y0=h+k*(b-.5)*34.;
 return vec3(cx(z)+s*(hw(z)+mix(o0,o,uD)+ox),mix(y0,y,uD),z);
#endif
}
#ifndef SPIRE
uniform float uZ0;
#endif
void main(){float a=position.x,v=position.y,s=position.z,e=.012;
#ifndef SPIRE
 a+=uZ0; e=1.6;
#endif
 vec3 p=S(a,v,s);vAO=gAO;vec3 da=S(a+e,v,s)-p,dv=S(a,v+(v>.98?-.006:.006),s)-p;if(v>.98)dv=-dv;
 vec3 n=cross(da,dv);n/=max(length(n),1e-5);
#ifdef SPIRE
 vec3 r=vec3(p.x-uS.y,2.,p.z-uS.x);
#else
 vec3 r=vec3(-s*.5,1.,0.);
#endif
 if(dot(n,r)<0.)n=-n; vN=n;vP=p;vSide=s;vLit=lit(p+n*3.);
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;

export const ROCK_FRAGMENT = `
varying vec3 vP,vN; varying float vLit,vAO,vSide;
void main(){ if(uClip>.5&&vP.y<-.05)discard;
 vec3 V=vP-uCam;float dist=length(V);
 vec3 fn=normalize(cross(dFdx(vP),dFdy(vP)));if(dot(fn,vN)<0.)fn=-fn;
 vec3 N=normalize(mix(fn,normalize(vN),.25+.6*uD));
 float up=smoothstep(.55,.85,N.y);
 vec2 c=mix(vec2(vP.z+vP.x*.6,vP.y*1.7),vP.xz,step(.5,up))*.035;
 float e=.006, f=uD*(1.-smoothstep(120.,520.,dist));
 #define HT(q) (texture2D(uNoise,q).r*.6+texture2D(uNoise,(q)*3.7).g*.28+texture2D(uNoise,(q)*13.).b*.12)
 float h0=HT(c),hx=HT(c+vec2(e,0)),hy=HT(c+vec2(0,e));
 vec3 g=mix(vec3(0,(hy-h0)*1.7,(hx-h0)),vec3(hx-h0,0.,hy-h0),step(.5,up));
 N=normalize(N-g*7.*f);
 float w=(texture2D(uNoise,vP.zx*.004).g-.5)*9.+3.*sin(vP.z*.012);
 float y=vP.y+w; float b=texture2D(uNoise,vec2(y*.011,.37)).r, b2=texture2D(uNoise,vec2(y*.06,.81)).g;
 vec3 col=mix(vec3(.40,.135,.065),vec3(.66,.34,.19),smoothstep(.3,.55,b));
 col=mix(col,vec3(.80,.60,.42),smoothstep(.62,.78,b));
 col=mix(col,vec3(.46,.19,.15),smoothstep(.55,.75,b2)*.6);
 col*=.72+.5*h0;
 float vs=texture2D(uNoise,vec2(vP.z*.022,vP.y*.0025)).b;col*=mix(1.,.5,smoothstep(.6,.85,vs)*(1.-up));
 col=mix(col,vec3(.55,.33,.2)*(.7+.5*h0),up*.65);
 col*=mix(.42,1.,smoothstep(.2,2.6,vP.y+h0*1.5));
 vec3 flat_=mix(vec3(.55,.20,.07),vec3(.72,.33,.12),hs(vec2(floor(vP.z/30.),vSide)));flat_=mix(flat_,vec3(.75,.52,.24),up);
 col=mix(flat_,col,uD);
 float ao=mix(1.,vAO,uD)*mix(.7,1.,smoothstep(0.,40.,vP.y));
 float nl=max(dot(N,uL),0.);
 vec3 L=uSun*nl*vLit+mix(uBounce,uSky,N.y*.5+.5)*ao+uBounce*.6*ao*max(0.,N.x*sign(uL.x)*-1.);
 gl_FragColor=vec4(fog(col*L,vP),1.);}`;

export const SKY_VERTEX = `varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*100.,1.);gl_Position=p.xyww;}`;

export const SKY_FRAGMENT = `varying vec3 vD;
void main(){vec3 d=normalize(vD);float y=max(d.y,0.),m=max(dot(d,uL),0.);
 vec3 g=mix(vec3(1.02,.56,.33),vec3(.56,.33,.40),smoothstep(0.,.28,y));g=mix(g,vec3(.17,.17,.34),smoothstep(.18,.8,y));
 g+=vec3(1.5,.72,.25)*pow(m,7.)*.55+vec3(2.6,1.5,.7)*pow(m,60.)*.7;
 vec3 n=mix(vec3(.55,.75,.95),vec3(.10,.30,.72),smoothstep(0.,.6,y));
 vec2 q=d.xz/(d.y+.16);float c=texture2D(uNoise,q*vec2(.05,.11)+uT*.0006).r*.62+texture2D(uNoise,q*vec2(.16,.4)).g*.38;
 float cl=smoothstep(.5,.78,c)*smoothstep(.02,.16,d.y);
 vec3 cg=mix(vec3(.62,.32,.34),vec3(2.1,1.0,.45),pow(m,2.5)*.9+.12);
 g=mix(g,cg,cl*.75);n=mix(n,vec3(.95),cl*.6);
 vec3 col=mix(n,g,uG);col+=uDisk*mix(vec3(8.),vec3(26.,15.,7.),uG)*smoothstep(.99955,.9998,dot(d,uL));
 col=mix(col,hazeCol(d),uH*.75*exp(-y*9.));
 gl_FragColor=vec4(col,1.);}`;

export const WATER_VERTEX = `varying vec3 vP;varying vec4 vR;uniform mat4 uTM;
void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vR=uTM*w;gl_Position=projectionMatrix*viewMatrix*w;}`;

/** Planar reflections, wake and foam. */
export const WATER_FRAGMENT = `
varying vec3 vP;varying vec4 vR;uniform sampler2D uRef;uniform vec3 uJ;uniform float uJd,uSp;
float wh(vec2 p){return texture2D(uNoise,p*.011+vec2(0.,uT*.012)).r*1.3+texture2D(uNoise,p*.037+vec2(uT*.017,uT*.02)).g*.55+texture2D(uNoise,p*.13-vec2(uT*.03,0.)).b*.2;}
void main(){vec3 V=vP-uCam;float dist=length(V);V/=dist;vec2 p=vP.xz;
 float e=.35,h=wh(p);vec2 g=vec2(wh(p+vec2(e,0.))-h,wh(p+vec2(0.,e))-h)/e;
 float bk=vP.z-uJ.z, lx=vP.x-(uJ.x-uJd*bk), low=smoothstep(20.,5.,uJ.y)*uSp;
 float sp=2.2+max(bk,0.)*.085, wk=low*smoothstep(-2.,7.,bk)*exp(-max(bk,0.)*.016);
 float edge=exp(-pow((abs(lx)-sp)/(.8+bk*.02),2.))*wk, mid=exp(-pow(lx/(sp*.8),2.))*wk;
 float fn=texture2D(uNoise,p*vec2(.21,.09)).r;
 g+=vec2(sign(lx)*edge*.35,0.)+(fn-.5)*mid*.5;
 vec3 N=normalize(vec3(-g.x*.55,1.,-g.y*.55));
 float fr=.03+.97*pow(1.-max(dot(-V,N),0.),4.2);
 vec2 uv=vR.xy/vR.w+N.xz*vec2(.13,.2)*(1./(1.+dist*.004));
 vec3 ref=min(texture2D(uRef,uv).rgb,vec3(1.7));
 float L=lit(vP+vec3(0.,1.,0.));
 vec3 deep=mix(vec3(.02,.10,.14),vec3(.050,.055,.05),uG)*(.7+L*.7);
 vec3 c=mix(deep,ref,clamp(fr*1.05+.16,0.,1.));
 vec3 Hh=normalize(uL-V);vec3 N2=normalize(N*vec3(1.4,1.,1.4));float sh=max(dot(N2,Hh),0.);
 c+=uSun*L*(pow(sh,420.)*5.+pow(sh,60.)*.12);
 float foam=clamp(edge*1.2+mid*.55,0.,1.)*smoothstep(.38,.72,fn+edge*.25);
 float shore=smoothstep(7.,0.,hw(vP.z)-abs(vP.x-cx(vP.z)))*0.;
 c=mix(c,(uSky+uSun*.3*L)*.85,foam*.8+shore);
 vec3 plain=mix(vec3(.10,.36,.72),vec3(.27,.23,.30),uG);
 c=mix(plain,c,uR);
 gl_FragColor=vec4(fog(c,vP),1.);}`;

export const FLAME_VERTEX = `varying float vz;varying vec3 vn_,vv;uniform float uK;
void main(){vz=position.z;float r=mix(.42,.05,pow(vz,.8))*(1.+.05*sin(uT*90.+vz*30.));vec3 p=vec3(position.xy*r,vz*6.4*uK);vec4 m=modelViewMatrix*vec4(p,1.);vn_=normalize(normalMatrix*vec3(position.xy,0.));vv=normalize(-m.xyz);gl_Position=projectionMatrix*m;}`;

export const FLAME_FRAGMENT = `varying float vz;varying vec3 vn_,vv;uniform float uK;void main(){float c=pow(abs(dot(normalize(vn_),normalize(vv))),1.4);float d=.65+.35*cos(vz*38.);
 vec3 k=mix(vec3(3.2,2.6,3.4),vec3(3.4,1.1,.35),smoothstep(0.,.55,vz));c=clamp(c,0.,1.);gl_FragColor=vec4(k*c*d*pow(clamp(1.-vz,0.,1.),1.5)*uK*1.5,1.);}`;

export const PARTICLE_VERTEX = `attribute vec2 aA;varying float vA;uniform float uPx;void main(){vec4 m=viewMatrix*vec4(position,1.);vA=aA.y*smoothstep(1.5,7.,-m.z);gl_PointSize=min(uPx*aA.x/max(-m.z,.1),260.);gl_Position=projectionMatrix*m;}`;

export const PARTICLE_FRAGMENT = `varying float vA;void main(){vec2 q=gl_PointCoord-.5;float n=texture2D(uNoise,gl_PointCoord*.12+vA).r;float a=smoothstep(.5,.05,length(q))*vA*(.4+n);gl_FragColor=vec4(uSky*.9+uSun*.34,a);}`;

export const POST_COMMON = `varying vec2 vU;uniform sampler2D tC,tD,tV,t1,t2,t3;uniform vec2 uDir,uRes,uTan,uNF;uniform vec3 uF,uRt,uUp,uDc;uniform mat4 uPV;uniform float uMB,uJr,uBr;
float lin(vec2 u){float d=texture2D(tD,u).r;return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}
vec3 ray(vec2 u){vec2 n=(u*2.-1.)*uTan;return uF+uRt*n.x+uUp*n.y;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;

/** Volumetric haze. */
export const SUNBEAMS = `void main(){vec3 r=ray(vU);float k=length(r),D=min(lin(vU)*k,480.);vec3 d=r/k;float s=0.,st=D/14.;float j=ign(gl_FragCoord.xy);
 for(int i=0;i<14;i++){vec3 p=uCam+d*st*(float(i)+j);if(p.y<0.)break;float n=texture2D(uNoise,p.xz*.004+p.y*.003).r;s+=lit(p)*exp(-p.y*.011)*(.35+n)*st;}
 float m=max(dot(d,uL),0.);gl_FragColor=vec4(uSun*s*.00030*(.35+1.7*pow(m,5.))*uH*mix(.25,1.,uG),1.);}`;

export const MOTION_BLUR = `void main(){float z=lin(vU);vec4 c=texture2D(tC,vU);vec3 o=min(c.rgb,vec3(30.));
 if(uMB>.01&&z>uJr){vec3 rel=ray(vU)*min(z,3000.)+uDc;vec4 q=uPV*vec4(rel,1.);vec2 v=(vU-(q.xy/q.w*.5+.5))*uMB;float l=length(v);v*=min(l,.085)/max(l,1e-6);
  float w=1.,j=ign(gl_FragCoord.xy)-.5;for(int i=0;i<12;i++){vec2 u=vU+v*((float(i)+.5+j)/12.-.5);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)continue;float k=step(uJr,lin(u));o+=texture2D(tC,u).rgb*k;w+=k;}o/=w;}
 vec2 e=1.5/uRes;vec3 V=(texture2D(tV,vU+e).rgb+texture2D(tV,vU-e).rgb+texture2D(tV,vU+vec2(e.x,-e.y)).rgb+texture2D(tV,vU+vec2(-e.x,e.y)).rgb)*.25;
 gl_FragColor=vec4(min(o+V,vec3(40.)),1.);}`;

export const BLUR = `void main(){vec3 s=vec3(0.);float w=0.;for(int i=-5;i<=5;i++){float k=exp(-float(i*i)*.09);vec3 c=texture2D(tC,vU+uDir*float(i)).rgb;if(uBr>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(1.,2.6,l);c=min(c,vec3(9.));}s+=c*k;w+=k;}gl_FragColor=vec4(s/w,1.);}`;

/** Bloom, tone mapping, vignette and grain. uFlip draws the top row first, for video files. */
export const FINISH = `uniform float uFlip;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec2 u=vec2(vU.x,mix(vU.y,1.-vU.y,uFlip));vec3 c=texture2D(tC,u).rgb+texture2D(t1,u).rgb*.28+texture2D(t2,u).rgb*.26+texture2D(t3,u).rgb*.26;
 c*=mix(.95,.86,uG);c=aces(c);float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,1.07);c=mix(c,c*vec3(1.03,.99,.95)+vec3(.008,.004,.014),uG);
 vec2 q=u-.5;c*=1.-dot(q,q)*.62;c=pow(max(c,0.),vec3(1./2.2));c+=(hs(gl_FragCoord.xy+fract(uT)*61.)-.5)*.022;gl_FragColor=vec4(c,1.);}`;
