// 山：四层山脊在哪，怎么画成一张图，每帧怎么在上面走雾和湿墨。
// HILLS 重，一种尺寸一种天色只画一次，存成两张图；MIST 轻，每帧取图、按雾的高低遮掉山脚、添上湿的那一段。
import { alpha, mix, rgb } from '../../_kit/math.js';
import { stayed } from '../../_kit/orca.js';

export const COUNT = 1024; // 一条山脊取多少个点
const NONE = 1e4;          // 这一层没有

const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const noise = (x) => { const i = Math.floor(x); const f = x - i; return mix(hash(i), hash(i + 1), f * f * (3 - 2 * f)); };
export const crag = (x, seed) => { let a = 0.5; let sum = 0; let f = 1; for (let i = 0; i < 5; i += 1) { sum += a * (1 - Math.abs(2 * noise(x * f + seed + i * 13.7) - 1)); f *= 2.07; a *= 0.5; } return sum; };
export const peak = (x, at, left, right, tall, sharp = 1.35) => { const d = x < at ? (at - x) / left : (x - at) / right; return d >= 1 ? 0 : tall * (1 - d) ** sharp; };
export const seedOf = hash;

/** 从输入框的位置算出每样东西在哪，坐标从挂载位左上角算起。use 是 0–1。 */
export function hillPlace(place, use) {
  const { frame, pane, kind, chat } = place;
  const asking = kind === 'prompt';
  const left = frame.left + 15;
  const wide = frame.width - 30;
  const base = frame.top - (asking ? 82 : 37);
  const aim = { x: frame.left + frame.width - 52, y: frame.top + 13, size: 46 };
  return {
    asking, left, wide, base, k: frame.width < 460 ? 0.7 : 1, side: chat?.left ?? 0, width: pane.width, bottom: pane.height, top: Math.max(0, base - 236),
    seal: asking ? { x: aim.x, y: frame.top - 30, size: 46 } : { ...aim, ...stayed(place) }, aim,
    mist: base + 97 - use * 96, inset: asking ? 0 : 78,
  };
}

/** 主山脊在 x 处多高。伙伴踩在这条线上，所以只用输入框的位置算，两个挂载位算出来是同一条。 */
export function mainRidge({ left, wide, base, k }, x) {
  const u = x - left;
  return base + 22 - peak(u, wide * 0.1, wide * 0.34, wide * 0.24, 44 * k) - peak(u, wide * 0.36, wide * 0.18, wide * 0.22, 24 * k) - peak(u, wide * 0.8, wide * 0.26, wide * 0.14, 17 * k) - (crag(u * 0.021 / k + 40, 21) - 0.55) * 17 * k;
}

/** 近处两层山在 x 处多高，只有侧栏开着时才画。 */
const slope = (at, x, a, seed) => crag((x - at.left) * a / at.k + 60, seed) - 0.55;
const near2 = (at, x) => at.bottom - 118 - peak(x, at.side * 0.98, at.side * 0.8, at.side * 0.62, 96) - peak(x, at.side * 0.36, at.side * 0.4, at.side * 0.4, 58) - slope(at, x, 0.017, 57) * 40 + Math.max(0, x - at.side * 1.35) * 1.1;
const near3 = (at, x) => at.bottom - 52 - peak(x, at.side * 0.42, at.side * 0.55, at.side * 0.42, 178, 1.15) - peak(x, at.side * 0.8, at.side * 0.3, at.side * 0.3, 84, 1.2) - slope(at, x, 0.019, 91) * 46 + Math.max(0, x - at.side * 0.98) * 1.5;

/** 输入框左边那段山脊，从哪儿起露在近山前面：伙伴能走到那里。 */
export function openFrom(at) {
  for (let x = at.side + 44; x < at.left + 40; x += 6) if (at.side <= 120 || Math.min(near2(at, x - 6), near3(at, x - 6)) > mainRidge(at, x) + 2) return x;
  return at.left + 40;
}

/** 构图：左边一角重，往右越来越淡，落到印上。侧栏收起来时近处那两层就不画。 */
export function ridges(at) {
  const data = new Float32Array(COUNT * 4);
  const { left, wide, base, k, side, width } = at;
  const near = side > 120;
  for (let i = 0; i < COUNT; i += 1) {
    const x = i / (COUNT - 1) * width;
    data[i] = base - 4 - peak(x, side + wide * 0.3, wide * 0.55, wide * 0.42, 74 * k, 1.25) - peak(x, left + wide * 0.62, wide * 0.3, wide * 0.36, 46 * k, 1.3) - slope(at, x, 0.011, 3) * 26 * k;
    data[COUNT + i] = mainRidge(at, x);
    data[2 * COUNT + i] = near ? near2(at, x) : NONE;
    data[3 * COUNT + i] = near ? near3(at, x) : NONE;
  }
  return data;
}

