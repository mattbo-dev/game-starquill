/* Starquill shaders. The central idea: every surface knows how far the Blank has been pushed back.
   Outside the lit circles the world is pale paper and ink lines; inside, it is in full colour. */
'use strict';
(() => {
  const S = SQ.glsl = {};

  // Shared by surfaces, sea, sky and fog.
  S.common = /* glsl */`
#define NR 8
#define NL 12
#ifdef NOLOD
#define TX(t,u) textureLod(t,u,0.)
#else
#define TX(t,u) texture2D(t,u)
#endif
uniform float uTime; uniform vec4 uRs[NR]; uniform float uRe[NR]; uniform int uRn;
uniform sampler2D tNoise; uniform vec3 uSunDir, uSunCol, uSkyT, uSkyM, uSkyH, uMoonC, uMoonD, uEdge;
uniform int uCk; uniform vec3 uCkU, uCkV; uniform float uCkS;
uniform highp sampler2DShadow tShadow; uniform mat4 uShM; uniform float uShB, uShS;
uniform vec4 uLP[NL]; uniform vec3 uLC[NL]; uniform int uLn; uniform float uQ;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float h11(float n){ return fract(sin(n*12.9898)*43758.5453); }
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
// 1 where the story has been restored, 0 in the Blank. e glows along the moving edge.
float rMask(vec3 p, out float e){
  float nz=TX(tNoise,p.xz*.043+p.y*.031).r, dm=99., en=0.;
  for(int i=0;i<NR;i++){ if(i>=uRn) break; vec4 r=uRs[i]; float d=distance(p,r.xyz)-r.w+(nz-.5)*min(r.w*.55,6.); if(d<dm){ dm=d; en=uRe[i]; } }
  e=(1.-smoothstep(0.,.85,abs(dm+.35)))*en; return smoothstep(.7,-1.7,dm);
}
float gearS(vec2 q,float n,float a){ float l=length(q)*2.3, t=atan(q.y,q.x)+a, R=.86+.1*smoothstep(-.35,.35,sin(t*n)); float s=smoothstep(.03,-.03,l-R); s*=smoothstep(-.03,.03,l-.16); float w=smoothstep(.36,.4,l)*smoothstep(.68,.64,l)*smoothstep(.15,.3,abs(sin(t*2.5))); return s*(1.-w); }
// Patterns the sunlight or moonlight falls through: leaves, rippling water, clouds, turning gears.
float cookie(vec3 p){
  if(uCk==0) return 1.;
  vec2 q=vec2(dot(p,uCkU),dot(p,uCkV))*uCkS;
  if(uCk==1){ float n=TX(tNoise,q*.6+uTime*.004).r*.65+TX(tNoise,q*1.7-uTime*.006).b*.35; return .1+1.15*smoothstep(.42,.6,n); }
  if(uCk==2){ float a=TX(tNoise,q*.8+vec2(uTime*.012,uTime*.009)).g, b=TX(tNoise,q*1.05-vec2(uTime*.010,-uTime*.008)+.37).g; float c=min(a,b)*1.55; return .22+2.1*c*c*c; }
  if(uCk==3){ float n=TX(tNoise,q*.3+uTime*.003).r*.7+TX(tNoise,q*.9-uTime*.002).b*.3; return .3+.85*smoothstep(.36,.6,n); }
  if(uCk==4){ vec2 g=q*.55, id=floor(g), c=fract(g)-.5; float s=mod(id.x+id.y,2.)*2.-1.; return 1.-.78*gearS(c,12.,uTime*.12*s); }
  float n=TX(tNoise,q*.35+vec2(uTime*.01,0.)).r; return .35+.75*smoothstep(.35,.62,n);
}
float shadow1(vec3 p){ vec3 s=(uShM*vec4(p,1.)).xyz; vec2 q=abs(s.xy-.5); if(max(q.x,q.y)>.495||s.z>1.) return 1.; return texture(tShadow,s); }
float shadowS(vec3 p,vec2 fc){
  vec3 s=(uShM*vec4(p,1.)).xyz; vec2 q=abs(s.xy-.5); float m=max(q.x,q.y); if(m>.495||s.z>1.) return 1.;
  float r;
  if(uShS<.5) r=texture(tShadow,s);
  else { float a=ign(fc)*6.2832; vec2 o=vec2(cos(a),sin(a))*uShB*uShS, t=vec2(-o.y,o.x)*.55; r=(texture(tShadow,s)*1.2+texture(tShadow,s+vec3(o,0.))+texture(tShadow,s-vec3(o,0.))+texture(tShadow,s+vec3(t,0.))+texture(tShadow,s-vec3(t,0.)))/5.2; }
  return mix(r,1.,smoothstep(.42,.495,m));
}
vec3 skyG(vec3 d){
  float h=d.y; vec3 c=h>0.?mix(uSkyH,mix(uSkyM,uSkyT,smoothstep(.16,.8,h)),smoothstep(0.,.3,h)):mix(uSkyH,uSkyH*.3,smoothstep(0.,-.5,h));
  float mo=max(dot(d,uMoonD),0.); return c+uMoonC*(pow(mo,5.)*.09+pow(mo,48.)*.3);
}`;

  /* ---------- Surfaces ---------- */
  S.inkV = /* glsl */`
${S.common}
attribute vec3 aCol; attribute vec4 aMat;
varying vec3 vW,vN,vC; varying vec4 vM;
uniform float uWind; uniform vec3 uPl;
#ifdef LETTERS
attribute vec3 aLet; attribute vec4 aHome; varying vec3 vL; uniform float uBuild;
#endif
#ifdef FLAP
uniform float uFlap;
#endif
void main(){
  vec3 P=position, Q=normal;
#ifdef FLAP
  { float a=sin(uTime*uFlap+float(gl_InstanceID)*1.7)*aMat.y; float x=P.x; P.y+=abs(x)*a; P.x=x*(1.-.35*abs(a)); }
#endif
#ifdef LETTERS
  { float k=clamp(uBuild-aHome.w,0.,1.), b=1.-k, s=1.-b*b*b; vec3 c=P-aHome.xyz; float a=b*b*5.; c.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*c.xy; P=aHome.xyz+c*min(1.,s*1.15)+vec3(sin(aHome.w*2.4)*6.,9.,cos(aHome.w*1.7)*4.)*b*b; if(k<=0.) P=vec3(0.,-999.,0.); }
#endif
#ifdef USE_INSTANCING
  #ifdef GROW
  { float e; vec3 o=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz; float g=rMask(o,e); P*=g*g*(3.-2.*g)*(1.+.3*e); }
  #endif
  P=(instanceMatrix*vec4(P,1.)).xyz; Q/=vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)); Q=mat3(instanceMatrix)*Q;
#endif
  vec4 w=modelMatrix*vec4(P,1.); Q/=vec3(dot(modelMatrix[0].xyz,modelMatrix[0].xyz),dot(modelMatrix[1].xyz,modelMatrix[1].xyz),dot(modelMatrix[2].xyz,modelMatrix[2].xyz)); vec3 n=normalize(mat3(modelMatrix)*Q);
#ifndef FLAP
  float s=aMat.y;
  if(s>0.){ float ph=w.x*.35+w.z*.27, a=sin(uTime*1.6+ph)+.5*sin(uTime*3.1+ph*2.3); w.xz+=vec2(.8,.5)*a*s*.11*uWind; vec2 d=w.xz-uPl.xz; float k=exp(-dot(d,d)*1.5)*step(abs(w.y-uPl.y),2.4); w.xz+=normalize(d+1e-3)*k*s*.5; w.y-=k*s*.3; }
#endif
  vW=w.xyz; vN=n; vC=aCol; vM=aMat;
#ifdef USE_INSTANCING_COLOR
  vC*=instanceColor;
#endif
#ifdef LETTERS
  vL=aLet;
#endif
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

  S.inkF = /* glsl */`
${S.common}
varying vec3 vW,vN,vC; varying vec4 vM;
uniform vec3 uAmbS,uAmbG,uRim,uPap,uTint,uLetC,uPl; uniform float uForce,uInk,uGlow,uFlash,uFade; uniform int uGnd;
#ifdef LETTERS
varying vec3 vL; uniform sampler2D tAtlas;
#endif
vec3 tri(vec3 p,vec3 n,float s){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; return texture2D(tNoise,p.zy*s).rgb*w.x+texture2D(tNoise,p.xz*s).rgb*w.y+texture2D(tNoise,p.xy*s).rgb*w.z; }
void main(){
  if(uFade<1.&&ign(gl_FragCoord.xy)>uFade) discard;
  vec3 N=normalize(vN);
#ifndef TERRAIN
  if(uForce<.5){ // scenery right in front of the camera melts away
#ifdef GROW
    float nf=1.8;
#elif defined(LEAFY)
    float nf=6.5;
#else
    float nf=2.8;
#endif
    vec3 pv=uPl+vec3(0.,1.,0.)-cameraPosition, fv=vW-cameraPosition; float dp=length(pv), dn=length(fv), dz=ign(gl_FragCoord.xy); if(dn<nf&&dz>smoothstep(nf*.4,nf,dn)) discard;
    if(dn<dp-.9&&dp<16.&&dz<.92*smoothstep(.93,.985,dot(pv,fv)/(dp*dn))) discard; // and anything standing between the camera and the hero
  }
#endif
#if defined(DOUBLE) && !defined(CARD)
  if(!gl_FrontFacing) N=-N;
#endif
  vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
  float e, m=rMask(vW,e); m=max(m,uForce); e*=1.-uForce;
  vec3 n1=tri(vW,N,.085), n2=tri(vW,N,.47);
  vec3 alb=vC*uTint; float gl=vM.z, me=vM.w, em=vM.x;
#ifndef PLAIN
  alb*=.76+.5*mix(n1.r,n2.b,.5);
  if(uQ>1.5&&dist<55.){ float hb=n2.r*.5+n2.b*.5; vec3 dx=dFdx(vW),dy=dFdy(vW); float hx=dFdx(hb),hy=dFdy(hb); vec3 r1=cross(dy,N),r2=cross(N,dx); float dt=dot(dx,r1); vec3 gr=sign(dt)*(hx*r1+hy*r2); N=normalize(abs(dt)*N-gr*.05*(1.-gl)*smoothstep(55.,20.,dist)); }
#endif
  vec3 extra=vec3(0.);
#ifdef TERRAIN
  float up=smoothstep(.55,.85,N.y);
  if(uGnd==2){ float s=h31(floor(vW*11.)); vec3 H0=normalize(uSunDir+V); extra+=vec3(.7,.9,1.2)*step(.982,s)*pow(max(dot(N,normalize(H0+(vec3(h11(s*91.),h11(s*37.),h11(s*53.))-.5)*.7)),0.),18.)*5.*up; gl=max(gl,.25*up); }
  else if(uGnd==3||uGnd==5){ // flagstones, or riveted brass plates
    float sc=uGnd==3?.42:.3; vec2 g=vW.xz*sc; g.x+=step(1.,mod(g.y,2.))*.5; vec2 id=floor(g), f=fract(g); float ed=min(min(f.x,1.-f.x),min(f.y,1.-f.y)); float ln=smoothstep(.012,.05,ed+(n2.r-.5)*.03); float t=h11(id.x*7.1+id.y*13.7);
    alb*=mix(1.,(.35+.65*ln)*(.78+.44*t),up);
    if(uGnd==5){ vec2 r=abs(f-.5); float rv=smoothstep(.034,.02,length(r-vec2(.42,.42))); me=max(me,up*step(.55,t)*.55); gl=max(gl,up*.30*step(.55,t)); alb*=1.+rv*.7*up; }
    else gl=max(gl,.22*up*ln); }
  else if(uGnd==4){ vec2 g=vW.xz*.36; vec2 f=fract(g); float ck=mod(floor(g.x)+floor(g.y),2.); float ed=min(min(f.x,1.-f.x),min(f.y,1.-f.y)); float sand=smoothstep(.42,.62,n1.r*.7+n2.r*.3); vec3 mar=mix(vec3(.62,.66,.62),vec3(.12,.27,.30),ck)*(.85+.3*n2.b)*(.5+.5*smoothstep(.0,.04,ed)); alb=mix(alb,mix(mar,alb,sand),up); gl=max(gl,(1.-sand)*.4*up); }
  else if(uGnd==6){ float c=abs(texture2D(tNoise,vW.xz*.035+vW.y*.02).r-.5), c2=abs(texture2D(tNoise,vW.xz*.09+.4).b-.5); float k=smoothstep(.032,.0,c)+.5*smoothstep(.03,0.,c2)*smoothstep(.12,.02,c); k*=.65+.35*sin(uTime*1.3+vW.x*.4+vW.z*.3); extra+=vec3(3.6,.75,.08)*k*(.35+.65*smoothstep(.1,.9,1.-up*.5)); }
#endif
  float L=dot(N,uSunDir), sh=L>-.25?shadowS(vW+N*.07,gl_FragCoord.xy):0.; sh*=cookie(vW);
  float d=clamp((L+.18)/1.18,0.,1.);
  vec3 amb=mix(uAmbG,uAmbS,N.y*.5+.5);
  vec3 col=alb*(uSunCol*d*sh+amb);
  float nv=max(dot(N,V),0.);
#ifdef LEAFY
  col+=alb*uSunCol*(.25+.75*pow(max(dot(-V,uSunDir),0.),3.))*sh*.55*(1.-d);
#endif
  // Lanterns, spells, mushrooms and candles.
  vec3 pl=vec3(0.);
  for(int i=0;i<NL;i++){ if(i>=uLn) break; vec3 k=uLP[i].xyz-vW; float q=dot(k,k), r=uLP[i].w, a=clamp(1.-q/(r*r),0.,1.); if(a>0.){ k/=sqrt(q)+1e-4; pl+=uLC[i]*a*a/(1.+q*.22)*(max(dot(N,k),0.)*.75+.25); } }
  col+=alb*pl;
  if(gl>.01){ vec3 H=normalize(uSunDir+V), R=reflect(-V,N); float sp=pow(max(dot(N,H),0.),mix(14.,300.,gl))*gl*(1.+7.*gl), fr=.05+.95*pow(1.-nv,5.); vec3 env=skyG(R)*(.55+.45*smoothstep(-.4,.4,R.y)); vec3 f=mix(vec3(fr),alb*1.7,me); col=mix(col,env*f*(1.+pl)+alb*amb*.4,me*.85)+uSunCol*sh*sp*mix(vec3(1.),alb*2.,me)+env*fr*gl*(1.-me)*1.3; }
  col+=uRim*pow(1.-nv,3.)*(.35+.65*max(N.y,0.))*(.35+.65*sh)*(.25+alb);
  if(em>0.) col+=alb*em*uGlow*(.86+.14*sin(uTime*2.1+vW.x*1.7+vW.z*1.3));
#ifdef LETTERS
  if(vL.z>.5){ float a=texture2D(tAtlas,vL.xy).a; col=mix(col,uLetC*(2.6+.7*sin(uTime*2.+vW.x+vW.z)),a); }
#endif
  col+=extra;
  // The Blank: paper, soft shade, hatching and an inky outline.
  if(m<.999){
    float tone=clamp(d*.6*sh+.4+.2*N.y,0.,1.2), ln=abs(fract((vW.x+vW.y*1.25-vW.z)*1.15+n1.r*1.6)-.5)*2.;
    float ha=smoothstep(.62,.2,tone)*smoothstep(.42,.2,ln), ol=smoothstep(.36,.08,nv);
#ifdef TERRAIN
    ol*=.25;
#endif
    float lum=dot(vC,vec3(.3,.6,.1));
    vec3 pap=uPap*(.42+.62*tone)*(.86+.24*n2.b)*(.72+.5*smoothstep(0.,.5,lum));
    pap=mix(pap,uPap*vec3(.17,.14,.26),clamp(ol*.75+ha*.42,0.,.9));
    col=mix(pap,col,m);
  }
  if(uInk>0.){ float v=smoothstep(.06,0.,abs(n1.r-.5))*.8+smoothstep(.05,0.,abs(n2.b-.5))*.25; vec3 ik=vec3(.012,.009,.028)*(1.+2.*d)+vec3(.22,.12,.55)*pow(1.-nv,2.5)*1.3+vec3(.5,.2,1.3)*v*(.6+.4*sin(uTime*2.3+vW.y*3.)); if(em>1.5) ik+=alb*em; col=mix(col,ik,uInk); }
  col+=uEdge*e*(1.1+1.4*n2.r);
  col=mix(col,vec3(5.),uFlash);
  gl_FragColor=vec4(col,1.);
}`;

  S.depthV = /* glsl */`void main(){ vec4 p=vec4(position,1.);
#ifdef USE_INSTANCING
  p=instanceMatrix*p;
#endif
  gl_Position=projectionMatrix*viewMatrix*modelMatrix*p; }`;

  /* ---------- Sky ---------- */
  S.skyV = /* glsl */`varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`;
  S.skyF = /* glsl */`
${S.common}
varying vec3 vD; uniform vec4 uSkyF; uniform float uSkyR; uniform int uRk; uniform vec3 uRkC,uCloudC,uPap; uniform float uMoonS;
float ridge(float a,int k,float s){
  float n=texture2D(tNoise,vec2(a*2.,s)).r, f=texture2D(tNoise,vec2(a*8.,s+.3)).r;
  if(k==1){ float x=a*70.+s*7., t=fract(x), h=h11(floor(x)); return .03+.07*n+(.05+.09*h)*pow(1.-abs(t-.5)*2.,.75); }
  if(k==2){ float x=a*34.+s*5., t=fract(x), h=h11(floor(x)); float col=step(abs(t-.5),.17+.05*h)*step(.35,h)*(.10+.2*h); return max(.04+.07*n+.02*f,col); }
  if(k==3){ float x=a*30.+s*9., t=abs(fract(x)-.5), h=h11(floor(x)); float w=.16+.12*h, H=.07+.17*h; float r=step(t,w)*(H+max(0.,(.75-t/w))*.09); return max(.05+.03*n+.008*step(.5,fract(a*240.)),r*step(.3,h)); }
  if(k==5){ float x=a*42.+s*3., t=abs(fract(x)-.5), h=h11(floor(x)); float H=.05+.15*h*h; float dome=step(.72,h)*sqrt(max(0.,.16-t*t))*.10; return max(.03+.02*n,step(t,.44)*H+dome+step(t,.012)*step(.72,h)*.075); }
  if(k==6){ float t=abs(a-.5)*2.; float cone=.36*pow(max(0.,1.-t*3.4),1.25)+.0; cone=min(cone,.27+.012*f); return max(cone,.02+.12*pow(n,1.4)+.03*f); }
  return .015+.3*pow(n,1.7)+.045*f;
}
void main(){
  vec3 d=normalize(vD), c=skyG(d); float h=d.y; float az=atan(d.z,d.x)/6.28318+.5;
  if(uSkyF.x>0.&&h>-.05){ vec3 q=d*95., id=floor(q); float r=h31(id); if(r>.955){ vec3 o=fract(q)-.5; float s=smoothstep(.42,.0,length(o)); c+=vec3(.75,.85,1.)*s*s*(.35+.65*sin(uTime*(1.+3.*h31(id+7.))+r*400.))*(r-.955)*62.*uSkyF.x*smoothstep(-.02,.2,h); } }
  float mo=dot(d,uMoonD);
  if(uMoonS>0.){ float r=acos(clamp(mo,-1.,1.))/uMoonS; if(r<1.15){ vec3 t=normalize(cross(uMoonD,vec3(0.,1.,0.01))), b=cross(t,uMoonD); vec2 q=vec2(dot(d,t),dot(d,b))/uMoonS; float cr=texture2D(tNoise,q*.16+.2).r*.6+texture2D(tNoise,q*.42).b*.4; float lim=sqrt(max(0.,1.-r*r)); c=mix(c,uMoonC*(1.15+.9*cr)*(.62+.5*lim),smoothstep(1.02,.97,r)); } }
  if(uSkyF.y>0.&&h>.02){ // aurora curtains
    vec3 au=vec3(0.); float st=uQ>1.5?16.:8.; float j=ign(gl_FragCoord.xy);
    for(float i=0.;i<st;i++){ float k=(i+j)/st, y=.9+k*1.5; vec2 p=d.xz/(h+.16)*y; float w=texture2D(tNoise,p*.055+vec2(uTime*.0035,0.)).r; float n=texture2D(tNoise,p*.12+w*.55+vec2(0.,uTime*.006)).r; float v=smoothstep(.075,.0,abs(n-.5))*(.45+.55*w); au+=v*mix(vec3(.10,1.,.52),vec3(.62,.16,1.),smoothstep(.1,.85,k))*exp(-k*1.7); }
    c+=au*(uSkyF.y*4.4/st)*smoothstep(.03,.28,h)*smoothstep(1.,.55,h); }
  if(uSkyF.z>0.&&h>0.){ vec2 p=d.xz/(h+.11)*.21+uTime*vec2(.0012,.0007); float n=texture2D(tNoise,p).r*.6+texture2D(tNoise,p*2.6+.2).b*.27+texture2D(tNoise,p*6.1).r*.13; vec2 o=normalize(uMoonD.xz+1e-3)*.02; float n2=texture2D(tNoise,p+o).r*.6+texture2D(tNoise,(p+o)*2.6+.2).b*.27+.065; float k=smoothstep(.47,.72,n)*smoothstep(.0,.22,h)*uSkyF.z; float li=clamp(.5+(n-n2)*5.5,0.,1.4); c=mix(c,uCloudC*(.35+li*1.05)+uMoonC*pow(max(mo,0.),7.)*.42*li,k*.85); }
  if(uSkyF.w>0.&&h>.0){ vec2 p=d.xz/(h+.05); float a=texture2D(tNoise,p*.11+uTime*.008).g,b=texture2D(tNoise,p*.15-uTime*.007+.3).g; float k=min(a,b)*1.55; k=k*k*k; float f=exp(-length(p)*.42)*uSkyF.w; c+=(uMoonC*.55*k*2.2+uMoonC*.13)*f; float rays=texture2D(tNoise,vec2(az*5.+uTime*.004,.5)).r*texture2D(tNoise,vec2(az*13.-uTime*.006,.2)).r; c+=uMoonC*pow(rays*1.9,3.)*.14*smoothstep(.02,.5,h)*uSkyF.w; }
  if(uRk>0){ // far silhouettes in two layers
    float r2=ridge(az,uRk,.71)*.82+.035, r1=ridge(fract(az+.37),uRk==6?4:uRk,.23)*.62;
    vec3 hz=skyG(normalize(vec3(d.x,.03,d.z)));
    c=mix(c,mix(uRkC,hz,.62),smoothstep(.0025,-.0025,h-r2));
    if(uRk==5||uRk==3){ vec2 g=vec2(az*420.,h*150.); float w=step(.80,h11(floor(g.x)*3.1+floor(g.y)*17.3))*step(.25,fract(g.x))*step(.3,fract(g.y)); c+=vec3(1.7,.85,.25)*w*step(h,r2-.012)*step(.02,h)*.7; }
    if(uRk==6){ float t=abs(az-.5)*2.; float g=smoothstep(.10,.0,t)*smoothstep(.02,.0,abs(h-r2)-.012); c+=vec3(4.5,.8,.1)*g; float lv=texture2D(tNoise,vec2(az*30.,h*2.6-uTime*.012)).r; c+=vec3(3.4,.55,.05)*smoothstep(.60,.72,lv)*step(h,r2)*smoothstep(.11,.02,t)*smoothstep(.05,.26,h); }
    c=mix(c,mix(uRkC*.8,hz,.36),smoothstep(.0025,-.0025,h-r1)); }
  vec3 pap=uPap*mix(1.02,.62,smoothstep(-.05,.9,h)); { vec2 p=d.xz/(abs(h)+.3)*.5; float n=texture2D(tNoise,p*.35+uTime*.002).r; pap*=.86+.24*n; pap=mix(pap,uPap*.35,smoothstep(.02,.0,abs(n-.52))*.35*smoothstep(.05,.3,h)); }
  gl_FragColor=vec4(mix(pap,c,uSkyR),1.);
}`;

  /* ---------- Sea: water, a sea of cloud, or lava ---------- */
  S.seaV = /* glsl */`
${S.common}
varying vec3 vW; uniform int uSea; uniform vec3 uCamC;
void main(){ vec4 w=modelMatrix*vec4(position,1.); float n=texture2D(tNoise,w.xz*.006+uTime*.0016).r; if(uSea==2) w.y+=(n-.5)*5.5*smoothstep(260.,60.,length(w.xz-cameraPosition.xz)); if(uSea==3) w.y+=(n-.5)*.9; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
  S.seaF = /* glsl */`
${S.common}
varying vec3 vW; uniform int uSea; uniform vec3 uSeaA,uSeaB,uPap,uAmbS; uniform sampler2D tHgt; uniform vec4 uHgt;
void main(){
  vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; float e,m=rMask(vW,e);
  vec2 huv=(vW.xz-uHgt.xy)/uHgt.zw+.5; float th=texture2D(tHgt,huv).r; if(huv.x<0.||huv.y<0.||huv.x>1.||huv.y>1.) th=-14.;
  float dep=vW.y-th; vec3 col; float fade=exp(-dist*.012);
  if(uSea==1){
    vec2 p=vW.xz; vec3 a=texture2D(tNoise,p*.045+uTime*vec2(.009,.006)).rgb,b=texture2D(tNoise,p*.11-uTime*vec2(.012,.009)).rgb; vec2 g=(vec2(a.r,b.r)-.5)*.55+(vec2(b.b,a.b)-.5)*.3; vec3 N=normalize(vec3(g.x*(.25+fade),1.,g.y*(.25+fade)));
    vec3 R=reflect(-V,N); R.y=abs(R.y); float fr=.04+.96*pow(1.-max(dot(N,V),0.),5.); vec3 body=mix(uSeaB,uSeaA,exp(-max(dep,0.)*.35));
    col=body*(uAmbS*1.4+uSunCol*.25)+skyG(R)*fr*1.1; vec3 H=normalize(uSunDir+V); col+=uSunCol*pow(max(dot(N,H),0.),320.)*5.*shadow1(vW)*cookie(vW);
    for(int i=0;i<NL;i++){ if(i>=uLn) break; vec3 k=uLP[i].xyz-vW; float q=dot(k,k),r=uLP[i].w,at=clamp(1.-q/(r*r*2.),0.,1.); vec3 H2=normalize(k/sqrt(q)+V); col+=uLC[i]*at*(pow(max(dot(N,H2),0.),90.)*2.2+.03*body); }
    float fo=smoothstep(.9,.0,dep+(b.g-.5)*.9+.18*sin(uTime*1.3+a.r*20.)); col=mix(col,(uAmbS+uSunCol*.5)*vec3(.7,.9,1.),fo*.6);
  } else if(uSea==2){
    vec2 p=vW.xz*.0125; float t=uTime*.0022; float n=texture2D(tNoise,p+t).r*.55+texture2D(tNoise,p*2.7-t*1.6).b*.3+texture2D(tNoise,p*6.3+t).r*.15; vec2 o=normalize(uSunDir.xz+1e-3)*.03; float n2=texture2D(tNoise,p+o+t).r*.55+texture2D(tNoise,(p+o)*2.7-t*1.6).b*.3+.075;
    float li=clamp(.55+(n-n2)*4.5,0.,1.5); col=mix(uSeaB,uSeaA,smoothstep(.25,.75,n))*(uAmbS*1.2+uSunCol*li*.55*cookie(vW)); vec3 vd=-V; col=mix(skyG(normalize(vec3(vd.x,.02,vd.z))),col,exp(-dist*.0105));
    for(int i=0;i<NL;i++){ if(i>=uLn) break; vec3 k=uLP[i].xyz-vW; float q=dot(k,k),r=uLP[i].w; col+=uLC[i]*uSeaA*clamp(1.-q/(r*r*2.5),0.,1.)*.16; }
  } else {
    vec2 p=vW.xz*.021; float t=uTime*.006; vec2 w=vec2(texture2D(tNoise,p*.6+t).r,texture2D(tNoise,p*.6-t+.3).b)-.5; float n=texture2D(tNoise,p+w*.35+t*.7).r*.62+texture2D(tNoise,p*3.1+w*.5-t).b*.38; float cr=smoothstep(.40,.60,n); float edge=smoothstep(.12,.0,abs(n-.44)); float sh=smoothstep(1.4,0.,dep);
    col=mix(vec3(4.6,1.05,.10)*(.75+.35*sin(uTime*.8+n*14.)),vec3(.05,.022,.03)*(1.+uAmbS*3.),cr)+vec3(3.2,.5,.04)*edge*.6+vec3(3.4,1.1,.18)*sh*.8;
    vec3 vd=-V; col=mix(skyG(normalize(vec3(vd.x,.02,vd.z)))+vec3(.35,.05,.01),col,exp(-dist*.0075));
  }
  if(m<.999){ float n=texture2D(tNoise,vW.xz*.03+uTime*.003).r; vec3 pap=uPap*(.66+.34*n); pap=mix(pap,uPap*.3,smoothstep(.022,0.,abs(fract(n*7.)-.5))*.5*fade); col=mix(pap,col,m); }
  gl_FragColor=vec4(col+uEdge*e*1.3,1.);
}`;

  /* ---------- Full-screen passes ---------- */
  S.fsV = `varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
  S.depth = /* glsl */`uniform highp sampler2D tDepth; uniform mat4 uIVP; uniform vec2 uNF; uniform vec3 uCam;
float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
vec3 wpos(vec2 uv,float z){ vec4 p=uIVP*vec4(uv*2.-1.,z*2.-1.,1.); return p.xyz/p.w; }`;

  // Ray-marched mist. The Blank is thick pale fog; lit circles push it away, so light really does carve space.
  S.fogF = /* glsl */`
#define NOLOD
${S.common}
${S.depth}
varying vec2 vUv; uniform highp sampler3D tN3; uniform float uFr,uFar; uniform int uSteps,uLv;
uniform vec4 uFog; uniform vec3 uFogC,uBlC; uniform vec4 uBl; uniform vec3 uWindV;
void main(){
  float z=texture2D(tDepth,vUv).r; vec3 P=wpos(vUv,z), rd=P-uCam; float dist=length(rd); rd/=dist; bool sky=z>=.99999; if(sky) dist=400.;
  float tm=min(dist,uFar), j=fract(ign(gl_FragCoord.xy)+uFr*.61803), T=1., mu=dot(rd,uSunDir); vec3 L=vec3(0.);
  float ph=.28+.75*pow(max(mu,0.),2.)+1.3*pow(max(mu,0.),12.); float pt=0.; float fn=float(uSteps);
  for(int i=0;i<64;i++){ if(i>=uSteps) break;
    float a=(float(i)+j)/fn, t=tm*mix(a,a*a,.62), a1=(float(i)+1.)/fn, t1=tm*mix(a1,a1*a1,.62), dt=t1-pt; pt=t1;
    vec3 p=uCam+rd*t; float e,m=rMask(p,e);
    float n=texture(tN3,p*.043+uWindV*uTime).r*.64+texture(tN3,p*.131-uWindV*uTime*1.9).r*.36;
    float den=.8*uFog.x*exp(-max(p.y-uFog.y,0.)*uFog.z)*(.12+1.9*smoothstep(.36,.68,n))*m;
    float bl=(1.-m)*uBl.x*(.22+1.75*smoothstep(.34,.66,n))*exp(-max(p.y-uBl.y,0.)*uBl.z)*smoothstep(1.5,9.,t);
    float dn=den+bl; vec3 li=(uFogC*den+uBlC*bl*(.50+.42*n))/max(dn,1e-5);
    float s=shadow1(p)*cookie(p); li+=uSunCol*s*ph*(den*.7+bl*.12)/max(dn,1e-5);
    for(int k=0;k<8;k++){ if(k>=uLv) break; vec3 q=uLP[k].xyz-p; float r2=dot(q,q),r=uLP[k].w,at=clamp(1.-r2/(r*r),0.,1.); li+=uLC[k]*at*at*.42/(1.+r2*.32); }
    dn+=e*.03; li+=uEdge*e*.8;
    float tr=exp(-dn*dt); L+=T*(1.-tr)*li; T*=tr; if(T<.012) break;
  }
  // Beyond the march: plain haze toward the horizon colour.
  if(dist>uFar){ float e,m=rMask(uCam+rd*min(dist,uFar*1.3),e); float k=sky?smoothstep(.34,-.04,rd.y)*uFog.w:1.-exp(-(dist-uFar)*.018); vec3 hc=mix(uBlC*.68,skyG(normalize(vec3(rd.x,max(rd.y,.02),rd.z)))*.8+uFogC*.3,sky?uBl.w:m); L+=T*k*hc; T*=1.-k; }
  gl_FragColor=vec4(L,T);
}`;

  S.blurF = /* glsl */`${S.depth} varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main(){ float z0=lin(texture2D(tDepth,vUv).r); vec4 s=texture2D(tSrc,vUv)*1.; float w=1.; for(int i=1;i<4;i++){ float g=exp(-float(i*i)*.16); for(int k=-1;k<2;k+=2){ vec2 u=vUv+uDir*float(i*k); float z=lin(texture2D(tDepth,u).r); float q=g*exp(-abs(z-z0)/(z0*.06+.15)); s+=texture2D(tSrc,u)*q; w+=q; } } gl_FragColor=s/w; }`;

  S.aoF = /* glsl */`${S.depth} varying vec2 vUv; uniform vec2 uPx; uniform float uFr,uProj;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ float z=texture2D(tDepth,vUv).r; if(z>=.99999){ gl_FragColor=vec4(1.); return; } float zl=lin(z); vec3 P=wpos(vUv,z);
  vec3 dx=wpos(vUv+vec2(uPx.x,0.),texture2D(tDepth,vUv+vec2(uPx.x,0.)).r)-P, dx2=P-wpos(vUv-vec2(uPx.x,0.),texture2D(tDepth,vUv-vec2(uPx.x,0.)).r); vec3 dy=wpos(vUv+vec2(0.,uPx.y),texture2D(tDepth,vUv+vec2(0.,uPx.y)).r)-P, dy2=P-wpos(vUv-vec2(0.,uPx.y),texture2D(tDepth,vUv-vec2(0.,uPx.y)).r);
  if(dot(dx2,dx2)<dot(dx,dx)) dx=dx2; if(dot(dy2,dy2)<dot(dy,dy)) dy=dy2; vec3 N=normalize(cross(dx,dy)); if(dot(N,uCam-P)<0.) N=-N;
  float a=ign(gl_FragCoord.xy)*6.2832, o=0., R=1.35; float sr=clamp(R*uProj/zl,uPx.y*3.,.16);
  for(int i=0;i<10;i++){ float f=(float(i)+.5)/10., t=a+float(i)*2.39996; vec2 u=vUv+vec2(cos(t)*uPx.x/uPx.y,sin(t))*sr*f; vec3 q=wpos(u,texture2D(tDepth,u).r)-P; float l2=dot(q,q); o+=max(0.,dot(q,N)-.035*zl*.12-.03)/(l2+.12)*smoothstep(R*R*2.2,0.,l2); }
  gl_FragColor=vec4(clamp(1.-o*.27,0.,1.)); }`;

  // Put fog over the picture. On Low there is no ray march, so a cheap stand-in is worked out here.
  S.combF = /* glsl */`
${S.common}
${S.depth}
varying vec2 vUv; uniform sampler2D tScene,tFog,tAO; uniform vec2 uFpx; uniform float uAOk; uniform int uVol; uniform vec4 uFog; uniform vec3 uFogC,uBlC; uniform vec4 uBl; uniform float uFar;
void main(){
  vec3 c=texture2D(tScene,vUv).rgb; float z=texture2D(tDepth,vUv).r, zl=lin(z); vec4 f;
  if(uVol==1){
    vec2 g=vUv/uFpx-.5, b=(floor(g)+.5)*uFpx, w=fract(g); vec4 s=vec4(0.); float ws=0.;
    for(int i=0;i<4;i++){ vec2 o=vec2(float(i&1),float(i>>1)), u=b+o*uFpx; float q=(o.x>.5?w.x:1.-w.x)*(o.y>.5?w.y:1.-w.y)+.001; q*=1./(.02+abs(lin(texture2D(tDepth,u).r)-zl)/(zl*.08+.1)); s+=texture2D(tFog,u)*q; ws+=q; } f=s/ws;
    if(uAOk>0.){ vec2 p=uFpx*.75; float a=(texture2D(tAO,vUv+p*vec2(1.,.4)).r+texture2D(tAO,vUv+p*vec2(-.4,1.)).r+texture2D(tAO,vUv+p*vec2(-1.,-.4)).r+texture2D(tAO,vUv+p*vec2(.4,-1.)).r)*.25; c*=mix(1.,a*a*.75+a*.25,uAOk); }
  } else {
    vec3 P=wpos(vUv,z), rd=P-uCam; float dist=length(rd); rd/=dist; bool sky=z>=.99999; float e,m=rMask(sky?uCam+rd*60.:P,e), mc=rMask(uCam+rd*min(dist*.55,26.),e); m=min(1.,m*.65+mc*.35); float dd=min(dist,sky?150.:dist);
    float hf=exp(-max(min(P.y,uCam.y)-uFog.y,0.)*uFog.z); float k=1.-exp(-dd*uFog.x*.75*hf); if(sky) k=smoothstep(.3,-.04,rd.y)*uFog.w; float b=(1.-m)*(1.-exp(-max(dd-5.,0.)*uBl.x*.62)); if(sky) b=(1.-uBl.w)*smoothstep(.5,-.02,rd.y);
    float mu=max(dot(rd,uSunDir),0.); vec3 fc=uFogC*1.1+skyG(normalize(vec3(rd.x,.04,rd.z)))*.28+uSunCol*(.10+.35*pow(mu,6.));
    f=vec4(fc*k*(1.-b)+uBlC*(.66+.1*mu)*b,(1.-k)*(1.-b));
  }
  gl_FragColor=vec4(max(c*f.a+f.rgb,0.),1.);
}`;

  S.downF = /* glsl */`varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 o){ return min(texture2D(tSrc,vUv+o*uPx).rgb,vec3(24.)); }
float kw(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))); }
void main(){ vec3 a=s(vec2(-2.,2.)),b=s(vec2(0.,2.)),c=s(vec2(2.,2.)),d=s(vec2(-2.,0.)),e=s(vec2(0.)),f=s(vec2(2.,0.)),g=s(vec2(-2.,-2.)),h=s(vec2(0.,-2.)),i=s(vec2(2.,-2.)),j=s(vec2(-1.,1.)),k=s(vec2(1.,1.)),l=s(vec2(-1.,-1.)),m=s(vec2(1.,-1.)); vec3 r;
  if(uFirst>.5){ vec3 g0=(j+k+l+m)*.25,g1=(a+b+d+e)*.25,g2=(b+c+e+f)*.25,g3=(d+e+g+h)*.25,g4=(e+f+h+i)*.25; float w0=kw(g0)*.5,w1=kw(g1)*.125,w2=kw(g2)*.125,w3=kw(g3)*.125,w4=kw(g4)*.125; r=(g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4); float br=max(r.r,max(r.g,r.b)); r*=smoothstep(.75,2.3,br)*.95+.05; }
  else r=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125; gl_FragColor=vec4(r,1.); }`;
  S.upF = /* glsl */`varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform float uK;
