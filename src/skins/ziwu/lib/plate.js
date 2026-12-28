// 金属板：摆在哪、怎么画。纹路绕着发送键一圈圈转，反光停在哪、扫不扫，就是它在干嘛。
// 主画面、选模型的星图、推理强度的目镜、额度的表盘、设置里的小样，用的都是这一块金属。
import { TAU, alpha, blend, mix, rgb } from '../../_kit/math.js';
import { stayed } from '../../_kit/orca.js';

export const REST = 3.045; // 停着时反光朝哪

/** 坐标从挂载位左上角算起。等你批准时输入框换成卡片，板往上退一条，罗盘小一号，整个露在卡片上面。 */
export function platePlace(place) {
  const { frame, kind, pane, chat } = place;
  const inn = stayed(place); // 发送键留在工具栏里：罗盘缩小一号，跟过去，尺子拉满
  const asking = kind === 'prompt';
  const right = frame.left + frame.width;
  const [lift, R, side] = asking ? [54, 28, 5] : [23, 36, 5];
  const top = frame.top - lift;
  const floor = (chat ? chat.top + chat.height : pane.height) - frame.top - frame.height; // 卡片下面还剩多少
  const aim = { x: right - 52, y: asking ? top + 15 : top + 28 };
  return {
    asking, x: frame.left - side, y: top, width: frame.width + side * 2, height: asking ? 30 : frame.height + lift + 1, // 等你批准时只剩一条架子，尺子和罗盘坐在上面，卡片自己站着
    card: { x: frame.left - 6, y: frame.top - 6, width: frame.width + 12, height: frame.height + 6 + Math.max(2, Math.min(6, floor - 4)) },
    aim, dial: inn ? { ...inn, R: 23 } : { ...aim, R }, small: Boolean(inn),
    ruler: { from: frame.left + 15, to: inn ? right - 15 : aim.x - R - 18 }, inset: asking ? 0 : R + 55,
  };
}

/** 尺子短的时候，刻度隔几格画一道。伙伴也照着它落脚。 */
export const tickStep = (wide) => (wide < 300 ? 5 : wide < 420 ? 2 : 1);

export const PLATE = `
uniform vec4 B;   // 板 x y w h
uniform vec4 C;   // 表心 x y，表圈半径，板圆角
uniform vec4 M;   // 思考 出字 等你 做完
uniform vec4 A;   // 反光角，光斑 x，出错，准星亮度
uniform vec3 plate,plate2,metal,metal2,edge,lit,scan,warn,fail,bg;
float rr(vec2 p,vec4 b,float r){vec2 q=abs(p-b.xy-b.zw*.5)-b.zw*.5+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float lobe(float a,float n){return pow(abs(cos(a)),n);}
void main(){
  vec2 p=uv(),v=p-C.xy;float r=length(v),a=atan(v.y,v.x);
  float box=rr(p,B,C.w),dial=r-C.z,sd=min(box,dial);
  float in_=clamp(.5-sd*P,0.,1.);
  // 车刀留下的同心纹：每圈深浅不一，被光扫到才显出来
  float ring=n2(vec2(r*2.6,3.))*.55+n2(vec2(r*.9,8.))*.45;
  float fine=.5+.5*sin(r*3.6);fine=mix(.5,fine,smoothstep(3.,1.2,1./P*3.6));
  float jit=(ring-.5)*.10;
  float wide=lobe(a-A.x+jit,9.),hi=lobe(a-A.x+jit*.7,170.)*.62+lobe(a-A.x+jit,40.)*.42+wide*.26;
  float hi2=lobe(a-A.x-1.25+jit,26.)*.5;
  float gr=exp(-pow(max(r-C.z,0.)/118.,1.35)),fal=mix(gr,exp(-r/560.),M.x*.62);   // 纹路只在表盘周围，文字后面是平的
  vec3 c=mix(plate,plate2,smoothstep(0.,B.w,p.y-B.y));
  float g1=hi*(.72+.55*(ring-.5)*gr+.16*(fine-.5)*gr)*mix(fal,exp(-r/420.)*.42,.30),g2=hi2*(.7+.6*(ring-.5))*fal*.8;
  c=mix(c,mix(metal,fail,A.z*.55),clamp(g1*mix(.95,.34,DK),0.,1.));
  c=mix(c,mix(metal2,fail,A.z*.8),clamp(g2*mix(.42,.26,DK)*(1.+A.z*.9),0.,1.));
  c*=1.+(ring-.5)*mix(.025,.07,DK)*gr;
  c=mix(c,mix(warn,fail,A.z),max(M.z*.07,A.z*.16)*exp(-max(dial,0.)/90.));
  // 思考：罗盘里射出一束光，沿着尺子来回照，照到哪哪就亮起一片纹路
  float dx=p.x-A.y,dy=p.y-B.y;
  float spot=exp(-pow(dx/118.,2.)-pow(max(dy-9.,0.)/15.,2.)),core=exp(-pow(dx/46.,2.)-pow(max(dy-4.,0.)/9.,2.));
  float tex=.62+.62*(ring-.5)+.34*(n2(vec2(p.x*.9,3.))-.5);
  float len=max(C.x-A.y,1.),along=clamp((C.x-p.x)/len,0.,1.),axis=mix(C.y,B.y+8.,along),beam=exp(-pow((p.y-axis)/mix(3.,15.,along),2.))*step(p.x,C.x)*smoothstep(-40.,30.,p.x-A.y)*mix(.75,.4,along);
  c=mix(c,scan,clamp((spot*tex*.80+core*.5+beam*.34)*M.x*mix(.86,.92,DK),0.,.92));
  // 板的上沿受光
  float e=abs(box);
  vec3 ec=mix(edge,scan,clamp(M.x*exp(-pow(dx/150.,2.))*step(dy,3.),0.,1.));
  c=mix(c,ec,clamp(1.-e*P*.8,0.,1.)*step(0.,dial)*mix(mix(.42,.34,DK),1.,M.x*exp(-pow(dx/130.,2.))*step(dy,3.)));
  // 表盘：沉下去的一口井
  float rw=C.z<30.?4.:C.z<50.?5.:7.,w=clamp(.5-(r-C.z+rw)*P,0.,1.);
  vec3 dc=mix(plate2,bg,.55);dc=mix(dc,metal,lobe(a-A.x,10.)*mix(.5,.10,DK));
  dc=mix(dc,mix(mix(lit,warn,M.z),scan,M.x),(.10*A.w+.05*M.z+.26*M.x)*exp(-r/16.));
  dc=mix(dc,fail,A.z*.16*exp(-r/20.));
  c=mix(c,dc,w);
  // 表圈：黄铜，两道高光
  float rim=clamp(.5-(abs(r-C.z+rw*.5)-rw*.5)*P,0.,1.);
  float rl=lobe(a+.9-A.x*.15,6.)*.8+lobe(a-.75,18.)*.35;
  vec3 br=mix(edge*mix(.86,.42,DK),mix(edge,vec3(1.,.97,.88),.62),clamp(rl,0.,1.));
  br*=.93+.14*(ring);br=mix(br,fail,A.z*(.30+.45*clamp(rl,0.,1.)));
  c=mix(c,br,rim);
  c*=1.-.35*smoothstep(1.6,0.,abs(r-C.z+rw+.5))*DK;
  // 影子，和从上沿漏到纸上的光
  float sh=exp(-max(sd,0.)/mix(8.,10.,DK))*mix(.05,.26,DK)*smoothstep(-6.,18.,p.y-B.y)*(1.-smoothstep(16.,27.,sd));
  vec3 sc=mix(vec3(.25,.2,.1),vec3(0.),DK);
  float up=M.x*exp(-pow(dx/120.,2.))*exp(-max(-dy,0.)/13.)*step(dy,0.)*mix(.34,.40,DK)*smoothstep(0.,14.,p.y-Y0)
    *smoothstep(B.x-26.,B.x+44.,p.x)*(1.-smoothstep(B.x+B.z-44.,B.x+B.z+26.,p.x));   // 光是从板的上沿漏出来的，到了板的两头就慢慢没了，不能一直亮到画布边上
  c+=dith();
  float o=1.-in_;
  O=vec4(c*in_+(sc*sh+scan*up*(1.-sh))*o,in_+(sh+up*(1.-sh))*o);
}`;