const RIDGE = `
uniform sampler2D Z;
float rd(float x,float l){float u=clamp(x/R.x,0.,1.)*${COUNT - 1}.;int i=int(u);float a=texelFetch(Z,ivec2(i,int(l)),0).r,b=texelFetch(Z,ivec2(min(i+1,${COUNT - 1}),int(l)),0).r;return mix(a,b,fract(u));}`;

/** 两张图。第一张：远山的墨、主山脊的墨、近处两层的墨、近处的亮边；第二张：主山脊里面、近处里面、远处的亮边、主山脊边上的飞白。 */
export const HILLS = `${RIDGE}
layout(location=1) out vec4 O2;
uniform float GOLD;
void main(){
  vec2 p=uv();
  float wob=(fb(p*.045)-.5)*3.2+(n2(p*.5)-.5)*1.1,fib=.86+.28*(n2(p*vec2(.34,.30))*.6+n2(p*vec2(.12,.5)+7.)*.4);
  float ink[4],in_[4],lit[4],dr=0.;
  for(int l=0;l<4;l++){
    float fl=float(l),y=rd(p.x,fl);ink[l]=in_[l]=lit[l]=0.;if(y>9000.)continue;
    float d=p.y-y+wob*(fl*.22+.25),k=l==0?.13:l==1?.36:l==2?.42:.80,len=l==0?34.:l==1?26.:l==2?66.:120.;   // 远淡近浓
    float inn=smoothstep(-.8,.9,d);if(inn<=0.)continue;
    float wash=fb(vec2(p.x*.018+fl*9.,p.y*.03+fl*3.)),body=exp(-max(d,0.)/len)*(.62+.75*wash);
    float dry=smoothstep(.30,.62,n2(vec2(p.x*.055+fl*40.,d*.09))+.10),edge=exp(-max(d,0.)/1.7)*(.35+.65*dry);
    // 皴：顺着山势往下带的干笔
    float slope=(rd(p.x+5.,fl)-rd(p.x-5.,fl))*.1,lean=clamp(slope*3.2,-1.6,1.6);
    float cu=smoothstep(.52,.86,n2(vec2((p.x+d*lean*.55)*.085+fl*23.,(d-p.x*lean*.12)*.055+fl)))*exp(-max(d,0.)/(len*.75))*smoothstep(1.,14.,d)*(l<2?.18:.8);
    float sl=(rd(p.x+9.,fl)-rd(p.x-9.,fl))/18.,a=inn*k*(body*.74+edge*.95+cu*.42)*fib;
    float fade=l==0?1.-smoothstep(y+16.,y+58.,p.y):1.;
    // 月光只照得到朝左的坡；磁青纸上换成金线，粗细随笔
    float moon=smoothstep(.10,-.75,sl),w=mix(.5+2.6*dry*moon,.45+1.5*dry*n2(vec2(p.x*.03+fl*7.,2.)),GOLD);
    float li=inn*exp(-max(d,0.)/w)*mix(moon*(.12+.6*dry)*(l==0?.35:l==1?.62:.85),(.25+.75*dry)*(l==0?.45:l==1?1.:.8),GOLD);
    li+=inn*exp(-max(d,0.)/26.)*moon*.10*wash*(1.-GOLD)+GOLD*inn*cu*.34*k;
    ink[l]=clamp(a*mix(1.,1.25,DK),0.,1.)*fade;in_[l]=inn;lit[l]=li*fade;if(l==1)dr=dry;
  }
  // 近山挡住远山
  float back=ink[2]*(1.-in_[3]*.94),front=1.-(1.-back)*(1.-ink[3]);
  O=vec4(ink[0],ink[1],front,clamp(lit[2]*(1.-in_[3]*.94)+lit[3],0.,1.));
  O2=vec4(in_[1],max(in_[2],in_[3]),clamp(lit[0]*(1.-in_[1]*.55)+lit[1],0.,1.),dr);
}`;