void main(){ vec2 p=uPx; vec3 r=texture2D(tSrc,vUv).rgb*4.; r+=(texture2D(tSrc,vUv+vec2(p.x,0.)).rgb+texture2D(tSrc,vUv-vec2(p.x,0.)).rgb+texture2D(tSrc,vUv+vec2(0.,p.y)).rgb+texture2D(tSrc,vUv-vec2(0.,p.y)).rgb)*2.; r+=texture2D(tSrc,vUv+p).rgb+texture2D(tSrc,vUv-p).rgb+texture2D(tSrc,vUv+vec2(p.x,-p.y)).rgb+texture2D(tSrc,vUv+vec2(-p.x,p.y)).rgb; gl_FragColor=vec4(r/16.*uK,1.); }`;

  S.finalF = /* glsl */`varying vec2 vUv; uniform sampler2D tHdr,tBloom,tNoise; uniform vec2 uPx; uniform float uBloom,uExp,uSat,uVig,uTime,uFocus,uPage,uHurt,uCA,uSharp,uFx; uniform vec3 uLift,uGain,uPageC;
vec3 tm(vec3 x){ // filmic curve worked in a wider space so bright colours roll off to white gently
  x=mat3(.842,.0423,.0424,.0784,.8787,.0784,.0792,.0792,.8791)*x; x=clamp((log2(max(x,1e-6))+12.47)/16.5,0.,1.); vec3 x2=x*x,x4=x2*x2; x=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
  float l=dot(x,vec3(.2126,.7152,.0722)); x=pow(max(x,0.),vec3(1.24)); x=l+(x-l)*1.36; x=mat3(1.1969,-.0528,-.0529,-.098,1.1519,-.098,-.099,-.0989,1.151)*x; return pow(max(x,0.),vec3(2.2)); }