const COLORS = ['plate', 'plate2', 'metal', 'metal2', 'edge', 'lit', 'scan'];
export const plateColors = (p) => ({ ...Object.fromEntries(COLORS.map((name) => [name, rgb(p.g[name])])), warn: rgb(p.g.lamp), fail: rgb(p.fail), bg: rgb(p.bg), DK: p.dark });

/** 面板里的圆盘：没有板，只有一只表盘。 */
export const dialValues = (p, x, y, R, angle) => ({ B: [-9000, -9000, 10, 10], C: [x, y, R, 0], M: [0, 0, 0, 0], A: [angle, -9000, 0, 0], ...plateColors(p) });

/** 着色器没编好之前的板：同样的位置、同样的铜圈，反光用锥形渐变代替。 */
export function stillPlate(g, place, p, { fail = 0, box = true, angle = REST } = {}) {
  const { x, y, R } = place.dial;
  const c = p.g;
  const shine = (a, tone) => {
    const cone = g.createConicGradient(angle, x, y);
    for (const [at, k] of [[0, 1], [0.03, 0.42], [0.08, 0.12], [0.2, 0], [0.42, 0.12], [0.47, 0.42], [0.5, 1], [0.53, 0.42], [0.58, 0.12], [0.7, 0], [0.92, 0.12], [0.97, 0.42], [1, 1]]) cone.addColorStop(at, alpha(tone, k * a));
    return cone;
  };
  if (box) {
    const { width, height } = place;
    g.save();
    g.beginPath();
    g.roundRect(place.x, place.y, width, height, 5);
    const body = g.createLinearGradient(0, place.y, 0, place.y + height);
    body.addColorStop(0, c.plate);
    body.addColorStop(1, c.plate2);
    g.shadowColor = alpha(p.dark ? '#000000' : '#403318', p.dark ? 0.35 : 0.12);
    g.shadowBlur = 18;
    g.shadowOffsetY = 6;
    g.fillStyle = body;
    g.fill();
    g.shadowColor = 'transparent';
    g.clip();
    g.fillStyle = shine(p.dark ? 0.22 : 0.6, blend(c.metal, p.fail, fail * 0.5));
    g.globalAlpha = 0.55;
    g.fillRect(x - 170, place.y, 340, height);
    g.restore();
    g.strokeStyle = alpha(c.edge, p.dark ? 0.34 : 0.42);
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect(place.x + 0.5, place.y + 0.5, width - 1, height - 1, 5);
    g.stroke();
  }
  const rim = R < 30 ? 4 : R < 50 ? 5 : 7;
  g.fillStyle = blend(c.plate2, p.bg, 0.55);
  g.beginPath();
  g.arc(x, y, R - rim / 2, 0, TAU);
  g.fill();
  g.lineWidth = rim;
  g.strokeStyle = blend(blend(c.edge, p.dark ? '#000000' : c.edge, mix(0, 0.45, p.dark)), p.fail, fail * 0.35);
  g.beginPath();
  g.arc(x, y, R - rim / 2, 0, TAU);
  g.stroke();
  g.strokeStyle = shine(0.75, blend(c.edge, '#fff7e0', 0.6));
  g.stroke();
}