export const MIST = `${RIDGE}
uniform sampler2D A1,A2;uniform float HB; // 山那两张图，和它们有多少行像素
uniform vec4 F;     // 雾顶 y，雾厚，写到的 x，0
uniform vec4 M;     // 思考 出字 等你 出错
uniform vec4 D1,D2; // 两滴墨：x y 半径 浓度
uniform vec4 SL;    // 印 x y，近处的山最浓到多少，0
uniform vec3 ink,light,rim,seal;uniform float GOLD;
void main(){
  vec2 p=uv();ivec2 at=ivec2(int(gl_FragCoord.x),int(HB-1.-floor(p.y*P)));
  vec4 a=texelFetch(A1,at,0),b=texelFetch(A2,at,0);
  float mist=F.x+(fb(vec2(p.x*.006+T*.012,p.y*.012))-.5)*64.,wash=(fb(vec2(p.x*.018+9.,p.y*.03+3.))-.5)*40.;
  float m1=1.-smoothstep(mist-F.y,mist+F.y*.3+wash,p.y),m2=1.-smoothstep(mist-F.y*2.1,mist+F.y*.63+wash,p.y);
  float y1=rd(p.x,1.),d=p.y-y1,wet=0.,a1=a.g,lt=b.b*mix(1.,m1,step(y1-30.,p.y));
  // 出字：笔锋走过的地方墨是湿的
  if(M.y>.004){float fx=p.x-F.z+(n2(vec2(p.y*.21,p.x*.05))-.5)*22.,w=(.30+1.3*exp(min(fx,0.)/150.))*smoothstep(7.,-16.,fx);
    a1*=1.+M.y*w*(.18+.82*exp(-max(d,0.)/11.));wet=M.y*w;
    a1=max(a1,M.y*.62*b.r*exp(-pow(length(vec2((p.x-F.z+7.)*.30,(d-1.5)*1.3))/4.6,2.)));
    lt+=M.y*.75*b.r*exp(-pow(length(vec2((p.x-F.z+5.)*.34,(d-1.)*1.2))/4.,2.))+b.r*wet*(.95*exp(-max(d,0.)/1.7)*(.5+.5*b.a)+.13*exp(-max(d,0.)/13.))*m1;}   // 深色纸上，湿的那段是亮的
  float den=a.r*(1.-b.r*m1*.55);den=1.-(1.-den)*(1.-clamp(a1*m1,0.,1.));
  float hide=b.g*smoothstep(0.,.4,m2)*.96;den*=1.-hide;lt*=1.-hide;
  // 近处的山从侧栏底下穿过去，字直接压在上面：浅色里整座山压到看得清字为止，只留山脊那一线是浓的
  float cap=SL.z,near=mix(cap*pow(min(a.b/.8,1.),.75)+.16*smoothstep(.62,.95,a.b),a.b,step(.99,cap));
  den=1.-(1.-den)*(1.-near*m2);lt+=a.a*m2;
  // 思考：一滴墨落在纸上，慢慢晕开
  for(int i=0;i<2;i++){vec4 Q=i==0?D1:D2;if(Q.w<=.001)continue;vec2 v=p-Q.xy;v.y*=1.45;if(length(v)>Q.z*2.2)continue;
    vec2 wp=vec2(fb(p*.021+Q.x*.7),fb(p*.021+Q.x*.7+40.))-.5,wq=vec2(fb(p*.075+Q.y),fb(p*.075+Q.y+20.))-.5;
    float q=length(v+wp*Q.z*1.15+wq*Q.z*.34)/max(Q.z*.92,1.);
    float bl=smoothstep(1.06,.55,q)*(.16+.30*fb(p*.034+5.))+.30*exp(-q*q*5.)+.20*exp(-pow((q-.90)/.085,2.))*(.35+.65*n2(p*.06+2.));
    den=max(den,1.-(1.-den)*(1.-clamp(bl*Q.w,0.,.9)));
    float br=smoothstep(.22,.80,n2(p*.030+Q.x));   // 亮边慢慢地有浓有淡，往外化开
    lt+=Q.w*(.40*(.18+.82*br)*smoothstep(.50,.97,q)*exp(-max(q-.97,0.)/.20)+.18*smoothstep(1.25,.15,q)+.12*exp(-q*q*6.));}   // 深色纸上，湿墨的边沿接着一点月光
  // 出错：靠印那一段，墨里渗进了朱砂
  float red=M.w*exp(-pow((p.x-SL.x)/170.,2.))*smoothstep(-6.,2.,d);
  vec3 ic=mix(ink,seal,red*.92);den=mix(den,min(1.,den*1.5+.16*exp(-max(d,0.)/16.)*b.r),red);
  float aL=clamp(lt,0.,1.)*DK;vec3 lc=mix(rim,seal,red);
  vec3 c=ic*den*(1.-aL)+lc*aL*.8;float al=den*(1.-aL)+aL*.8;
  // 夜里的雾有一点月光，每层山背后都有一层薄雾，山影才分得开
  if(DK>.01){float fg=fb(vec2(p.x*.008-T*.01,p.y*.02)),fog=0.;
    for(int l=0;l<4;l++){float y=rd(p.x,float(l));if(y>9000.)continue;float e=p.y-y,inn=smoothstep(-.8,.9,e)*(l>1?m2:1.);
      fog=max(fog*(1.-inn*.85),(l==0?.17:.12)*exp(min(e,0.)/(l==0?74.:44.))*(1.-inn)*(1.-smoothstep(mist-62.,mist-18.,p.y)));}
    float mg=DK*(1.-GOLD)*(.13*smoothstep(mist-80.,mist+6.,p.y)*(.35+.9*fg)+fog*(.55+.7*fg))+GOLD*.05*smoothstep(mist-60.,mist+20.,p.y)*fg;
    c+=light*mg*(1.-al);al+=mg*(1.-al);}
  // 等你批准、出错：印泥的红晕在纸上
  float rg=max(M.z*mix(.32,.40,DK),M.w*.10)*exp(-length((p-SL.xy-vec2(0.,mix(0.,8.,M.w)))*vec2(1.,1.25))/mix(40.,30.,M.z));
  c=mix(c,seal,rg);al=al+rg*(1.-al);
  O=vec4(c,al)*smoothstep(0.,24.,p.y);
}`;