float lu(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){
  vec2 uv=vUv,q=uv-.5; vec3 c;
  if(uCA>0.){ vec2 o=q*dot(q,q)*uCA; c=vec3(texture2D(tHdr,uv-o).r,texture2D(tHdr,uv).g,texture2D(tHdr,uv+o).b); } else c=texture2D(tHdr,uv).rgb;
  vec3 a=texture2D(tHdr,uv+vec2(uPx.x,0.)).rgb,b=texture2D(tHdr,uv-vec2(uPx.x,0.)).rgb,d=texture2D(tHdr,uv+vec2(0.,uPx.y)).rgb,e=texture2D(tHdr,uv-vec2(0.,uPx.y)).rgb;
  if(uFx>0.){ // light edge smoothing where there is no multisampling
    float l0=lu(c/(1.+c)),l1=lu(a/(1.+a)),l2=lu(b/(1.+b)),l3=lu(d/(1.+d)),l4=lu(e/(1.+e)); float hi=max(l0,max(max(l1,l2),max(l3,l4))),lo=min(l0,min(min(l1,l2),min(l3,l4))); if(hi-lo>.06){ vec2 g=vec2(l3-l4,l1-l2); g=vec2(g.x,-g.y); g/=max(abs(g.x)+abs(g.y),1e-4); vec3 m=(texture2D(tHdr,uv+g*uPx*.6).rgb+texture2D(tHdr,uv-g*uPx*.6).rgb)*.5; c=mix(c,m,.75); } }
  if(uSharp>0.){ vec3 av=(a+b+d+e)*.25; c=max(c+(c-av)*uSharp/(1.+lu(c)),0.); }
  c+=texture2D(tBloom,uv).rgb*uBloom;
  c*=uExp; c=tm(c); float l=lu(c); c=l+(c-l)*uSat; c=c*uGain+uLift*(1.-c);
  float v=dot(q,q); c*=1.-uVig*smoothstep(.12,.75,v);
  c=mix(c,vec3(lu(c))*vec3(.50,.52,.86),uFocus*.55*smoothstep(.0,.4,v+.12)); c=mix(c,vec3(.55,.52,.68),uHurt*smoothstep(.05,.5,v));
  if(uPage>0.){ float n=texture2D(tNoise,uv*vec2(1.3,.8)).r*.6+texture2D(tNoise,uv*3.1).b*.25+length(q)*.35; float k=smoothstep(uPage*1.35-.02,uPage*1.35-.10,n); float ed=smoothstep(.05,.0,abs(n-uPage*1.35+.05)); c=mix(c,uPageC*(.93+.1*n),k); c=mix(c,vec3(.10,.05,.18),ed*.85*step(uPage,.985)); }
  c=pow(max(c,0.),vec3(1./2.2)); c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
  gl_FragColor=vec4(c,1.);
}`;

  /* ---------- Effects drawn after the fog: particles, glows, beams, rings, shells ---------- */
  S.soft = /* glsl */`uniform highp sampler2D tDepth; uniform vec2 uRes,uNF; float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
