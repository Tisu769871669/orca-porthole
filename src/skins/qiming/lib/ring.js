// 星空额度环：每帧用 step() 推进动画，values() 给出这一刻的数。
// 每 1% 是一颗星：外圈每周，里圈五小时，中间那颗跟着呼吸。
import { clamp } from '../../_kit/math.js';

export const RING_SIZE = 208 / 172; // 环本身占 1，四周多出来的放光

/* 坐标是设计尺寸的像素，圆心为原点，角度从 12 点顺时针，一圈是 1。C/A 是盖上去的颜色，L 是加上去的光 */
export const RING = `uniform vec2 uRes;uniform float uPx,uT,uDay;
uniform vec4 uV; /* inner, outer (0..1), inner known, outer known */
uniform vec4 uS; /* inner bad, outer bad, busy, channel known */
uniform vec4 uE; /* entrance, single ring, gather, ripple */
uniform vec4 uM; /* breath, light angle, stars on the outer ring, sky level */
uniform vec3 uFrom,uTo,uBad,uSky[5];
#define TAU 6.2831853
#define G1 uFrom
#define G2 uTo
#define BD uBad
vec3 C=vec3(0.),L=vec3(0.);float A=0.;const vec3 WH=vec3(1.);
float k1(float n){return fract(sin(n*127.1+311.7)*43758.5453);}
float k2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(k2(i),k2(i+vec2(1,0)),f.x),mix(k2(i+vec2(0,1)),k2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
float cov(float d){return clamp(.5-d/uPx,0.,1.);}
void over(vec3 c,float a){a=clamp(a,0.,1.);C=c*a+C*(1.-a);A+=(1.-A)*a;}
void cover(vec3 c,float a){L*=1.-a;over(c,a);}
void glow(vec3 c,float i){L+=c*i;}
vec2 dir(float a){return vec2(sin(a*TAU),cos(a*TAU));}
vec2 loc(vec2 p,float a){vec2 d=dir(a);return vec2(p.x*d.y-p.y*d.x,dot(p,d));}
float cross4(vec2 p,float w,float l){return exp(-abs(p.x)*w-abs(p.y)/l)+exp(-abs(p.y)*w-abs(p.x)/l);}
/* distance to the lit arc with round ends, so the halo is never cut */
float arcD(vec2 p,float r,float th,float R,float v){float e=min(length(p-vec2(0.,R)),length(p-R*dir(v)));return th<v?abs(r-R):e;}
vec3 deep(vec3 c){return uDay>.5?c:pow(c,vec3(1.7));}
/* four-point star: eight facets lit from one angle */
void star(vec2 p,float sz,float la,float known,float bad){
  vec2 q=abs(p)/sz,sg=vec2(p.x<0.?-1.:1.,p.y<0.?-1.:1.);bool up=q.y>q.x;
  float d=up?dot(q-vec2(0.,1.),vec2(.9797,.2006)):dot(q-vec2(.8,0.),vec2(.2605,.9655));
  vec2 n=normalize((up?vec2(.92,.40):vec2(.40,.92))*sg);
  float s=.5+.5*dot(n,dir(la));s=mix(s,smoothstep(0.,1.,s),.6);
  vec3 cool=s<.35?mix(vec3(.55,.42,.96),vec3(.56,.68,1.),s/.35):s<.7?mix(vec3(.56,.68,1.),vec3(.76,.93,1.),(s-.35)/.35):mix(vec3(.76,.93,1.),vec3(1.),(s-.7)/.3);
  if(uDay>.5)cool=mix(vec3(.70,.74,1.),vec3(1.),smoothstep(.10,.62,s)); /* on the light theme it sits on a coloured sky, so keep it near white */
  vec3 hot=uDay>.5?mix(vec3(.97,.62,.55),vec3(1.),smoothstep(.1,.7,s)):mix(vec3(.76,.25,.17),vec3(1.,.93,.90),s);
  vec3 rest=uDay>.5?mix(vec3(.50,.55,.71),vec3(.88,.91,.97),s):mix(vec3(.25,.30,.44),vec3(.64,.70,.83),s);
  vec3 c=mix(rest,mix(cool,hot,bad),known);
  c+=.16*(1.-smoothstep(0.,.05,abs(q.x-q.y)))*known*(1.-uDay);
  cover(c,cov(d*sz));
}
void orbit(vec2 p,float r,float th0,float R,float w,float v,float kn,float bad,float sd,float N,float al){
  if(al<.004)return;
  float g=uE.z,sw=(1.-g)*(1.-g)*.10,th=fract(th0+sw),px=TAU*R,big=N<50.?1.:0.;
  /* orbit: a hairline all the way round, lit as far as the reading */
  float hd=(v-th)*px,on=kn*clamp(hd/uPx+.5,0.,1.)*clamp(th*px/uPx+.5,0.,1.)*step(.0005,v),u=clamp(th/max(v,.001),0.,1.);
  float da=mix(step(.5,fract(th*50.)),1.,kn);
  over(uDay>.5?vec3(.46,.53,.76):vec3(.46,.56,.84),cov(abs(r-R)-.32)*(uDay>.5?.50:.32)*da*al);
  vec3 c1=G1,c2=G2,col=mix(mix(c1,c2,u),BD,bad);
  float ga=smoothstep(.25,1.,g)*al;
  float ad=arcD(p,r,th,R,v),ug=th<v?u:(length(p-R*dir(v))<length(p-vec2(0.,R))?1.:0.);
  vec3 cg=mix(mix(c1,c2,ug),BD,bad);
  float gone=th<v?0.:min(th-v,1.-th)*px; /* px past either end: on the line the halo dies fast, so it never reads as extra quota and leaves no seam */
  glow(deep(cg),mix(.26,1.,max(exp(-gone/1.5),smoothstep(1.5,7.,abs(r-R))))*kn*step(.0005,v)*ga*(uDay>.5?.46*exp(-ad/2.6)+.20*exp(-ad/7.5):.42*exp(-ad/3.2)+.26*exp(-ad/8.5))*(.6+.4*ug));
  float hw=uDay>.5?1.75:1.0;
  over(col,on*ga*cov(abs(r-R)-hw)*(uDay>.5?1.:.88));
  if(uDay>.5)over(vec3(1.),on*ga*cov(abs(r-R+.55)-.35)*.42); /* highlight along the arc */
  /* dust drifting along the lit arc */
  float cn=110.,ta=fract(th-uT*.0035),k0=floor(ta*cn);
  for(int i=-1;i<=1;i++){float k=mod(k0+float(i),cn),a=k1(k*1.7+sd),b=k1(k*3.3+sd+9.);vec2 c=(R+(a-.5)*w*2.1)*dir((k+.5)/cn+uT*.0035-sw);
    float d=length(p-c);
    if(uDay<.5)glow(mix(col,WH,.3*b),on*ga*exp(-d*d/(.22+.5*b*b))*(.12+.40*b)*.8);
    else over(mix(col,WH,.25*a),on*ga*exp(-d*d/(.30+.6*b*b))*(.18+.50*b)*step(hw,abs(r-R)));}
  /* stars, one per step */
  float x=floor(th*N);
  for(int i=-1;i<=1;i++){
    float k=mod(x+float(i),N),a=k1(k+sd),b=k1(k*2.3+sd+3.),c=k1(k*5.1+sd+7.),ce=(k+.5)/N;
    float m=mix(pow(a,2.6),.45+.45*a,big),li=kn*step(ce,v),z=clamp(ce/max(v,.001),0.,1.);
    float gk=smoothstep(b*.45,b*.45+.55,g);gk=mix(1.,gk,li);
    float rk=mix(20.+10.*c,R+(b-.5)*w*mix(mix(.95,.0,m),.12,big)*mix(1.,li,uDay),gk);
    vec2 q=p-rk*dir(ce-sw);float d=length(q);
    float tw=.74+.26*sin(uT*(.7+1.7*c)+b*TAU),wv=exp(-pow((rk-uE.w*98.)/8.,2.))*step(.001,uE.w)*step(uE.w,.999);
    vec3 cc=mix(mix(c1,c2,z),BD,bad);float rad=mix(.62,1.55,m)*mix(1.,1.25,big);
    float br=(li*gk*(.50+.50*z)*tw*(1.-.40*uS.z)+li*wv*1.2)*al;
    if(uDay<.5){glow(mix(cc,WH,.35+.45*m),br*exp(-d*d/(rad*rad))*1.9);glow(cc,br*(.10+.42*m)*exp(-d/(1.3+2.6*m)));
      glow(mix(cc,WH,.6),br*smoothstep(.45,.9,m)*.75*cross4(q,2.2,2.6));}
    else{float peak=max(big,step(k1(mod(k+1.,N)+sd),a)*step(k1(mod(k+N-1.,N)+sd),a)),bm=smoothstep(.12,.7,m)*mix(.35,1.,peak),sr=mix(.62,2.5,bm);
      glow(cc,br*bm*.55*exp(-d/3.4));
      over(mix(cc,vec3(.30,.10,.80),.18*(1.-bad)),br*1.5*max(cov(d-sr*.80),peak*bm*clamp(cross4(q,1.25,2.8+1.6*bm)*1.5-.24,0.,1.)));
      over(WH,br*1.6*mix(cov(d-.75)*.8*step(.05,m),bm*clamp(cross4(q,1.9,2.0)*1.25-.42,0.,1.),peak));}
    float hid=mix(step(mod(k,2.),.5),1.,kn);
    over(uDay>.5?vec3(.52,.59,.80):vec3(.50,.60,.86),(1.-li)*hid*al*cov(d-rad*.62)*(uDay>.5?.38:.30)*(1.+wv)*mix(.8,1.,kn));
  }
  /* the brightest star; pulled back a touch so its outer edge, not its centre, lands on the reading */
  vec2 q=p-R*dir(v-sw-min(mix(1.6,2.4,uDay)/px,v));float d=length(q),past=mix(1.,.30,clamp(loc(p,v-sw).x/1.6,0.,1.)*step(d,20.)),ha=kn*step(.0005,v)*ga*(1.-.4*uS.z);vec3 ec=mix(c2,BD,bad);
  if(uDay<.5){glow(WH,ha*(1.6*exp(-d*d/2.6)+.55*cross4(q,2.,4.6)));glow(ec,ha*past*.55*exp(-d/4.6));}
  else{glow(ec,ha*past*.80*exp(-d/4.4));over(ec,ha*max(cov(d-2.7),clamp(cross4(q,.95,6.6)*1.5-.16,0.,1.)));over(WH,ha*max(cov(d-1.1),clamp(cross4(q,1.7,3.6)*1.25-.34,0.,1.)));}
}
void main(){
  float e=uE.x,es=clamp(e,0.,1.),one=uE.y;vec2 p=(gl_FragCoord.xy-.5*uRes)*uPx;
  float r=length(p),th=fract(atan(p.x,p.y)/TAU+1.),kn=uS.w,bad=max(uS.x*(1.-one),uS.y),br=uM.x,en=uM.w;
  float RI=51.,RO=mix(74.,68.,one),room=mix(1.,mix(1.24,1.16,uDay),one); /* single ring leaves more room for the sky */
  /* slowly curling nebula */
  float a=r*.018/room-uT*.018;vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*p/room;
  float n=fbm(q*.034+3.),n2=fbm(q*.058+vec2(n*2.2,11.)),nb=smoothstep(.30,.82,n*.55+n2*.55);
  float w=uE.w,wr=w*98.,wa=pow(1.-w,1.4)*step(.001,w)*step(w,.999);
  if(uDay<.5){
    over(uSky[3],smoothstep(88.,66.,r)*.72*es);
    vec3 nc=mix(mix(uSky[0],uSky[1],smoothstep(.32,.66,n2)),uSky[2],smoothstep(.60,.85,n2)*.6);nc=mix(nc,uSky[4],bad*.30);
    glow(nc,nb*smoothstep(90.,30.,r/mix(1.,1.08,one))*en*(.86+.14*br)*.74*mix(1.,.55,bad)*(1.-.45*smoothstep(36.*room,50.*room,r))*es);
  }else{
    /* light theme: a dawn sky inside the orbits, paler as the quota runs down */
    float Rd=40.*room*mix(.90,1.,es),D=smoothstep(Rd+5.+5.*(n2-.5),Rd-6.,r)*es,y=.5+.5*p.y/Rd+(n-.5)*.95+.10*p.x/Rd;
    vec3 sky=mix(uSky[4],uSky[3],smoothstep(-.02,.26,y));
    sky=mix(sky,uSky[0],smoothstep(.20,.52,y));sky=mix(sky,uSky[1],smoothstep(.52,.92,y));
    sky=mix(sky,uSky[2],smoothstep(.58,.86,n2)*.55*smoothstep(.3,.8,y));
    sky=mix(sky,WH,smoothstep(.50,.90,n2*.6+n*.5)*.42);
    sky=mix(sky,mix(uSky[4]+vec3(0.,.06,.02),mix(uSky[3],BD,.38)+vec3(.04,.04,.03),smoothstep(.1,.95,y)),bad*.88);
    float lv=mix(0.,clamp(.42+.62*en+.12*bad,0.,1.),kn);
    sky=mix(mix(vec3(.80,.84,.92),vec3(.88,.91,.97),n),sky,lv);
    sky=mix(sky,sky*sky*vec3(.86,.84,.98),smoothstep(Rd-17.,Rd-2.,r)*.30*lv);
    sky=mix(sky,WH,.13);sky+=(.10+.06*br)*exp(-r/16.)*kn;
    over(mix(uSky[0],vec3(.62,.68,.94),.55),smoothstep(Rd+17.,Rd-4.,length(p+vec2(0.,1.5)))*.30*es*mix(.4,1.,kn));
    cover(clamp(sky,0.,1.),D);
    over(vec3(.93,.95,1.),smoothstep(94.,60.,r)*(1.-D)*.35*es);
  }
  /* far stars */
  vec2 g=p/6.5,gi=floor(g);float s=k2(gi),sz=step(uDay>.5?.84:.80,s);vec2 so=(vec2(k2(gi+3.),k2(gi+8.))-.5)*.6;float sd=length(g-gi-.5-so)*6.5;
  float far=sz*(.25+.55*fract(s*41.))*(.7+.3*sin(uT*(.5+s)+s*90.))*es*mix(.5,1.,kn);
  if(uDay<.5)glow(vec3(.80,.90,1.),far*exp(-sd*sd*2.6)*smoothstep(92.,60.,r)*.6);
  else over(WH,far*exp(-sd*sd*1.9)*1.35*smoothstep(42.*room,34.*room,r));
  /* ripple */
  float wb=exp(-pow((r-wr)/(1.4+5.*w),2.))*wa*mix(1.,.62*smoothstep(.34,.66,vn(dir(th)*2.6+uT*.35)),uS.z);
  if(uDay<.5)glow(mix(mix(G1,G2,w),BD,bad),wb*.95);
  else{float ins=smoothstep(44.*room,41.*room,r);over(WH,wb*ins*.9);glow(mix(mix(G1,G2,w),BD,bad),wb*(1.-ins)*.62);}
  orbit(p,r,th,RO,8.5,uV.y,uV.w,uS.y,2.,uM.z,1.);
  orbit(p,r,th,RI-14.*one,6.5,uV.x,uV.z,uS.x,31.,100.,1.-one);
  /* centre star follows breath and quota */
  vec3 sc=mix(mix(G1,G2,.42),BD,bad);float pw=kn*en*es,ss=max(e,.01)*(1.+.045*br*kn)*mix(1.,1.26,one);
  if(uDay<.5){
    glow(sc,pw*((.95+.50*br)*exp(-r/(8.+4.*br))+(.20+.14*br)*exp(-r/26.)));
    glow(mix(sc,WH,.6),pw*(.50+.45*br)*(exp(-abs(p.x)*1.5-abs(p.y)/(11.+5.*br))+exp(-abs(p.y)*1.5-abs(p.x)/(8.5+4.*br))));
  }else{
    float dw=kn*es*(.55+.45*en);
    over(WH,dw*((.55+.20*br)*exp(-r/(10.+3.*br))+.22*exp(-r/24.)));
    over(WH,dw*(.55+.30*br)*(exp(-abs(p.x)*1.1-abs(p.y)/(13.+5.*br))+exp(-abs(p.y)*1.1-abs(p.x)/(10.+4.*br))));
    over(mix(vec3(.26,.24,.78),vec3(.62,.16,.22),bad),kn*es*.20*smoothstep(2.6,0.,(abs(p.x)*.9797+(abs(p.y)-23.*ss)*.2006)+(abs(p.y)>abs(p.x)?0.:99.))); /* soft shadow so the white star stands out */
    over(mix(vec3(.26,.24,.78),vec3(.62,.16,.22),bad),kn*es*.20*smoothstep(2.6,0.,(abs(p.y)*.9655+(abs(p.x)-18.4*ss)*.2605)+(abs(p.y)>abs(p.x)?99.:0.)));
  }
  star(p,23.*ss,uM.y,kn,bad);
  /* composite: add light on dark, lay colour on light; dither against banding */
  float nz=(k2(gl_FragCoord.xy)-.5)/170.,al;vec3 o;
  if(uDay<.5){vec3 l=1.-exp(-L*1.15);o=C+l*(1.-C*.55);al=max(A,max(o.r,max(o.g,o.b)));}
  else{float m=max(L.r,max(L.g,L.b)),gg=1.-exp(-m*1.05);vec3 lc=L/max(m,1e-4);o=lc*gg+C*(1.-gg);al=gg+A*(1.-gg);}
  o=clamp(o+nz*al,0.,1.);al=clamp(al,0.,1.);O=vec4(min(o,vec3(al)),al);
}`;

