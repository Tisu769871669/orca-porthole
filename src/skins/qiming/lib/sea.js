// 海：海平线在哪、上下文每涨 1% 抬多少、整片海怎么画。主画面、选模型、日出、设置里的小样用的是同一片海。
// 海平线 = 能不能发；水位 = 上下文；光在水里怎么走 = 它在干嘛。
import { alpha, blend, clamp, mix, rgb } from '../../_kit/math.js';
import { stayed } from '../../_kit/orca.js';

export const RISE = 52;   // 从空到满，海面抬这么高：看得出高低，发送键又不乱跑
const CALM = 22;          // 空的时候，海平线在输入框上沿往上多少
const STAR = 52;          // 星离输入框右边多远

/** 从输入框的位置算出海面上每样东西在哪，坐标从对话区左上角算起。use 是 0–1。 */
export function seaPlace(place, use) {
  const { frame, pane } = place;
  const calm = frame.top - CALM;
  const inn = stayed(place); // 星留在工具栏里时，海平线上的光还是从它头顶那边来
  return { left: frame.left + 15, right: frame.left + frame.width - 7, aim: frame.left + frame.width - STAR, star: inn?.x ?? frame.left + frame.width - STAR, calm, line: calm - use * RISE, text: [frame.top + 4, frame.top + frame.height + 2], width: pane.width, height: pane.height };
}