float softK(float w){ float s=lin(texelFetch(tDepth,ivec2(gl_FragCoord.xy),0).r); return clamp((s-w)*1.6+.15,0.,1.); }`;
  S.partV = /* glsl */`uniform float uTime,uAsp; uniform sampler2D tNoise; attribute vec4 iA,iB,iC,iD,iE; varying vec2 vUv; varying vec4 vC; varying float vZ,vS;
void main(){
  float tau=uTime-iA.w, t=tau/iB.w; vS=iC.w; vUv=position.xy; vC=vec4(0.); vZ=0.;
  if(t<0.||t>=1.||iB.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float k=iD.w; vec3 p=iA.xyz+iB.xyz*(k>.001?(1.-exp(-k*tau))/k:tau); p.y+=iD.z*tau*tau*.5;
  if(iE.z>0.){ float s=iA.w*7.+iA.x*3.; p+=vec3(sin(tau*2.3+s),cos(tau*1.9+s*1.3)*.6,sin(tau*2.7+s*.7))*iE.z*min(tau,1.5); }
  float sz=mix(iD.x,iD.y,t); sz*=smoothstep(0.,.08,t); vec4 mv=viewMatrix*vec4(p,1.); vec2 q=position.xy; float r=iE.x*tau+iE.w*6.2832;
  if(iE.y>0.){ vec3 v=iB.xyz*exp(-k*tau); v.y+=iD.z*tau; vec2 d=(mat3(viewMatrix)*v).xy; float l=length(d); d=l>1e-3?d/l:vec2(0.,1.); q=vec2(q.x*d.y+q.y*d.x*(1.+l*iE.y), -q.x*d.x+q.y*d.y*(1.+l*iE.y)); }
  else q=mat2(cos(r),sin(r),-sin(r),cos(r))*q;
  mv.xy+=q*sz; vZ=-mv.z; float a=(1.-t)*(1.-t*t); vC=vec4(iC.rgb,a); gl_Position=projectionMatrix*mv;
}`;
  S.partF = /* glsl */`${S.soft} uniform sampler2D tAtlas; varying vec2 vUv; varying vec4 vC; varying float vZ,vS;
void main(){ float s=floor(vS+.5); vec2 c=vec2(mod(s,8.),floor(s/8.)); vec2 u=(c+clamp(vUv*.5+.5,.02,.98))/8.; u.y=1.-(c.y+1.-clamp(vUv.y*.5+.5,.02,.98))/8.; float a=texture2D(tAtlas,vec2(u.x,u.y)).a; a*=vC.a*softK(vZ)*smoothstep(.3,1.2,vZ); if(a<.003) discard; gl_FragColor=vec4(vC.rgb*a,1.); }`;

  // Endless small things in the air around the camera: fireflies, bubbles, snow, embers, candle dust.
  S.airV = /* glsl */`
${S.common}
attribute vec4 iR; varying vec2 vUv; varying vec4 vC; varying float vZ; uniform int uAir; uniform vec3 uBox,uAirC,uAirD; uniform float uAirS,uAirN;
void main(){
  vUv=position.xy; vec3 r=iR.xyz, v=vec3(0.); float s=iR.w, tt=uTime;
  if(uAir==1) v=vec3(sin(tt*.31+s*40.)*1.6,sin(tt*.43+s*17.)*.7,cos(tt*.27+s*29.)*1.6);
  else if(uAir==2) v=vec3(sin(tt*1.1+s*30.)*.25,tt*(.35+.6*s),cos(tt*.9+s*21.)*.25);
  else if(uAir==3) v=vec3(tt*(.5+.5*s)+sin(tt*.9+s*30.)*.5,-tt*(.9+.9*s),tt*.35+cos(tt*.7+s*11.)*.5);
  else if(uAir==4) v=vec3(tt*.5+sin(tt*1.7+s*30.)*.5,tt*(.8+1.5*s),sin(tt*1.3+s*13.)*.6);
  else v=vec3(sin(tt*.21+s*40.)*.9+tt*.12,sin(tt*.17+s*17.)*.5+tt*.03,cos(tt*.19+s*29.)*.9);
  vec3 p=r*uBox+v-cameraPosition; p=mod(p,uBox)-uBox*.5; float ed=1.-smoothstep(.34,.5,max(abs(p.x)/uBox.x,abs(p.z)/uBox.z)); p+=cameraPosition;
  float e,m=rMask(p,e); float b=1.; if(uAir==1) b=pow(max(0.,sin(tt*(.8+s)+s*50.)),3.)*1.25; if(uAir==4) b=.5+.5*sin(tt*(4.+6.*s)+s*60.);
  vec4 mv=viewMatrix*vec4(p,1.); float sz=uAirS*(.5+s); mv.xy+=position.xy*sz; vZ=-mv.z; vC=vec4(mix(uAirC,uAirD,fract(s*7.7)),b*ed*m*uAirN*step(s,uQ*.34+.2)); if(vC.a<.002) mv.xyz=vec3(0.,0.,9.); gl_Position=projectionMatrix*mv;
}`;
  S.airF = /* glsl */`${S.soft} varying vec2 vUv; varying vec4 vC; varying float vZ; uniform int uAir;
void main(){ float r=length(vUv), a; if(uAir==2){ a=smoothstep(1.,.86,r)*(smoothstep(.55,.95,r)*.8+.08)+smoothstep(.24,.0,length(vUv-vec2(-.35,.38)))*.9; } else { a=smoothstep(1.,0.,r); a=a*a*.55+smoothstep(.34,.0,r); } a*=vC.a*softK(vZ)*smoothstep(1.2,5.,vZ); if(a<.003) discard; gl_FragColor=vec4(vC.rgb*a,1.); }`;

  // Soft halos that sit on lamps, mushrooms, candles and crystals. They wake as colour returns.
  S.haloV = /* glsl */`
${S.common}
attribute vec4 iP,iQ; varying vec2 vUv; varying vec4 vC; varying float vZ;
void main(){ vUv=position.xy; float e,m=rMask(iP.xyz,e); if(iQ.w<0.) m=1.; float f=.82+.18*sin(uTime*(2.+3.*fract(abs(iQ.w)))+iQ.w*40.); vec4 mv=viewMatrix*vec4(iP.xyz,1.); float z=-mv.z; mv.xyz*=1.-min(.6,iP.w*.35)/max(z,.7); mv.xy+=position.xy*iP.w*(.8+.2*f)*(.3+.7*m); vZ=z; vC=vec4(iQ.rgb,m*f*smoothstep(95.,55.,z)); if(vC.a<.004) mv.xyz=vec3(0.,0.,9.); gl_Position=projectionMatrix*mv; }`;
  S.haloF = /* glsl */`${S.soft} varying vec2 vUv; varying vec4 vC; varying float vZ; void main(){ float r=length(vUv); if(r>1.) discard; float a=pow(1.-r,2.6)*.5+pow(max(0.,1.-r*2.6),2.)*.35; a*=vC.a*softK(vZ-.5)*smoothstep(.5,2.5,vZ); gl_FragColor=vec4(vC.rgb*a,1.); }`;

  S.fxV = /* glsl */`varying vec2 vUv; varying vec3 vW,vN; varying float vZ; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vec3 s2=vec3(dot(modelMatrix[0].xyz,modelMatrix[0].xyz),dot(modelMatrix[1].xyz,modelMatrix[1].xyz),dot(modelMatrix[2].xyz,modelMatrix[2].xyz)); vN=normalize(mat3(modelMatrix)*(normal/s2)); vec4 mv=viewMatrix*w; vZ=-mv.z; gl_Position=projectionMatrix*mv; }`;
  S.fxF = /* glsl */`${S.soft} uniform sampler2D tNoise,tAtlas; uniform float uTime,uA,uT; uniform vec3 uCol,uCol2; uniform int uKind; varying vec2 vUv; varying vec3 vW,vN; varying float vZ;