// 颜色都是 0–1 的 RGB。from → to 是亮段从头到尾；bad 是告急；sky 五色：夜里是 紫、蓝、青、底、告急时的云，白天是 紫、蓝、青、粉、桃
const NIGHT = { light: 0, from: [0.498, 0.89, 1], to: [0.655, 0.545, 1], bad: [1, 0.525, 0.439], sky: [[0.44, 0.24, 0.95], [0.16, 0.42, 0.98], [0.3, 0.82, 1], [0.012, 0.017, 0.048], [0.8, 0.26, 0.42]] };
const DAY = { light: 1, from: [0.02, 0.6, 0.9], to: [0.46, 0.26, 0.98], bad: [0.86, 0.23, 0.13], sky: [[0.53, 0.42, 0.98], [0.2, 0.5, 0.98], [0.45, 0.86, 1], [0.97, 0.54, 0.8], [1, 0.72, 0.62]] };
const COLORS = {
  dark: {
    night: NIGHT,
    dawn: { ...NIGHT, from: [1, 0.74, 0.56], to: [0.74, 0.56, 1], sky: [[0.62, 0.26, 0.72], [0.92, 0.42, 0.46], [1, 0.7, 0.48], [0.04, 0.024, 0.062], [0.8, 0.26, 0.42]] },
    day: { ...NIGHT, from: [0.55, 0.96, 0.88], to: [0.42, 0.7, 1], sky: [[0.12, 0.36, 0.72], [0.1, 0.56, 0.78], [0.45, 0.92, 0.86], [0.01, 0.03, 0.04], [0.8, 0.3, 0.36]] },
    dusk: { ...NIGHT, from: [1, 0.66, 0.5], to: [0.82, 0.46, 0.92], sky: [[0.5, 0.2, 0.7], [0.86, 0.28, 0.5], [1, 0.56, 0.4], [0.045, 0.018, 0.05], [0.86, 0.24, 0.36]] },
  },
  light: {
    day: DAY,
    dusk: { ...DAY, from: [0.95, 0.46, 0.24], to: [0.66, 0.26, 0.66], sky: [[0.86, 0.46, 0.8], [0.98, 0.52, 0.44], [1, 0.74, 0.52], [0.98, 0.56, 0.62], [1, 0.8, 0.62]] },
    dawn: { ...DAY, from: [0.9, 0.42, 0.5], to: [0.46, 0.34, 0.9], sky: [[0.68, 0.48, 0.96], [0.86, 0.5, 0.86], [1, 0.74, 0.66], [0.98, 0.6, 0.7], [1, 0.8, 0.66]] },
    night: { ...DAY, from: [0.12, 0.48, 0.92], to: [0.34, 0.28, 0.9], sky: [[0.42, 0.4, 0.96], [0.28, 0.42, 0.96], [0.5, 0.74, 1], [0.7, 0.6, 0.96], [1, 0.82, 0.6]] },
  },
};
export const ringColors = (sky) => COLORS[sky.scheme][sky.mix < 0.5 ? sky.from : sky.to];