export const SEA = `
uniform vec4 H;   // 海平线 y，星 x，星亮度，出错
uniform vec4 M;   // 思考 出字 等你 做完
uniform vec4 A;   // 思考的光 x，浪头 x，线左端，线右端
uniform vec4 QZ;  // 文字占着的一块水面 x0 x1 y0 y1：那里要静
uniform vec4 base; // 底色，和要不要垫上它：垫了整块就不透明
uniform vec3 top,hor,glow,far,near,deep,lit,under,rim,warn,fail;
vec3 sky(vec2 q){
  float h=max(q.y,0.),d=q.x-H.y;
  vec3 c=mix(top,mix(hor,top,.35),exp(-h/70.));
  c=mix(c,far,exp(-h/30.)*.34*smoothstep(60.,620.,abs(d))*mix(1.75,1.,DK));
  vec3 gl=mix(mix(glow,warn,M.z*.6),fail,H.w*mix(.55*exp(-d*d/(2.*120.*120.)),.82,DK));   // 白天的红收在星旁边，别把整片海染了
  float g=exp(-h/52.)*gs(d,250.)*mix(.62,.42,DK)+exp(-length(vec2(d*.62,h*1.25))/42.)*.5;
  return mix(c,gl,clamp(g*(.42+.58*H.z)*(1.-.45*M.z),0.,1.));
}
void main(){
  vec2 p=uv();float y=p.y-H.x;vec3 c;
  float d=p.x-H.y,Tm=T*mix(.62,1.,DK);          // 白天的海走得慢一点
  if(y<0.){c=sky(vec2(p.x,-y));}
  else{
    float L=log(y+13.),sx=1./(9.+y*.95);
    float qz=smoothstep(QZ.x-70.,QZ.x+10.,p.x)*(1.-smoothstep(QZ.y-30.,QZ.y+50.,p.x))*smoothstep(QZ.z-16.,QZ.z+6.,p.y)*(1.-smoothstep(QZ.w,QZ.w+40.,p.y)),cz=1.-qz*mix(.94,.62,DK);
    // 浪头推到哪：身后拖着一道波光，前面很快就没了
    float fx=p.x-A.y,tail=(fx<0.?exp(fx/mix(210.,170.,DK)):exp(-fx/16.))*M.y;
    cz*=mix(.60+.75*tail,1.,DK);                // 白天细节最多，浪压低四成；浪头推过去的那一段不压
    vec2 w=vec2((p.x-R.x*.5)*sx,L*7.5);
    float a=n2(w*vec2(1.,1.)+vec2(Tm*.22,-Tm*.55)),b=n2(w*vec2(2.3,2.1)+vec2(-Tm*.35,-Tm*.9)+9.),e=n2(w*vec2(5.1,3.4)+vec2(Tm*.5,-Tm*1.3)+31.);
    float far_=mix(1.,smoothstep(2.,26.,y),1.-DK*.7);b=mix(.5,b,mix(1.,smoothstep(0.,9.,y),1.-DK*.7));e=mix(.5,e,far_*mix(.6,1.,DK));   // 远处的细浪比一个像素还小，压平，免得成锯齿
    float s1=((a-.5)*1.3+(b-.5)*.9+(e-.5)*.55)*cz,s2=((b-.5)*1.2+(a-.5)*.7)*cz;
    vec2 q=vec2(p.x+s1*(5.+y*.55),y*(.75+.9*abs(s2))+abs(s2)*9.);
    vec3 r=sky(q);
    float fr=exp(-y/74.);
    c=mix(mix(near,deep,smoothstep(mix(4.,20.,DK),mix(64.,150.,DK),y)),r,.16+mix(.52,.74,DK)*fr);
    float facet=smoothstep(.12,.62,s1*s1*1.6+max(0.,s2)*.9);
    c=mix(c,vec3(1.),(1.-DK)*.30*smoothstep(.50,1.20,facet+(e-.5)*.5)*exp(-y/40.)*cz*mix(.4,1.,smoothstep(5.,17.,y)));
    // 星在水里的倒影：能发送时才有。出错时碎成一截一截
    float wd=2.6+y*.2;float sw=((a-.5)*1.3+(b-.5)*.9+(e-.5)*.55);float path=exp(-pow(abs(d+sw*(3.+y*.32))/wd,1.6))*exp(-y/64.);
    vec3 sl=mix(mix(lit,warn,(1.-DK)*.42),warn,M.z*.75);
    c=mix(c,sl,clamp(path*(.35+.95*smoothstep(.12,.62,sw*sw*1.6+.12))*H.z*(1.-.62*qz),0.,1.)*mix(.9,.95,DK));
    float wf=5.+y*.42,brk=smoothstep(.10,.62,sin(L*15.+a*2.2)*.5+.5);
    c=mix(c,fail,clamp(exp(-pow(abs(d+s1*(4.+y*.4))/wf,2.))*exp(-y/70.)*(.18+.9*brk)*H.w*mix(.50,.72,DK)*(1.-.6*qz),0.,.9));
    // 等你批准：一整道琥珀色铺到眼前
    float wide=exp(-pow(abs(d+s1*(8.+y*.6))/(9.+y*.62),2.))*exp(-y/100.);
    c=mix(c,warn,clamp(wide*(.2+.9*facet)*M.z*.50*(1.-.5*qz),0.,.9));
    // 思考：水下有一团光慢慢游
    float ux=p.x+s1*26.-A.x,uy=y-23.+s2*8.;
    float ca=pow(1.-abs(2.*n2(vec2(p.x*.03+s1*.6,y*.075)+vec2(T*.25,T*.18))-1.),3.);
    float ub=exp(-pow(ux/118.,2.)-pow(uy/14.,2.));
    c=mix(c,under,clamp(ub*(.34+.62*ca)*M.x,0.,.86));
    // 出字：浪头推着波光往前走
    float fw=smoothstep(.12,.62,(s1*s1*1.6+max(0.,s2)*.9)*mix(1.5,1.,DK));
    c=mix(c,mix(under,lit,mix(.0,.55,DK)),clamp(tail*exp(-y/mix(30.,34.,DK))*(mix(.14,.12,DK)+mix(.64,1.05,DK)*fw),0.,.95));
    // 白天的水本来就亮，光看不出来：波谷透出青色（上一行），波峰再翻一道白
    c=mix(c,vec3(1.),(1.-DK)*clamp(tail*exp(-y/30.)*smoothstep(.10,.55,-s2*1.5+s1*.5)*1.1,0.,.9));
  }
  // 海平线本身
  float k=exp(-abs(y+.2)/.8),fall=mix(.30,1.,exp(-abs(d)/330.));
  vec3 rc=mix(rim,mix(lit,warn,M.z),gs(d,120.)*(.3+.7*H.z));
  rc=mix(rc,far,smoothstep(300.,900.,abs(d))*.7);
  float str=(.30+.42*H.z)*mix(max(fall,.62)*1.5,fall,DK);
  float fx=p.x-A.y;str+=M.y*(fx<0.?exp(fx/220.):exp(-fx/10.))*.75;
  str+=M.x*gs(p.x-A.x,120.)*.4+M.w*.35;
  rc=mix(rc,fail,H.w*gs(d,190.));str+=H.w*gs(d,150.)*.55;
  c=mix(c,rc,clamp(k*str,0.,1.));
  c+=dith();
  float al=smoothstep(0.,60.,p.y);
  O=mix(vec4(c*al,al),vec4(mix(base.rgb,c,al),1.),base.a);
}`;

