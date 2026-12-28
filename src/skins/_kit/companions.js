// 由 tools/companions.py 从 companions/companions.js 生成，别直接改。
import { CompanionLife } from './life.js';
/* 伙伴：给它一份状态表，它画在一块透明画布上。不依赖别的部件。
   素材是离线渲染好的帧，分层存（底色、主光、灯光、透明度、花色），这里只做合成：
   取帧、按天色上光、画水里的倒影、脚下的影子和墨晕。没有光线步进，着色器很短。
   谁演哪一段、走到哪，在 life.js；去哪的规划在 roam.js。先加载那两个。 */
export const Companions = (function (G) {
'use strict';
const { Life, hash } = CompanionLife;
const VERT = `#version 300 es
in vec2 q; uniform vec4 uRect; uniform vec3 uView; uniform vec3 uTilt; out vec2 vP;      // uView：画布宽、高，左边从哪儿画起；uTilt：绕哪一点歪多少
void main(){ vP=q; vec2 r=uRect.xy+q*uRect.zw-uTilt.xy; float c=cos(uTilt.z),s=sin(uTilt.z); vec2 p=(uTilt.xy+vec2(r.x*c-r.y*s,r.x*s+r.y*c)-vec2(uView.z,0.))/uView.xy*2.-1.; gl_Position=vec4(p.x,-p.y,0.,1.); }`;
const HEAD = `#version 300 es
precision highp float; precision highp sampler2DArray; in vec2 vP; out vec4 o;
uniform sampler2DArray uT; uniform float uF; uniform vec2 uC; uniform vec2 uO; uniform float uTap; uniform float uFlip; uniform vec2 uStep;
uniform float uVis;                                       // 半路打断时两张叠着换，这张露出多少
uniform vec4 uB; uniform vec4 uMir;                       // 倒影：x 开关，y 时间，z 强度，w 起伏
float T(vec2 p){ vec2 s=vec2(2.*uC.x,3.*uC.y); return texture(uT,vec3(p/s,uF)).r; }
vec2 K(vec2 p,vec2 m){ return clamp(p,vec2(.5),m-.5); }
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
vec3 sr(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
`;
const LOOP = `
void main(){ vec4 s=vec4(0.); float n=uTap; vec2 base=uB.xy+vP*uB.zw; if(uFlip<0.) base.x=uC.x-base.x; float fade=1.;
  if(uMir.x>.5){ float d=base.y-uO.y; if(d<0.) discard; float w=(n2(vec2(base.x*.030,d*.16-uMir.y*1.1))-.5)*(2.+d*.16)+(n2(vec2(base.x*.09+9.,d*.45-uMir.y*1.9))-.5)*(1.+d*.05);
    base.x+=w*uMir.w; base.y=uO.y-d*1.12+(n2(vec2(base.x*.05,d*.3-uMir.y*1.4))-.5)*3.; fade=uMir.z*exp(-d*.0125)*(.72+.42*n2(vec2(base.x*.045,d*.36-uMir.y*1.3))); }
  for(float j=0.;j<n;j++) for(float i=0.;i<n;i++) s+=S(base+((vec2(i,j)+.5)/n-.5)*uStep);
  o=s/(n*n)*fade*uVis; }`;
const LIT = HEAD + `uniform vec3 uAmb,uKey,uLampC,uTint,uM1; uniform float uLamp,uM1k,uClip,uCh,uWire,uWet,uSide; uniform vec2 uSq; 
float D(float v){ return pow(v,2.2)*2.6; }
vec4 S(vec2 p){ if(p.x<0.||p.y<0.||p.x>uC.x||p.y>uC.y) return vec4(0.);
  vec2 a=K(p,uC), h=K(p*.5,uC*.5), v=vec2(a.x,K(vec2(a.x,p.y*.5),vec2(uC.x,uC.y*.5)).y);
  float A=T(a+vec2(0.,uC.y))/uSq.x; A=smoothstep(.02,.98,A); if(uClip>0.) A*=1.-smoothstep(uO.y-1.,uO.y+1.,p.y)*uClip; if(A<=.002) return vec4(0.);
  float y=T(a),u=(T(h+vec2(0.,2.*uC.y))-.50196)/uCh,w=(T(h+vec2(uC.x,2.*uC.y))-.50196)/uCh;
  vec3 b=vec3(y+1.5748*w,y-.1873*u-.4681*w,y+1.8556*u); b=pow(max(b,0.),vec3(2.2))*2.6;
  float k=D(T(a+vec2(uC.x,0.))/uSq.y),l=D(T(v+uC)),m=T(v+vec2(uC.x,uC.y*1.5)); l=max(0.,l-.004); if(uSide!=0.){ if(uSide<0.) k=l; l=0.; }   // 没有灯的段落，灯光层里存的是“光从另一边来”：整只镜像时换用它
  float L=dot(b,vec3(.3,.5,.2)); b=mix(b,(L*1.1+.02)*uM1,m*uM1k);
  if(uWire>0.){ vec2 q=v+vec2(uC.x,uC.y*1.5); float n=max(max(T(q+vec2(5.,0.)),T(q-vec2(5.,0.))),max(T(q+vec2(0.,3.)),T(q-vec2(0.,3.)))); float g=clamp((n-m)*1.7-.15,0.,1.)*smoothstep(.02,.14,L); b=mix(b,L*vec3(1.75,1.12,.42),g*uWire); }   // 珐琅之间的掐丝：太细，色度存不下，按蒙版认出来染回金色
   float mx=max(b.r,max(b.g,b.b)); vec3 ch=(b+.06)/(mx+.06), ck=mix(ch,vec3(1.),uWet*smoothstep(.35,1.3,k));   // 壳上那层水的反光是白的，不跟着壳的颜色走
  vec3 lc=uLampC*l; lc.g*=1.+.24*min(l,2.); lc.b*=1.+.9*min(l,2.2);
  vec3 c=b*uAmb+k*uKey*ck+lc*uLamp*(.6+.4*ch); c*=uTint; c=c/(1.+.18*c)*1.06; return vec4(sr(c)*A,A); }` + LOOP;
const INK = HEAD + `uniform vec3 uPaper,uInk,uRed,uLampC; uniform float uLamp,uCap,uM1k,uAmp,uBloom,uGl; uniform vec2 uLp; uniform vec3 uBd;
vec4 S(vec2 p){ if(p.x<0.||p.y<0.||p.x>uC.x||p.y>uC.y) return vec4(0.); vec2 a=K(p,uC);
  float d=T(a),c=T(a+vec2(uC.x,0.)),A=T(a+vec2(0.,uC.y)),l=T(a+uC); d=max(0.,d-.012)/.988; c=max(0.,c-.012)/.988; A=smoothstep(.03,.97,A);
  float d0=d; d=d*mix(uCap,1.,smoothstep(.93,.97,d)); d=clamp(d*(1.+uM1k*(1.-smoothstep(.90,.95,d0))),0.,1.); float wet=0.; if(uBloom<.999){ float n=n2(p*.026)*.20+n2(p*.075+7.)*.11+n2(p*.21)*.05+mix(max(0.,uO.y-p.y)/uC.y*.72+abs(p.x-uO.x)/uC.x*.20,min(1.,length(p-uBd.xy)/(uAmp*1.65))*.80,uBd.z);   /* 冒头从脚下往上洇；离开时往那一滴里收 */ float m=smoothstep(n,n+.17,uBloom*1.42); wet=m*(1.-m)*4.; A*=m; c*=m; l*=m; d=d*m+wet*.30*smoothstep(.02,.4,A); } vec3 pp=uPaper; float g=exp(-dot(p-uLp,p-uLp)/(uAmp*uAmp)); pp=mix(pp,pp*vec3(1.10,.93,.74)+vec3(.05,.02,.0),g*uLamp*.8);
  vec3 col=pp*A; float al=A; col=mix(col,uRed,c); al=al+c-al*c; col=mix(col,uInk+uRed*g*uLamp*.10+uLampC*g*uLamp*uGl,d); al=al+d-al*d;
  float e=l*uLamp; col=1.-(1.-col)*(1.-uLampC*e); col=min(col,vec3(1.)); return vec4(col,max(al,max(col.r,max(col.g,col.b)))); }` + LOOP;      // 灯笼照到身子外面的光也要有透明度，理由见 glow()
/* 每样单独编一支（KIND 换成编号），只编这套皮肤用得到的：别让一个像素把所有分支都走一遍。
   几样画在身子前后的东西：10 上下化开 1 灯晕 2 接触的影子 3 水面的涟漪 4 墨晕 5 灯落在水上、台面上的光 6 尾流 11 水下过路 7 气泡 8 一滴墨 9 水花 */
const FX = `#version 300 es
precision highp float; in vec2 vP; out vec4 o; const int uK=KIND; uniform vec4 uCol; uniform float uTm,uSd; uniform vec4 uA; uniform vec2 uPx;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
/* 一团光。只给颜色、透明度写 0 的话，屏幕带色彩配置时浏览器转色要先除以透明度，那些像素会整个丢掉。
   所以透明度跟着光的亮度走；盖住的那点背景按大致的底色 B 补回来，看上去还是“加上去的光”。浅底上最多盖六成，底下的刻度还看得见 */
vec4 glow(vec3 L,vec3 B){ vec3 q=L/max(vec3(.04),1.-B); float A=min(max(q.r,max(q.g,q.b)),B.r>.5?.6:1.); return vec4(min(L+A*B,vec3(A)),A); }
float fb(vec2 p){ return n2(p)*.55+n2(p*2.1+3.)*.29+n2(p*4.3+7.)*.16; }
void main(){ vec2 p=vP*2.-1.; float a=0.; float r=length(p); vec3 c=uCol.rgb;
  if(uK==1){ a=pow(max(0.,1.-r),2.6)*.75+exp(-r*r*26.)*.55; a*=smoothstep(1.,.75,r); a=max(0.,a*uCol.a+(h1(gl_FragCoord.xy)-.5)*.006*step(.001,a)); o=uA.x>.5?vec4(c*a,a):glow(c*a,uA.yzw); return; }
  if(uK==10){ o=vec4(0.,0.,0.,uA.x>0.?vP.y:1.-vP.y); return; }   // 上下边上化开，不留切口
  if(uK==2){ a=exp(-r*r*3.4)*smoothstep(1.,.7,r); }
  if(uK==3){ float e=uA.x; for(int i=0;i<3;i++){ float ph=fract(uTm*uA.y+float(i)/3.); float R=mix(e,1.,ph); float an=atan(p.y,p.x); float w=.030+.03*ph; float d=(r-R+(n2(vec2(an*2.5+float(i)*7.,uTm*.6))-.5)*.05)/w; float s=exp(-d*d)*(1.-ph)*(1.-ph)*smoothstep(0.,.14,ph)*(.35+.65*n2(vec2(an*3.+uSd+float(i)*3.,uTm*.35)))*(.45+.55*smoothstep(-.3,.9,p.y)); a+=s; }
    float d=(r-e)/.045; a+=.85*exp(-d*d)*(.35+.65*n2(vec2(atan(p.y,p.x)*3.+uSd,uTm*.8)))*smoothstep(-.7,.25,p.y)*uA.z; a*=smoothstep(1.,.86,r); }
  if(uK==4){ float n=fb(vP*vec2(7.,3.5)+uSd); float f=1.-smoothstep(.25,1.,r+(n-.5)*.75); float rim=exp(-pow((r+(n-.5)*.75-.60)/.10,2.)); a=(f*.55*(.5+n)+rim*.22)*uA.x; a*=.93+.14*n2(vP*uPx*.35); a*=smoothstep(1.,.8,r); }
  if(uK==5){ float w=(n2(vec2(vP.y*13.-uTm*1.5,uSd))-.5)*.55*vP.y; float x=p.x+w; float b=.55+.6*n2(vec2(p.x*3.+4.,vP.y*17.-uTm*2.1)); a=exp(-x*x*(7.-4.*vP.y))*exp(-vP.y*2.6)*mix(1.,b,uA.x)*smoothstep(1.,.9,abs(p.x))*smoothstep(1.,.8,vP.y); o=glow(c*a*uCol.a,uA.yzw); return; }
  if(uK==6){ float x=vP.x, y=p.y; for(int i=0;i<4;i++){ float s=i<2?1.:-1., k=float(i%2); float yy=y-s*(.10+(.42+.34*k)*(1.-x))-(n2(vec2(x*7.+uTm*3.2+k*5.,uSd+float(i)))-.5)*.16; float w=.045+.05*(1.-x); a+=exp(-yy*yy/(w*w))*(.4+.6*n2(vec2(x*9.+uTm*5.+k*3.,float(i)*4.+uSd)))*(s>0.?1.:.55)*(1.-.4*k); } a*=smoothstep(0.,.35,x)*smoothstep(1.,.80,x)*uA.x; }
  if(uK==9){ float T=uA.x, asp=uPx.x/uPx.y, hi=0.; for(int i=0;i<22;i++){ float s=float(i)+uSd*1.7, a1=h1(vec2(s,1.)), a2=h1(vec2(s,2.)), a3=h1(vec2(s,3.)), sg=i%2==0?1.:-1., vx=(.05+.50*a1*a1+.12*a2)*1.25, vy=.70+1.75*a2*(1.-.45*a1), gv=1.55+.55*a3; float x=sg*(uA.y*(.86+.28*a3)+vx*T), y=vy*T-gv*T*T, r=(.011+.027*a3*a3)*(1.-.35*T); if(y<0.) continue;   // 大小不一的水珠，各飞各的弧线
    vec2 v=vec2(sg*vx*asp,vy-2.*gv*T), d=vec2((p.x-x)*asp,(1.-vP.y)-y); v/=length(v)+1e-4; float l=dot(d,v), w=dot(d,vec2(-v.y,v.x)), q=length(vec2(l*.78,w)); a+=smoothstep(r*1.3,r*.6,q)*.62; hi+=smoothstep(r*.62,r*.12,length(vec2(l,w)-vec2(r*.25,-r*.22))); } a=clamp(a,0.,1.); hi=clamp(hi,0.,1.); a=max(a,hi*.95)*smoothstep(1.,.74,T); c=mix(uCol.rgb*.86,vec3(1.),hi);
    if(uA.z>0.){ float u=min(1.,T*1.7), R=uA.y*(.95+.85*T)+.05, y=1.-vP.y, H=.52*uA.z*(1.-pow(2.*u-.72,2.)*.62)*(1.-smoothstep(.34,.82,T)), top=H*.34*exp(-pow(p.x/(R*1.25),4.));      // 底下连成一圈
      for(int i=0;i<7;i++){ float s=float(i)+uSd*3., b=h1(vec2(s,11.)), q=(float(i)/6.*2.-1.+(b-.5)*.18)*R*1.12, x=p.x-q-sign(q)*y*(.22+.30*T)*abs(q)/R, w=.040+.030*h1(vec2(s,12.)); top=max(top,H*(.50+.62*h1(vec2(s,13.)))*(.62+.38*abs(q)/R)*exp(-pow(abs(x)/w,2.6)*.5)); }
      float in_=smoothstep(top+.012,top-.018,y)*step(.010,top), k=in_*(.15+.30*n2(vec2(p.x*30.,y*9.-T*6.))+.55*smoothstep(top-.075,top,y)); a=max(a,k*(1.-T*.9)); c=mix(c,vec3(1.),k*.45); } }      // 水冠：中间砸开，两边立起一圈水
  if(uK==11){ float x=p.x*uA.y, q=uPx.x/uPx.y, h=exp(-pow((x-.30)/.26,2.)); a=exp(-pow((vP.y-.46+.26*h)/.075,2.))*h*.95+exp(-pow((vP.y-.62)/.10,2.))*exp(-pow((x+.25)/.45,2.))*.30;      // 水下有东西过去：水面隆起一道，后面拖一串气泡
    for(int i=0;i<8;i++){ float s=float(i)+uSd, b=h1(vec2(s,2.)), f=fract(uTm*(.8+.5*b)+h1(vec2(s,7.))); vec2 d=vec2((x-.22+1.05*f*(.45+.55*b))*q,(vP.y-.60+.22*f-.20*(h1(vec2(s,3.))-.5))*2.); float r=(.09+.12*b)*(1.-.5*f), l=length(d); a+=(smoothstep(r,r*.7,l)-.55*smoothstep(r*.75,r*.45,l))*(1.-f)*.9; } a*=smoothstep(1.,.82,abs(p.x))*uA.x; }
  if(uK==8){ float y=vP.y; vec2 b=vec2(p.x,(y-.68)*2.); float d=length(b)-.62, w=.60*pow(clamp(y/.68,0.,1.),1.7); float t=max(abs(p.x)-w,y-.68); a=smoothstep(.10,-.06,min(d,t))*(.88+.12*n2(vP*5.+uSd)); }
  if(uK==7){ float rr=r/.86, ed=smoothstep(1.03,.97,rr), rim=pow(clamp(rr,0.,1.),5.); vec2 h=p-vec2(-.36,-.40); float hi=exp(-dot(h,h)*26.), lo=exp(-pow((length(p-vec2(.10,.12))-.52)/.10,2.))*smoothstep(.1,.9,dot(normalize(p+1e-4),vec2(.7,.7)));
    c=mix(uCol.rgb,mix(vec3(1.,.80,.72),vec3(.74,.92,1.),n2(p*1.6+uSd)),.45); a=ed*(.07+.62*rim+.30*lo)+ed*hi*.95; c=mix(c,vec3(1.),clamp(ed*hi*1.2,0.,1.)); a*=uA.x; 
    if(uA.y>0.){ float T=uA.y; vec2 w=p*1.7; a=0.; for(int i=0;i<9;i++){ float s=float(i)+uSd, b1=h1(vec2(s,4.)), b2=h1(vec2(s,5.)), an=(float(i)+b1*.8)*.698; vec2 e=vec2(cos(an),sin(an))*(.74+(.30+.55*b2)*T)+vec2(0.,.42*T*T); float z=(.050+.075*b1)*(1.-.55*T); a+=smoothstep(z*1.25,z*.45,length(w-e))*(.6+.4*b2); } a*=1.-T*T*.8; c=mix(uCol.rgb,vec3(1.),.45); } }   // 破了：几点水沫散开、往下掉
  a=clamp(a,0.,1.)*uCol.a; o=vec4(c*a,a); }`;

const WAITLAMP = [1.0, .50, .15], KINDS = { water: [1, 3, 5, 6, 7, 9, 10, 11], ledge: [1, 2, 5, 10], ink: [1, 4, 8, 10] };
const SKINS = {
  qiming: { who: 'seal', life: 'seal', half: 52, px: 26, ground: 'water',
    dark: { back: [.045, .085, .15], amb: [.27, .35, .53], key: [.62, .45, .28], lamp: 1.05, line: [.62, .80, .95, .50], halo: [1, .60, .22, .50], refl: .50 },
    light: { back: [.62, .80, .87], amb: [.90, .97, 1.03], key: [.66, .60, .52], lamp: .85, line: [1, 1, 1, .85], halo: [1, .70, .32, .55], haloA: 1, refl: .40, spill: .30 },
    vary: [{ m1: .55 }, { tint: [1.10, 1.04, .94], m1: 1 }, { tint: [.62, .68, .80], m1: .3 }, { tint: [1.22, 1.15, 1.04], m1: 0 }], m1col: [.13, .13, .15],
    kinds: { claude: { who: 'crab', life: 'crab', half: 56, px: 24, wet: 1, m1: 0, vary: [{}], ring: [3.1, .50, .60], fidgets: ['fidget', 'bubble', 'scuttle'] } } },   // 正在和用户说话的 Claude：坐在浮木上的小螃蟹
  ziwu: { who: 'owl', life: 'owl', half: 36, px: 25, ground: 'ledge', wire: .9,
    dark: { back: [.06, .08, .14], amb: [.62, .66, .80], key: [.62, .52, .40], lamp: 1.05, shadow: [0, 0, 0, .75], halo: [1, .62, .24, .50], beam: [.72, .86, 1, .75] },
    light: { back: [.95, .93, .89], amb: [.92, .92, .92], key: [.62, .57, .48], lamp: .80, shadow: [.28, .20, .10, .50], halo: [1, .72, .34, .50], haloA: 1, spill: .5, beam: [.35, .55, .95, .55] },
    vary: [{ m1col: [.10, .20, .62], m1: .35 }, { m1col: [.08, .46, .42], m1: .95, tint: [1, .97, .95] }, { m1col: [.62, .11, .13], m1: .95, tint: [1.02, .95, .90] }, { m1col: [.34, .36, .42], m1: .95, tint: [.92, .95, 1.03] }] },
  yuanshan: { who: 'rabbit', life: 'rabbit', half: 40, px: 24, ground: 'ink',
    dark: { back: [.09, .095, .10], paper: [.80, .787, .757], ink: [.115, .12, .135], red: [.78, .20, .14], cap: .74, lamp: .95, blot: [.02, .02, .025, .75], drop: [.58, .57, .54, .95], glint: .42, halo: [1, .32, .16, .50] },
    light: { back: [.94, .93, .89], paper: [.945, .934, .902], ink: [.095, .095, .105], red: [.72, .165, .115], cap: 1, lamp: .85, blot: [.12, .12, .13, .50], drop: [.11, .11, .12, .92], halo: [.96, .45, .30, .34], haloA: 1 },
    vary: [{ m1: 0 }, { m1: .22 }, { m1: -.32 }, { m1: .10 }] } };
for (const S of Object.values(SKINS)) for (const k in S.kinds) S.kinds[k] = Object.assign({}, S, S.kinds[k]);
const nap = ms => new Promise(r => setTimeout(r, ms));
function bytes(b64) { if (typeof b64 !== 'string') return b64; const s = atob(b64), n = s.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i); return u; }

class Stage {
  constructor(canvas, opt = {}) {
    this.cv = canvas; canvas.stage = this; this.opt = opt; this.clips = new Map(); this.drips = []; this.splashes = []; this.blots = []; this.motion = 'lively'; this.draws = 0; this.origin = 0; this.shown = null; this.life = new Life({ seed: opt.seed, habits: opt.habits ?? G.CompanionHabits ?? {}, clip: (n, w) => this.clip(n, w), meta: (n, w) => this.assets[w]?.clips[n], bad: (n, w) => this.broken(n, w) }); this.t0 = this.tick(); this.dead = false; this.epoch = 0;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('companions: 需要 WebGL2'); if (typeof VideoDecoder === 'undefined') throw new Error('companions: 需要 WebCodecs');
    this.setup(); this.mq = G.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener() {} };
    this.wake = () => { this.last = 0; this.kick(); }; this.soon = () => { this.due = 0; this.kick(); }; this.mq.addEventListener('change', this.wake); document.addEventListener('visibilitychange', this.wake);
    this.lost = e => { e.preventDefault(); this.gone = true; }; this.back = () => { this.gone = false; this.clips.clear(); this.setup(); this.wake(); };
    if (G.IntersectionObserver && !this.opt.always) { this.io = new IntersectionObserver(e => { this.off = !e[e.length - 1].isIntersecting; if (!this.off) this.wake(); }); this.io.observe(canvas); }
    if (G.ResizeObserver) { this.ro = new ResizeObserver(this.wake); this.ro.observe(canvas); }
    canvas.addEventListener('webglcontextlost', this.lost); canvas.addEventListener('webglcontextrestored', this.back);
  }
  setup() {
    const gl = this.gl, mk = (f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
      gl.bindAttribLocation(p, 0, 'q'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    this.mk = mk; this.lit = mk(LIT); this.ink = mk(INK); this.fx = new Map(); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /* 每只现在的样子，给外面看的：x、to 换成从画布左边算起。要改就改 life.pets，那里的数和 update 给的一个算法 */
  get pets() { const from = this.origin; return new Map([...this.life.pets].map(([id, p]) => [id, Object.create(p, { x: { value: p.x - from, enumerable: true }, to: { value: p.to == null ? p.to : p.to - from, enumerable: true } })])); }
  /* 状态表：{ skin, theme, light:{from}, scale, motion, bays, roam, list:[{ id, state, x, y, kind, self }] }
     kind 不写就是这套皮肤原来那只，'claude' 在启明里画小螃蟹；self 是正在看的这个对话：做完不走，回到待机
     bays 是能走动的几段水面 [[左, 右], …]，给了就自己到处走（活泼档、素材到齐才走），x 只当刚来时的位置；不给就待在 x。roam: false 是先别走，已经走到哪还在哪
     origin 是画布左边在哪，不给就是 0。bays、x、notch、ground 都和它一个算法，用不随画布挪的坐标：画布铺宽、收窄，谁都不用跟着换算
     land 是窗口摆成什么样，一个字就行：和上次一样，说明只是 bays 宽了窄了，谁都不挪地方；不一样或者不给，就当窗口变了，重新排开
     可选：ground (x) => y 每一处脚下多高；look 0–3 指定长相，scale 单独放大，here 不播冒头直接在场，frame [动作, 第几帧] 定格 */
  update(s) {
    const old = this.skin, L = this.life; Object.assign(this, { skin: s.skin || this.skin || 'qiming', theme: s.theme || this.theme || 'dark', from: s.light && s.light.from != null ? s.light.from : this.from ?? 1, tone: s.tone || null, scale: s.scale || this.scale || 1, motion: s.motion || this.motion, ground: s.ground || null }); const was = this.origin; this.origin = s.origin || 0;
    if (old && old !== this.skin) { this.life.pets.clear(); this.drop(() => true); }
    L.ground = this.ground; L.sun = this.from < 0 ? -1 : 1; L.motion = this.still ? 'still' : this.motion; const kept = s.land != null && s.land === L.land, moved = L.shore(s.bays || null, s.roam ?? Boolean(s.bays), s.notch || null, s.land ?? null);
    const now = this.now(), seen = new Set(), list = (s.list || []).slice(0, this.opt.max || 4);
    for (const id of L.left.keys()) if (!list.some(it => it.id === id && it.state === L.left.get(id))) L.left.delete(id);
    // 换了正在看的对话，自己那只还是同一个样子：不退场再进场，换个编号接着过日子。它代表“正在看的这个”，一直都在
    const me = list.find(it => it.self), mine = me && [...this.life.pets.values()].find(p => p.self && !p.gone), twin = me && this.life.pets.get(me.id);
    if (mine && mine.id !== me.id && mine.S === this.spec(me) && !(twin && twin.S === mine.S)) {
      if (twin) { this.life.pets.delete(me.id); Object.assign(twin, { id: me.id + ' 退场', want: 'leave', gone: true, pin: null }); this.life.pets.set(twin.id, twin); L.hurry(twin, now); }
      this.life.pets.delete(mine.id); mine.id = me.id; this.life.pets.set(me.id, mine);
    }
    for (let it of list) { seen.add(it.id); let p = this.life.pets.get(it.id), fresh = false; const sp = this.spec(it); let after = null;
      if (p && p.S !== sp) {            // 同一个编号换了样子（用户换了正在看的对话）：原来那只先演完离开，新的那只再冒头
        this.life.pets.delete(it.id); if (this.still || p.node === 'off') it = { here: true, ...it }; else { after = p.id = it.id + ' 退场'; p.want = 'leave'; p.gone = true; p.pin = null; this.life.pets.set(after, p); L.hurry(p, now); } p = null; }
      if (!p) { if (it.state === 'leave' || L.left.has(it.id)) continue; const used = new Set([...this.life.pets.values()].filter(q => q.S.who === sp.who).map(q => q.look)); let look = it.look ?? 0; if (it.look == null) while (used.has(look) && look < 3) look++; p = L.add(it, sp, look, now, after); fresh = true; }
      p.gone = false; p.self = !!it.self; p.stay = it.self ?? !!this.opt.stay; p.k = it.scale || 1; p.px = sp.px * this.scale * p.k; p.pin = it.frame || null; if (p.home && (fresh || p.at0 !== it.x && !(kept && L.free(p)))) L.settle(p, it.x); p.at0 = it.x; p.y = this.ground ? this.ground(p.x) : it.y; if (fresh && L.flips(p, { m: {} })) p.dir = L.sun; if (p.want !== it.state) { p.want = it.state; p.since = now; p.partied = false; L.hurry(p, now); } }
    if (moved && L.bays) L.spread(new Map(list.map(it => [it.id, it.x])));
    for (const p of this.life.pets.values()) if (!seen.has(p.id) && p.want !== 'leave') { p.want = p.want === 'done' && !p.partied ? 'done' : 'leave'; p.gone = true; L.hurry(p, now); }
    if (this.origin !== was && this.shown && !this.gone && !this.dead && this.shown.every(v => !v.c || this.clips.get(v.c.key) === v.c)) this.paint(this.shown, this.at);      // 画布挪了：手上这张当场照新的地方再画一遍，不等下一拍，不然会闪一下
    this.due = 0; this.kick(); return this;      // 没有变化就不会重画
  }
  /* 换好皮肤以后才送到的段落：{ clips } 并进 who 那一份 */
  add(who, data) { const A = this.assets[who]; if (A) { Object.assign(A.clips, data.clips); this.soon(); } }
  /* 鼠标在画布上的哪；离开了给 null。靠近的那只会停下来 */
  point(x, y) { if (this.life.point(x === null ? null : { x: x + this.origin, y })) this.soon(); }
  /* 每只现在在哪，和 update 给的 x 一个算法 */
  where(id) { const p = this.life.pets.get(id); return p ? { x: p.x, y: p.y, lift: p.lift || 0 } : null; }
  /* 外面有别的画面也在动时，给 opt.time 和 opt.wake，就和它们踩同一套拍子：time() 是现在这一拍的时刻，wake(最早什么时候, 每秒几拍) 约下一张，管不了就返回 false */
  tick() { return this.opt.time ? this.opt.time() : performance.now(); }
  now() { return (this.clock ? this.clock() : this.tick() - this.t0) / 1000; }
  get still() { return this.motion === 'still' || this.mq.matches; }
  get assets() { const A = this.opt.assets || G.COMPANION_ASSETS || {}; for (const k of Object.keys(A)) if (k.endsWith('.more') && A[k.slice(0, -5)]) { Object.assign(A[k.slice(0, -5)].clips, A[k].clips); delete A[k]; } return A; }
  /* 这一只用谁的样子：没带那份素材就退回这套皮肤原来那只 */
  spec(it) { const S = SKINS[this.skin], k = it.kind && it.self !== false && S.kinds && S.kinds[it.kind]; return k && this.assets[k.who] ? k : S; }
  broken(name, who) { const A = this.assets[who], c = this.clips.get(who + '/' + name); return !A || !A.clips[name] || !!(c && c.bad); }
  /* 取一段动作；没解码过就开始解码，解好了再叫醒画面 */
  clip(name, who = SKINS[this.skin].who) {
    const A = this.assets[who]; if (!A || !A.clips[name]) return null; const key = who + '/' + name; let c = this.clips.get(key);
    if (c) { c.used = this.now(); return c.ready ? c : null; }
    const m = A.clips[name]; c = { key, m, name, bytes: 6 * m.w * m.h * m.sizes.length, ppu: A.ppu, ch: A.chroma || 1, ready: false, used: this.now() }; this.clips.set(key, c); this.decode(c).catch(e => { c.bad = true; (this.opt.onerror || console.error)(e); }); return null;
  }
  async decode(c) {
    const gl = this.gl, m = c.m, W = 2 * m.w, H = 2 * m.h, n = m.sizes.length, tex = gl.createTexture(), buf = bytes(m.data), got = []; let err = null, i = 0;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R8, W, 3 * m.h, n); for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl['TEXTURE_' + k], gl[v]);
    const dec = new VideoDecoder({ output: f => { const at = i++; got.push((async () => { const out = new Uint8Array(W * 3 * m.h);
        const raw = new Uint8Array(f.allocationSize()), L = await f.copyTo(raw), nv = f.format === 'NV12', row = (pl, y, n, to) => { const s = L[pl].offset + y * L[pl].stride; out.set(raw.subarray(s, s + n), to); };
        for (let y = 0; y < H; y++) row(0, y, W, y * W);
        for (let y = 0; y < m.h; y++) { const to = (H + y) * W; if (!nv) { row(1, y, m.w, to); row(2, y, m.w, to + m.w); } else for (let x = 0, q = L[1].offset + y * L[1].stride; x < m.w; x++) { out[to + x] = raw[q + 2 * x]; out[to + m.w + x] = raw[q + 2 * x + 1]; } }
        f.close(); if (this.dead || this.gone || this.clips.get(c.key) !== c) return; gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, at, W, 3 * m.h, 1, gl.RED, gl.UNSIGNED_BYTE, out); })()); }, error: e => { err = e; } });
    dec.configure({ codec: m.codec || 'vp09.00.31.08', codedWidth: W, codedHeight: H, hardwareAcceleration: 'prefer-software' }); let at = 0;
    for (let k = 0; k < n; k++) { dec.decode(new EncodedVideoChunk({ type: k ? 'delta' : 'key', timestamp: k * 1e5, data: buf.subarray(at, at + m.sizes[k]) })); at += m.sizes[k]; if (k % 8 === 7) await nap(0); }
    await dec.flush(); await Promise.all(got); dec.close(); if (err) throw err; if (this.dead || this.clips.get(c.key) !== c) { gl.deleteTexture(tex); return; } c.tex = tex; c.ready = true; this.wake();
  }
  get ready() { const c = [...this.clips.values()]; return c.length > 0 && c.every(c => c.ready || c.bad); }
  drop(f) { for (const [k, c] of this.clips) if (f(c)) { if (c.tex) this.gl.deleteTexture(c.tex); this.clips.delete(k); } }
  kick() { if (this.timer || this.dead || this.opt.wake?.(0, 24)) return; this.timer = requestAnimationFrame(() => { this.timer = 0; this.frame(); }); }
  later(at, fps, ms) { if (at < Infinity && !this.opt.wake?.(this.t0 + at * 1000, fps)) this.nap = setTimeout(() => this.kick(), ms); }
  /* 没人看着：钟也停住，等 update 或 wake 再接着演 */
  hold() { this.off = true; this.paused ??= performance.now(); }
  frame() {
    clearTimeout(this.nap); if (this.dead) return;
    if (this.gone || this.off || document.hidden || !this.skin) { this.paused ??= performance.now(); return; }      // 没人看着：钟也停住，回来接着演
    if (this.paused != null) { this.t0 += performance.now() - this.paused; this.paused = null; }
    const now = this.now(), vs = [], L = this.life; if (this.last && now < this.due - .001) { this.later(this.due, 24, Math.max(2, (this.due - now) * 1000 - 1)); return; }   // 还没到下一拍，别抢画
    let next = Infinity, fast = false, quick = false, slow = true; L.motion = this.still ? 'still' : this.motion;
    for (const p of [...this.life.pets.values()]) { if (this.ground) p.y = this.ground(p.x); const v = L.step(p, now); if (!v) continue; vs.push(...v.shows); next = Math.min(next, v.next, v.fast ? now + 1 / (this.opt.wake ? 24 : 20) : Infinity); fast ||= Boolean(v.fast); quick ||= Boolean(v.quick); slow &&= Boolean(v.slow); }
    L.pace.tick(now, fast ? 1 : quick ? .35 : 0);
    if (vs.some(v => v.p.lift)) vs.sort((a, b) => (a.p.lift || 0) - (b.p.lift || 0));      // 在天上的画在前面
    const wet = !this.still && vs.some(v => !v.p.pin && (SKINS[this.skin].ground === 'water' || v.p.lamp > 0)); if (wet) next = Math.min(next, now + 1 / (slow ? 10 : 12));       // 水面和灯火一直轻轻动着，每秒 12 次封顶；大家都只在喘气时 10 次
    if (this.blots.length && !this.still) next = Math.min(next, now + 1 / 12);
    if (this.splashes.length && !this.still) { quick = true; next = Math.min(next, now + 1 / 15); }
    // 挪地方时每秒 20 次封顶，原地转身、冒头 15 次，停着 12 次。踩拍子时：在挪地方、演快动作，一拍一张；别的都落在两拍一格的那一套上，和海面、尺上的光同一帧，不单独多要一帧
    const slowly = this.opt.wake && !fast && !quick;
    if (next < Infinity && !this.still) next = slowly ? Math.max(wet ? 0 : next, now + 1 / 24) : !this.opt.wake ? Math.max(next, now + 1 / (fast ? 21 : quick ? 15.5 : 12.5)) : next;
    this.shown = vs; this.at = now; const sig = (this.opt.dpr || G.devicePixelRatio) + '@' + this.origin + this.skin + this.theme + this.from + this.scale + JSON.stringify(this.tone) + this.cv.clientWidth + 'x' + this.cv.clientHeight + vs.map(v => [v.p.id, v.c?.key, v.f, v.x.toFixed(2), v.y, v.dir, v.a, v.p.look, v.p.k]).join() + (wet ? now.toFixed(3) : '');
    if (sig !== this.sig || !this.last) { this.sig = sig; this.last = 1; this.paint(vs, now); }
    if (this.opt.onplace) { const at = [...this.life.pets.values()].map(p => p.id + '@' + Math.round(p.x) + '^' + Math.round(p.lift || 0)).join(); if (at !== this.placed) { this.placed = at; this.opt.onplace(); } }
    if (now - (this.swept || 0) > 4) { this.swept = now; this.tidy(now); }
    this.due = next; this.later(next, slowly ? 12 : 24, Math.max(4, (next - now) * 1000 - 6));
  }
  /* 解好的帧占显存。久不用的放掉；加起来太多时，从最久没用的放起 */
  tidy(now) { this.drop(c => now - c.used > 45); let all = 0; const held = [...this.clips.values()].sort((a, b) => b.used - a.used); for (const c of held) { all += c.bytes; if (all > 200e6 && now - c.used > 5 && c.name !== 'wait') this.drop(x => x === c); } }
  paint(vs, now) {
    const gl = this.gl, cv = this.cv, dpr = this.opt.dpr || G.devicePixelRatio || 1, cw = cv.clientWidth || cv.width, ch = cv.clientHeight || cv.height, W = Math.round(cw * dpr), H = Math.round(ch * dpr); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    this.draws++; gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); const S = SKINS[this.skin]; for (const k of KINDS[S.ground]) if (!this.fx.has(k)) this.fx.set(k, this.mk(FX.replace('KIND', k))); const tm = this.still ? 3.2 : now, th = Object.assign({}, S[this.theme], this.tone || {}), view = [cw, ch, this.origin], sun = this.from < 0 ? -1 : 1, kd = Math.min(1, Math.abs(this.from) * .6 + .4);
    const use = g => { gl.useProgram(g.p); gl.uniform3fv(g.u.uView, view); return g.u; };
    const fx = (k, cx, cy, rx, ry, col, a = [0, 0, 0, 0], sd = 0, top, tilt = 0) => { const u = use(this.fx.get(k)); gl.uniform3f(u.uTilt, cx, cy, tilt); gl.uniform4f(u.uRect, cx - rx, top != null ? top : cy - ry, 2 * rx, top != null ? ry : 2 * ry); gl.uniform4fv(u.uCol, col); gl.uniform1f(u.uTm, tm + sd % 13); gl.uniform1f(u.uSd, sd % 97); gl.uniform4fv(u.uA, a); gl.uniform2f(u.uPx, 2 * rx * dpr, 2 * ry * dpr); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    // 洇开的墨垫在最底下：一落脚就铺得比脚宽，头两格最浓，两边各溅一两点，再慢慢散
    for (const v of vs) { const p = v.p; if (p.splat) { this.blots.push({ x: v.x, y: v.y, z: p.splat, px: p.px, t: now, sd: p.sd + this.draws % 40, tilt: v.tilt || 0 }); p.splat = 0; } }
    this.blots = this.blots.filter(d => now - d.t < .95 && now >= d.t); for (const d of this.blots) { const q = (now - d.t) / .95, C = th.drop, z = d.z * d.px; fx(4, d.x, d.y, (.80 + .42 * Math.sqrt(q)) * z, (.13 + .12 * Math.sqrt(q)) * z, [C[0], C[1], C[2], th.haloA ? .66 : .56], [(q < .16 ? 1.5 : 1.25) * (1 - q) ** 1.4, 0, 0, 0], d.sd, undefined, d.tilt);
      if (q < .34) for (const [s, a, r] of [[-1, .9, .040], [1, .7, .050], [-1, .5, .028]]) { const k = q / .34, R = r * d.px * (1.25 - k) * Math.min(1.3, .5 + d.z * .7); fx(8, d.x + s * (.62 + a * k) * z, d.y - (.9 * a * k * (1 - k) + .04) * z, R, R * 1.5, [C[0], C[1], C[2], C[3] * (1 - k * .5)], [0, 0, 0, 0], d.sd + r * 99); } }
    for (const v of vs) { const { p, c, f } = v, S = p.S, y0 = v.y + (S.ground === 'water' && !v.under && !p.pin && !this.still && !(c && c.m.air && c.m.air[f]) ? p.px * .045 * Math.sin(now * 1.55 + p.sd % 17) : 0);      // 水面有浪，人和木头跟着轻轻起伏
     
      if (v.drop) { this.drip(fx, th, v, p.px, p.sd); continue; }
      if (v.under) { const q = p.px, L = th.line; fx(11, v.x, y0 + .10 * q, 1.9 * q, .42 * q, [L[0], L[1], L[2], Math.min(1, L[3] * 1.7)], [1, Math.sign(v.under) || 1, 0, 0], p.sd); if (p.wave) { this.drips.push({ ...p.wave, t: now }); p.wave = null; } continue; }      // 水下过去：水面隆起一道、冒一串泡，跟着走
      const flip = v.dir || sun, m = c.m, px = S.px * this.scale * p.k, k = px / c.ppu, va = S.vary[p.look % 4] || {}, beat = p.lamp ? p.lamp * (this.still ? 1 : .93 + .07 * Math.sin(tm * 2.1 + p.sd % 7) + .025 * Math.sin(tm * 11.3 + p.sd % 5)) : 0;
      const ox = flip < 0 ? m.w - m.ox : m.ox, X = v.x - ox * k, Y = y0 - m.oy * k - (v.up || 0), lp = m.lamp && m.lamp[f], tl = v.tilt || 0, off = (x, y) => [v.x + x * Math.cos(tl) - y * Math.sin(tl), y0 + x * Math.sin(tl) + y * Math.cos(tl)], [lx, ly] = lp ? off(flip * lp[0] * px, -lp[1] * px) : [0, 0], at = (n, d) => m[n] ? m[n][f] : d, g = [at('gx', 0), at('sw', 1), at('sh', 1)], ring = at('ring', 1), wake = at('wake', 0), beam = at('beam', 0), cut = at('cut', 0), bloom = at('bloom', 1);
      const sprite = (prog, mir) => { const u = use(prog); gl.uniform3f(u.uTilt, v.x, y0, tl); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, c.tex); gl.uniform1i(u.uT, 0); gl.uniform1f(u.uF, f); gl.uniform2f(u.uC, m.w, m.h); gl.uniform2f(u.uO, m.ox, m.oy); gl.uniform1f(u.uFlip, flip); const st = c.ppu / (px * dpr); gl.uniform1f(u.uVis, v.a); gl.uniform2f(u.uStep, st, st); gl.uniform1f(u.uTap, mir ? 1 : Math.max(1, Math.min(4, Math.round(st)))); if (mir) { const R = m.oy * k * .95; gl.uniform4f(u.uRect, X, y0, m.w * k, R); gl.uniform4f(u.uB, 0, m.oy, m.w, R / k); } else { gl.uniform4f(u.uRect, X, Y, m.w * k, m.h * k); gl.uniform4f(u.uB, 0, 0, m.w, m.h); } return u; };
      if (beat > 0 && lp && !v.ghost) fx(1, lx, ly, px * 2.5, px * 2.5, [th.halo[0], th.halo[1], th.halo[2], th.halo[3] * beat], [th.haloA || 0, ...th.back]);
      if (S.ground === 'ledge') { const s = th.shadow, w = g[1]; fx(2, v.x + flip * (g[0] - .22) * px, y0 + .03 * px, 1.35 * px * w, .30 * px, [s[0], s[1], s[2], s[3] * .55 * g[2]]); for (const q of [-.30, .30]) fx(2, v.x + flip * (g[0] + q) * px, y0 + .02 * px, .42 * px, .105 * px, [s[0], s[1], s[2], s[3] * g[2]]); if (beam > 0) { const gx = v.x + flip * at('at', 0) * px * 1.25, B = th.beam; fx(1, gx, y0 + .10 * px, .62 * px, .26 * px, [B[0], B[1], B[2], B[3] * beam], [th.haloA ? 1 : 0, ...th.back]); fx(5, gx, 0, .42 * px, .55 * px, [B[0], B[1], B[2], B[3] * .8 * beam], [0, ...th.back], p.sd, y0 + 1); } if (beat > 0) fx(5, v.x, 0, 1.5 * px, .9 * px, [1, .62, .26, .26 * beat * (th.spill || 1)], [0, ...th.back], p.sd, y0 + 1); }
      if (S.ground === 'ink') { const s = th.blot, d = th.drop, [gx, gy] = off(flip * (g[0] + .02) * px, 0); if (g[2] > 0) fx(4, gx, gy - .01 * px, 1.30 * px * g[1], .27 * px, s, [g[2], 0, 0, 0], p.sd, undefined, tl); const sk = at('sk', 0); if (sk > 0 && sk < 1) fx(4, gx, gy - .01 * px, (.42 + .95 * sk) * px, (.10 + .17 * sk) * px, [d[0], d[1], d[2], .62], [1.1 * (1 - sk), 0, 0, 0], p.sd + 5, undefined, tl);
        const pt = at('pt', 0), key = pt > 0 ? c.key + f + '@' + Math.round(v.x) : ''; if (pt > 0 && key !== p.printed && !p.pin && !this.still && !v.ghost) this.blots.push({ x: gx - flip * (at('up', 0) > 0 ? 0 : .30) * px, y: gy, z: pt, px, t: now, sd: p.sd + this.draws % 40, tilt: tl }); p.printed = key || p.printed; }      // 脚一落地，墨在那儿洇开，留在原地自己散
      if (S.ground === 'ink' && at('dr', 0) > 0) { const r = at('dr', 0) * px, d = th.drop, [x, y] = off(flip * at('dx', 0) * px, -at('dy', 0) * px); fx(8, x, y - r * .7, r, r * 1.7, d, [0, 0, 0, 0], p.sd); }
      if (S.ground === 'water') { if (beat > 0 && lp) fx(5, lx, 0, 1.25 * px, 2.6 * px, [1, .56, .20, .55 * beat * (th.spill || 1)], [1, ...th.back], p.sd, y0 + 1); }
      if (S.ground === 'ink') { const u = sprite(this.ink); gl.uniform3fv(u.uPaper, th.paper); gl.uniform3fv(u.uInk, th.ink); gl.uniform3fv(u.uRed, th.red); gl.uniform3f(u.uLampC, 1, .80, .44); gl.uniform1f(u.uLamp, (p.pin || p.lamp ? beat : 0) * th.lamp); gl.uniform1f(u.uCap, th.cap); gl.uniform1f(u.uM1k, va.m1 || 0); gl.uniform2f(u.uLp, lp ? m.ox + lp[0] * c.ppu : -999, lp ? m.oy - lp[1] * c.ppu : 0); gl.uniform1f(u.uAmp, c.ppu * .95); gl.uniform1f(u.uBloom, bloom); gl.uniform1f(u.uGl, th.glint || 0); gl.uniform3f(u.uBd, m.ox + at('dx', 0) * c.ppu, m.oy - at('dy', 0) * c.ppu, at('bd', 0)); gl.uniform4f(u.uMir, 0, 0, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); continue; }
      const lit = (mir) => { const u = sprite(this.lit, mir), t = va.tint || [1, 1, 1]; gl.uniform3fv(u.uAmb, th.amb); gl.uniform3f(u.uKey, th.key[0] * kd, th.key[1] * kd, th.key[2] * kd); gl.uniform3fv(u.uLampC, WAITLAMP); gl.uniform1f(u.uLamp, beat * th.lamp); gl.uniform1f(u.uCh, c.ch); gl.uniform1f(u.uWire, S.wire || 0); gl.uniform1f(u.uWet, S.wet || 0); gl.uniform1f(u.uSide, m.alt ? (flip * sun < 0 ? -1 : 1) : 0); gl.uniform2fv(u.uSq, m.sq || [1, 1]);   // 透明度、主光存的时候压低了对比，这里还原
        gl.uniform3fv(u.uTint, t); gl.uniform3fv(u.uM1, va.m1col || S.m1col); gl.uniform1f(u.uM1k, va.m1 ?? S.m1 ?? 0); gl.uniform1f(u.uClip, mir || cut ? 1 : 0); gl.uniform4f(u.uMir, mir ? 1 : 0, tm + p.sd % 11, mir ? th.refl : 0, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      lit(false); if (v.ghost) continue;      // 正要换掉的那张只留身子，水花、水纹都算新的那张的
      if (S.ground === 'water') { lit(true); const L = th.line, to = wake < 0 ? -flip : flip; if (wake) fx(6, v.x + (flip * g[0] - to) * px, y0 + .14 * px, 1.9 * px * to, .34 * px, L, [Math.abs(wake), 0, 0, 0], p.sd); const key = v.log ? 'logWave' : 'wave', w = p[key] ??= { v: 0, g: 0, at: now }, dt = Math.min(.2, now - w.at), aim = m.ring ? ring || .35 : 1, R = m.rr || S.ring || [2.35, .46, .46];
        // 水圈自己慢慢涨、慢慢淡，不跟着段落一帧有一帧没。人在半空时水圈留在出水的地方，自己散
        if (at('air', 0) && !p.pin && !this.still) { if (w.v > .05 && w.R) this.drips.push({ ...w, t: now }); Object.assign(w, { v: 0, at: now, g: flip * g[0] }); continue; }
        w.v = this.still ? aim : w.v + (aim - w.v) * (1 - Math.exp(-dt / (aim > w.v ? .13 : .42))); w.g = this.still ? flip * g[0] : w.g + (flip * g[0] - w.g) * (1 - Math.exp(-dt / .22)); Object.assign(w, { at: now, x: v.x + w.g * px, y: y0 + .10 * px, R, px, sd: p.sd }); this.ripple(fx, L, w, w.v, 1); }
      const gl_ = at('gl', 0); if (gl_ > 0) fx(1, v.x + flip * m.glx[f] * px, y0 - m.gly[f] * px, .62 * px * gl_, .62 * px * gl_, [1, .96, .86, .85 * gl_], [0, ...th.back]);      // 镜片擦亮了，闪一下
      const sp = at('spl', 0), up = sp > 0 && (!(p.spl > 0) || sp < p.spl); p.spl = sp;      // 水花落在哪就在哪，自己演完，不跟着人走，也不因为换了一段就断掉
      if (sp > 0) { const z = at('sps', 1), one = { x: v.x + flip * at('spx', 0) * px, y: y0, z, px, w: at('spw', .5), crown: at('crown', 0), sd: p.sd + this.draws % 50, t: now, last: .42 + .16 * z }; if (p.pin || this.still) this.splash(fx, th, one, sp); else if (up) this.splashes.push(one); }
      const br = at('br', 0); if (br > 0) { const L = th.line, q = br * px / .86 * (at('bp', 0) > 0 ? 1.7 : 1); fx(7, v.x + flip * at('bx', 0) * px, y0 - at('by', 0) * px, q, q, [L[0], L[1], L[2], 1], [1, at('bp', 0), 0, 0], p.sd); }   // 吐的泡
    }
    this.splashes = this.splashes.filter(d => now - d.t < d.last && now >= d.t); for (const d of this.splashes) this.splash(fx, th, d, Math.max(.02, (now - d.t) / d.last));
    this.drips = this.drips.filter(d => now - d.t < .8 && now >= d.t); for (const d of this.drips) { const q = (now - d.t) / .8; this.ripple(fx, th.line, d, d.v * (1 - q) * (1 - q), 1 + .45 * q); }      // 人下去了，那一圈水纹还在，散开了才没
    const E = this.opt.edge; if (E) { gl.blendFunc(gl.ZERO, gl.SRC_ALPHA); fx(10, this.origin + cw / 2, E[0] / 2, cw / 2, E[0] / 2, [0, 0, 0, 0], [1, 0, 0, 0]); fx(10, this.origin + cw / 2, ch - E[1] / 2, cw / 2, E[1] / 2, [0, 0, 0, 0]); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  }
  /* 一滴飞着的墨：圆头朝前，尾巴拖成一线，后面跟着几点碎墨 */
  drip(fx, th, v, px, sd) { const C = th.drop, { vx, vy, tail, flat } = v.drop; if (flat !== undefined) { fx(8, v.x, v.y - .10 * px, (.22 + .34 * flat) * px, (.13 - .07 * flat) * px, C, [0, 0, 0, 0], sd); return; } const a = Math.atan2(-vx, vy), n = Math.hypot(vx, vy); for (const [k, r] of [[.30, .045], [.19, .065], [.09, .09]]) if (tail[k] !== undefined) fx(8, tail[k][0], tail[k][1], r * px, r * 1.7 * px, [C[0], C[1], C[2], C[3] * .8], [0, 0, 0, 0], sd + r * 99, undefined, a); const r = .145 * px, long = 1.7 + Math.min(1.1, n / 320); fx(8, v.x, v.y - r * .8, r, r * long, C, [0, 0, 0, 0], sd, undefined, a); }
  /* 一朵水花，演到 q（0 到 1） */
  splash(fx, th, d, q) { const L = th.haloA ? [.50, .74, .84, .7] : th.line, r = 1.9 * d.px * d.z, h = 1.55 * d.px * d.z; fx(9, d.x, 0, r, h, [L[0], L[1], L[2], Math.min(1, L[3] * 1.5)], [q, d.w / d.z, d.crown, 0], d.sd, d.y - h); }
  /* 一圈水纹。grow 是散开了多大 */
  ripple(fx, L, w, v, grow) { const rs = (1 + .28 * Math.max(0, v - 1)) * grow; fx(3, w.x, w.y, w.R[0] * w.px * rs, w.R[1] * w.px * rs, [L[0], L[1], L[2], L[3] * Math.min(1.25, v)], [w.R[2], .22 + .25 * Math.max(0, v - 1), Math.min(1, v), 0], w.sd); }
  destroy() { this.dead = true; if (this.io) this.io.disconnect(); if (this.ro) this.ro.disconnect(); clearTimeout(this.nap); cancelAnimationFrame(this.timer); this.drop(() => true); document.removeEventListener('visibilitychange', this.wake); this.mq.removeEventListener('change', this.wake); this.cv.removeEventListener('webglcontextlost', this.lost); this.cv.removeEventListener('webglcontextrestored', this.back); this.life.pets.clear(); }
}
return { mount: (canvas, opt) => new Stage(canvas, opt), skins: SKINS };
})(globalThis);