void main(){
  vec3 V=normalize(cameraPosition-vW); float a=0.; vec3 c=uCol; float fz=abs(dot(normalize(vN),V));
  if(uKind==0){ float n=texture2D(tNoise,vec2(vUv.x*2.+uTime*.05,vUv.y*.8-uTime*.12)).r; a=pow(1.-vUv.y,1.6)*(.35+.9*n)*pow(fz,1.5)*smoothstep(0.,.03,vUv.y); }                          // beam
  else if(uKind==1){ float r=length(vUv-.5)*2.; float n=texture2D(tNoise,vUv*2.+uTime*.05).r; a=smoothstep(uT-.22,uT,r)*smoothstep(uT+.035,uT,r)*(.6+.8*n); if(r>1.) a=0.; }                     // ring
  else if(uKind==2){ float n=texture2D(tNoise,vUv*vec2(4.,2.)+uTime*vec2(.03,.05)).r; a=pow(1.-fz,2.2)*1.1+smoothstep(.62,.72,n)*.22+.03; c=mix(uCol,uCol2,n); }                                     // shell
  else if(uKind==3){ float n=texture2D(tNoise,vec2(vUv.x*5.,vUv.y*1.2)+uTime*vec2(.02,-.05)).r, n2=texture2D(tNoise,vec2(vUv.x*13.,vUv.y*3.)-uTime*vec2(.03,.04)).b; a=smoothstep(.0,.12,vUv.y)*pow(1.-vUv.y,1.5)*(.35+.6*smoothstep(.3,.75,n*.75+n2*.25)); a*=smoothstep(0.,.22,vUv.x)*smoothstep(1.,.78,vUv.x); c=mix(uCol,uCol2,n2); }  // curtain
  else if(uKind==4){ vec2 q=vUv-.5; float r=length(q)*2., t=atan(q.y,q.x); float s=smoothstep(.96,.9,r)*smoothstep(.78,.86,r)+smoothstep(.70,.66,r)*smoothstep(.60,.64,r); s+=smoothstep(.62,.58,r)*smoothstep(.42,.48,r)*smoothstep(.55,.75,sin(t*8.+uTime*.6)); s+=smoothstep(.90,.84,r)*smoothstep(.66,.72,r)*smoothstep(.65,.8,sin(t*24.-uTime*.4)); a=s*.8+pow(max(0.,1.-r),2.)*.35; }  // magic circle
  else if(uKind==5){ vec4 k=texture2D(tAtlas,vUv); a=k.a; }                                                                                                                                   // icon
  else if(uKind==6){ float n=texture2D(tNoise,vec2(vUv.x*3.+vUv.y*1.5-uTime*.25,vUv.y*1.1-uTime*.35)).r; a=smoothstep(.45,.75,n)*sin(vUv.y*3.14159)*(.3+.7*fz); }                               // whirl
  a*=uA*(uKind==4||uKind==1?clamp((lin(texelFetch(tDepth,ivec2(gl_FragCoord.xy),0).r)-vZ)*9.+1.,0.,1.):softK(vZ)); if(a<.003) discard; gl_FragColor=vec4(c*a,1.);
}`;

  // Ribbon trails, in the world (uFlat 0) or drawn straight on the screen (uFlat 1).
  S.ribV = /* glsl */`attribute vec4 aSide; varying vec2 vUv; varying float vA,vZ; uniform float uFlat,uW,uAsp; attribute vec3 aDir;
void main(){ vUv=vec2(aSide.x,aSide.y); vA=aSide.z; if(uFlat>.5){ vec2 d=normalize(aDir.xy+1e-5); vec2 n=vec2(-d.y,d.x)*aSide.x*uW*aSide.w; gl_Position=vec4(position.x+n.x/uAsp,position.y+n.y,0.,1.); vZ=-1.; } else { vec4 mv=viewMatrix*vec4(position,1.); vec3 d=mat3(viewMatrix)*aDir; vec2 n=normalize(vec2(-d.y,d.x)+1e-5); mv.xy+=n*aSide.x*uW*aSide.w; vZ=-mv.z; gl_Position=projectionMatrix*mv; } }`;
  S.ribF = /* glsl */`${S.soft} varying vec2 vUv; varying float vA,vZ; uniform vec3 uCol,uCol2; uniform float uA;
void main(){ float x=abs(vUv.x), a=pow(1.-x,2.)*.7+smoothstep(.35,.05,x)*.9; a*=vA*uA; if(vZ>0.) a*=softK(vZ); if(a<.003) discard; gl_FragColor=vec4(mix(uCol2,uCol,vA)*a,1.); }`;
})();
