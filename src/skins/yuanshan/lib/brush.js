// 一笔墨：横着的笔画，或两个圆相。墨从起笔处最足，到收笔处飞白。推理强度和额度都用它。
import { rgb } from '../../_kit/math.js';
import { penColor } from './palette.js';

export const BRUSH = `
uniform vec4 L1,L2,Q;  // 横：x0 y x1 半宽；圆：cx cy r 半宽。Q：第一笔画到几成、第二笔、圆不圆、浓淡随不随长度变
uniform vec3 ink;
float br(float s,float L,float to,float o,float seed,float tone){
  float w=.80+.16*n2(vec2(s*.022+seed,1.3))-.42*exp(-s/12.);
  float e=(n2(vec2(s*.12,o*1.4+seed))-.5)*.20+(n2(vec2(s*.55,seed+o*3.))-.5)*.07;
  float in_=1.-smoothstep(w-.09,w+.05,abs(o+(n2(vec2(s*.013,seed+4.))-.5)*.22)+e);
  float b=n2(vec2(s*.016+seed,o*8.+seed*3.))*.62+n2(vec2(s*.045,o*21.+seed))*.38;
  float dry=pow(smoothstep(to-min(L*.36,to*.5),to,s),1.35);
  float a=mix(.9+.1*b,smoothstep(.26+.30*dry,.48+.30*dry,b),.25+.75*dry);
  float body=tone*(.74+.42*(fb(vec2(s*.028,o*2.+seed))-.3)+.22*exp(-s/16.)+.20*exp(-pow((abs(o)-w+.05)/.13,2.)));
  float cut=smoothstep(-3.,4.,s-pow(abs(o+.25),1.6)*17.-b*9.)*(1.-smoothstep(to-5.,to+3.,s+(b-.5)*46.*min(1.,to/60.)));
  return clamp(in_*a*body*cut,0.,1.);
}
void main(){
  vec2 p=uv();float a=0.;
  if(Q.z<.5){float L=L1.z-L1.x,s=p.x-L1.x,u=clamp(s/L,0.,1.);
    float o=(p.y-L1.y-sin(u*3.1+.3)*3.)/L1.w;a=br(s,L,Q.x*L,o,3.,mix(.17,1.14,pow(u,.82)));
    a=max(a,.05*(1.-smoothstep(.7,.95,abs(o)+(n2(vec2(s*.1,2.))-.5)*.3))*smoothstep(0.,20.,s)*(1.-smoothstep(L-70.,L-4.,s))*n2(vec2(s*.03,o*12.)));}
  else for(int i=0;i<2;i++){vec4 l=i==0?L1:L2;float f=i==0?Q.x:Q.y;if(l.z<=0.)continue;
    vec2 v=p-l.xy;float r=length(v),t=atan(v.x,-v.y);t=t<0.?t+6.28318:t;float L=6.28318*l.z,s=t*l.z,o=(r-l.z-sin(t*2.+float(i)*2.)*1.6)/l.w;
    a=max(a,br(s,L,f*L,o,7.+float(i)*11.,.94));
    a=max(a,.10*(1.-smoothstep(.0,.10,abs(o)))*step(f*L,s)*step(.35,n2(vec2(s*.12,float(i)))));}
  O=vec4(ink*a,a);
}`;

export const brushInk = (p) => ({ ink: rgb(penColor(p)) });