export const inkColors = (p) => ({ ink: rgb(p.g.ink), light: rgb(p.g.light), rim: rgb(p.g.rim), seal: rgb(p.g.seal), GOLD: p.g.gold, DK: p.dark });

/** 着色器没编好之前的山：同样的山脊，边上浓、往下淡，没有皴和雾的流动。坐标从图的左上角算起。 */
export function stillHills(g, w, h, data, p, { mist, cap = 1 }) {
  const tone = p.g.ink;
  const doc = g.canvas.ownerDocument;
  const step = 2;
  const layers = [[0.13, 34, 0], [0.36, 26, 1], [0.42, 66, 2], [0.8, 120, 3]];
  for (const [k, len, l] of layers) {
    const strip = doc.createElement('canvas');
    strip.width = 1;
    strip.height = 160;
    const s = strip.getContext('2d', { willReadFrequently: true });
    const fade = s.createLinearGradient(0, 0, 0, 160);
    const at = (y) => Math.min(0.95, k * (0.74 * Math.exp(-y / len) + 0.7 * Math.exp(-y / 1.7)) * (p.dark ? 1.25 : 1));
    for (const y of [0, 1, 2, 4, 8, 16, 32, 64, 110, 159]) fade.addColorStop(y / 160, alpha(tone, l > 1 ? Math.min(cap, at(y)) : at(y)));
    fade.addColorStop(1, alpha(tone, 0));
    s.fillStyle = fade;
    s.fillRect(0, 0, 1, 160);
    const tall = l > 1 ? 160 : len * 3;
    const line = p.dark ? alpha(p.g.rim, p.g.gold > 0.5 ? 0.5 : 0.16) : null;
    for (let x = 0; x < w; x += step) {
      const y = data[l * COUNT + Math.round(x / w * (COUNT - 1))];
      if (y > 9000 || y > h) continue;
      if (l > 1) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.9; g.fillRect(x, y, step, Math.min(tall, 130)); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
      g.drawImage(strip, 0, 0, 1, 160, x, y, step, tall);
      if (line) { g.fillStyle = line; g.fillRect(x, y, step, 0.9); }
    }
  }
  g.globalCompositeOperation = 'destination-out';
  const veil = g.createLinearGradient(0, mist - 70, 0, mist + 14);
  veil.addColorStop(0, 'rgb(0 0 0 / 0)');
  veil.addColorStop(1, 'rgb(0 0 0 / 1)');
  g.fillStyle = veil;
  g.fillRect(0, mist - 70, w, h);
  g.globalCompositeOperation = 'source-over';
}

/** 纸纹：一次画好的小图，平铺，不参与动画。 */
const papers = new Map();
export function paper(doc, p) {
  const key = `${p.bg}${p.dark}`;
  if (!papers.has(key)) {
    const node = doc.createElement('canvas');
    node.width = node.height = 360;
    const g = node.getContext('2d', { willReadFrequently: true }); // 放在内存里画，导出时不用等显卡
    let s = 7;
    const next = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const grain = g.createImageData(360, 360);
    for (let i = 0; i < grain.data.length; i += 4) { grain.data.fill(p.dark ? 255 : 60, i, i + 3); grain.data[i + 3] = next() * (p.dark ? 5 : 9); }
    g.putImageData(grain, 0, 0);
    g.lineWidth = 0.7;
    g.lineCap = 'round';
    for (let i = 0; i < 70; i += 1) {
      const [a, l, x, y] = [next() * Math.PI * 2, 8 + next() * 22, next() * 360, next() * 360];
      g.strokeStyle = p.dark ? `rgb(255 250 235 / ${0.012 + next() * 0.02})` : `rgb(90 70 35 / ${0.02 + next() * 0.045})`;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + next() * 6 - 3, y + Math.sin(a) * l * 0.5 + next() * 6 - 3, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    if (papers.size > 3) papers.clear(); // 天色跟着钟点慢慢变时会有好些张，不攒
    papers.set(key, node.toDataURL());
  }
  return papers.get(key);
}