const COLORS = ['top', 'hor', 'glow', 'far', 'near', 'deep', 'lit', 'under', 'rim'];
export const seaColors = (p) => ({ ...Object.fromEntries(COLORS.map((name) => [name, rgb(p.g[name])])), warn: rgb(p.g.lamp), fail: rgb(p.fail), DK: p.dark, base: [...rgb(p.bg), 0] });

/** 着色器还没编好时的静态海：同样的天、同样的水，只是没有浪。 */
export function stillSea(g, w, h, { line, star, ready = 0, fail = 0, wait = 0 }, p) {
  const c = p.g;
  const near = blend(c.hor, c.top, 0.35);
  const warm = fail ? blend(c.glow, p.fail, 0.82 * fail) : blend(c.glow, c.lamp, 0.6 * wait);
  const strength = (0.42 + 0.58 * ready) * (1 - 0.45 * wait);
  const sky = g.createLinearGradient(0, line, 0, line - 320);
  for (const at of [0, 0.03, 0.07, 0.14, 0.25, 0.45, 0.7, 1]) sky.addColorStop(at, blend(c.top, near, Math.exp(-at * 320 / 70)));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, line);
  const side = g.createLinearGradient(star - 620, 0, star, 0);
  side.addColorStop(0, alpha(c.far, p.dark ? 0.24 : 0.42));
  side.addColorStop(1, alpha(c.far, 0));
  const band = (y, tall, up) => { for (let i = 0; i < 10; i += 1) { g.globalAlpha = 0.17 * Math.exp(-i * 0.38); g.fillStyle = side; g.fillRect(0, up ? y - (i + 1) * tall / 10 : y + i * tall / 10, w, (tall / 10)); } g.globalAlpha = 1; };
  band(line, 90, true);
  const halo = (y0, y1, squash) => {
    g.save();
    g.beginPath();
    g.rect(0, y0, w, y1 - y0);
    g.clip();
    g.translate(star, line);
    g.scale(1, squash);
    const glow = g.createRadialGradient(0, 0, 0, 0, 0, 420);
    for (const [at, a] of [[0, 0.9], [0.06, 0.62], [0.18, 0.44], [0.42, 0.2], [0.72, 0.06], [1, 0]]) glow.addColorStop(at, alpha(warm, clamp(a * strength * (p.dark ? 0.85 : 1.1))));
    g.fillStyle = glow;
    g.fillRect(-star - 10, -900, w + 20, 1800);
    g.restore();
  };
  halo(0, line, 0.36);
  const water = g.createLinearGradient(0, line, 0, line + 170);
  for (const at of [0, 0.08, 0.2, 0.4, 0.7, 1]) {
    const y = at * 170;
    const body = blend(c.near, c.deep, clamp((y - (p.dark ? 20 : 4)) / (p.dark ? 130 : 60)));
    water.addColorStop(at, blend(body, blend(c.top, near, Math.exp(-y / 70)), 0.16 + (p.dark ? 0.74 : 0.52) * Math.exp(-y / 74)));
  }
  g.fillStyle = water;
  g.fillRect(0, line, w, h - line);
  halo(line, h, 0.24);
  const edge = g.createLinearGradient(star - 700, 0, star + 300, 0);
  const dim = p.dark ? 0.32 : 0.6;
  for (const [at, color, a] of [[0, c.far, dim], [0.4, c.rim, dim], [0.7, fail ? p.fail : c.lit, 0.4 + 0.4 * ready], [1, c.rim, dim]]) edge.addColorStop(at, alpha(color, a));
  g.fillStyle = edge;
  g.fillRect(0, line - 0.8, w, 1.4);
}