const EASE = { out: (x) => 1 - (1 - x) ** 3, back: (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2, soft: (x) => x * x * (3 - 2 * x) };
const known = (v) => typeof v === 'number' && Number.isFinite(v);

export function createRing() {
  const p = { a: 0, b: 0, ka: 0, kb: 0, ba: 0, bb: 0, alive: 0, one: 0, in: 1, g: 1, wave: 0, level: 0.6 };
  const moves = new Map(); // 哪个量 → 正在怎么走
  let target = { a: null, b: null, bada: false, badb: false };
  let clock = 0;           // 动画走了多久，毫秒
  let t = 17;              // 星云和呼吸的时间，秒
  let out = false;

  const one = () => (known(target.a) || target.a !== undefined ? 0 : 1);
  const alive = () => (known(target.a) || known(target.b) ? 1 : 0);
  const level = () => { const wa = known(target.a) ? 0.65 : 0; const wb = known(target.b) ? 0.35 : 0; return wa + wb ? (wa * (target.a ?? 0) + wb * (target.b ?? 0)) / 100 / (wa + wb) : 0.6; };
  const set = (name, to, ms = 0, { ease = EASE.out, delay = 0, from, done } = {}) => { if (ms || delay) moves.set(name, { from, to, start: clock + delay, ms, ease, done }); else { moves.delete(name); p[name] = to; } };

  /** 直接摆成现在的数，动画作废。 */
  function settle() {
    moves.clear();
    out = false;
    Object.assign(p, { in: 1, g: 1, wave: 0, alive: alive(), one: one(), level: level() });
    for (const n of ['a', 'b']) { p[`k${n}`] = known(target[n]) ? 1 : 0; if (known(target[n])) p[n] = target[n]; p[`b${n}`] = target[`bad${n}`] ? 1 : 0; }
  }
  function land() {
    out = false;
    for (const n of ['a', 'b']) {
      if (known(target[n])) { p[n] = target[n]; set(`b${n}`, target[`bad${n}`] ? 1 : 0); set(`k${n}`, 1, p[`k${n}`] < 1 ? 200 : 0); } else { set(`k${n}`, 0, 260, { ease: EASE.soft }); set(`b${n}`, 0, 260); }
    }
    set('alive', alive(), 320, { ease: EASE.soft });
    set('one', one(), 460, { ease: EASE.soft });
    set('level', level(), 460, { ease: EASE.soft });
    set('g', 1, 820);
    p.wave = 0;
    set('wave', 1, 1150, { from: 0 });
  }

  return {
    get moving() { return moves.size > 0; },
    /** @param rings 部件给的 [外圈, 里圈]，可能少一个或都没有 */
    aim(rings) {
      const [outer, inner] = rings;
      target = { a: rings.length === 1 ? undefined : inner?.left ?? null, b: outer?.left ?? null, bada: Boolean(inner?.low), badb: Boolean(outer?.low) };
    },
    settle,
    /** 打开：星从中间散开，落到各自的位置，再推一道波。 */
    enter() { settle(); p.in = p.g = 0; set('in', 1, 520, { ease: EASE.back }); set('g', 1, 1050); set('wave', 1, 1150, { from: 0 }); },
    /** 换了一家：旧的星先往里收，换成新数再放出去。 */
    swap() {
      out = true;
      for (const n of ['a', 'b']) { moves.delete(n); if (!known(target[n])) set(`k${n}`, 0, 260, { ease: EASE.soft }); }
      set('g', 0.42, 140, { ease: EASE.soft, done: land });
    },
    /** 同一家来了新数。 */
    flow() {
      if (out) return;
      for (const n of ['a', 'b']) {
        const v = target[n];
        if (!known(v)) { moves.delete(n); set(`k${n}`, 0, 900, { ease: EASE.soft }); set(`b${n}`, 0, 400); continue; }
        if (p[`k${n}`] < 0.02) p[n] = v;
        set(`k${n}`, 1, p[`k${n}`] < 1 ? 300 : 0);
        if (p[n] !== v || moves.has(n)) set(n, v, 500, { ease: EASE.soft });
        set(`b${n}`, target[`bad${n}`] ? 1 : 0, 320, { ease: EASE.soft });
      }
      set('alive', alive(), 500, { ease: EASE.soft });
      set('one', one(), 460, { ease: EASE.soft });
      set('level', level(), 500, { ease: EASE.soft });
    },
    ripple() { if (!moves.has('wave')) { p.wave = 0; set('wave', 1, 1150, { from: 0 }); } },
    step(seconds) {
      clock += seconds * 1000;
      t += seconds * (1 + 0.9 * Math.max(p.ba, p.bb));
      for (const [name, move] of [...moves]) {
        if (clock < move.start || moves.get(name) !== move) continue;
        move.from ??= p[name];
        const k = move.ms ? clamp((clock - move.start) / move.ms) : 1;
        p[name] = move.from + (move.to - move.from) * move.ease(k);
        if (k >= 1) { p[name] = move.to; moves.delete(name); move.done?.(); }
      }
      if (p.wave === 1) p.wave = 0;
    },
    /** @param n 画布边长，屏幕像素 */
    values(n, colors) {
      const per = Math.max(p.ba, p.bb) > 0.5 ? 2.6 : 5.4;
      const x = (t / per) % 1;
      const breath = x < 0.42 ? EASE.soft(x / 0.42) : 1 - EASE.soft((x - 0.42) / 0.58);
      return {
        uRes: [n, n], uPx: 208 / n, uT: t, uDay: colors.light, uFrom: colors.from, uTo: colors.to, uBad: colors.bad, 'uSky[0]': colors.sky.flat(),
        uV: [p.a / 100, p.b / 100, p.ka, p.kb], uS: [p.ba, p.bb, 0, p.alive], uE: [p.in, p.one, p.g, p.wave],
        uM: [breath * 2 - 1, -0.13 + 0.1 * Math.sin(t * 0.4), 100, 0.1 + (0.24 + 0.66 * p.level) * p.alive],
      };
    },
    now: p,
  };
}
