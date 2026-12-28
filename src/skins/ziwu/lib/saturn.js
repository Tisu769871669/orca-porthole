// 目镜里那颗土星。E：清晰度 0–1，圆心 x y，半径。低档是一个毛边的光点，最高档看得清光环里的缝。
export const SATURN = `
uniform vec4 E;  // 清晰度 0..1，圆心 x y，半径
void main(){
  vec2 p=uv()-E.yz;float r=length(p)/E.w;float al=clamp((1.-r)*E.w*P+.5,0.,1.);
  float e=E.x,sc=mix(.050,.36,pow(e,1.25))*E.w,b=mix(1.15,.020,pow(e,.42));
  vec3 c=mix(vec3(.020,.028,.055),vec3(.008,.010,.022),r);
  for(int i=0;i<26;i++){float f=float(i);vec2 s=vec2(h1(f*3.1)-.5,h1(f*7.7+2.)-.5)*2.;float m=h1(f*1.7);float on=smoothstep(m*.9,m*.9+.14,e+.12);c+=vec3(.8,.87,1.)*on*(.25+.75*h1(f))*exp(-dot(p/E.w-s,p/E.w-s)*mix(900.,5200.,e));}
  float t=-.42;vec2 q=mat2(cos(t),sin(t),-sin(t),cos(t))*p/sc;
  float R1=length(q*vec2(1.,1.09)),disc=1.-smoothstep(1.-b,1.+b*.55,R1);
  float lat=q.y+.16*q.x*q.x*0.;float band=sin(lat*9.)*.5+sin(lat*21.+1.)*.28+(n2(vec2(q.x*2.,lat*16.))-.5)*.5;
  vec3 body=mix(vec3(.93,.80,.58),vec3(.70,.54,.35),clamp(.5+band*.5*(1.-b),0.,1.));
  body*=mix(1.,.34+.66*sqrt(max(0.,1.-R1*R1*.92)),1.-b*.6)*mix(1.,.72+.28*smoothstep(.9,-.7,q.x),1.-b);
  float rr=length(q*vec2(1.,3.15));
  float rg=smoothstep(1.24-b*.6,1.24+b*.5+.02,rr)*(1.-smoothstep(2.28-b*.6,2.28+b*.6+.01,rr));
  float cas=1.-.92*(1.-smoothstep(.0,.045+b*.4,abs(rr-1.98)))*smoothstep(.32,.05,b);
  float inn=mix(.34,1.,smoothstep(1.24,1.56,rr)),gr=.86+.22*(n2(vec2(rr*34.,1.))-.5)*(1.-b*2.);
  float ring=rg*cas*inn*gr*mix(.55,.92,1.-b);float front=smoothstep(-.03,.03,q.y);
  float sh=1.-.80*(1.-smoothstep(.22,.78,length((q-vec2(1.02,-.30))*vec2(.95,2.4))))*(1.-b);
  vec3 rc=mix(vec3(.80,.72,.58),vec3(.97,.91,.80),smoothstep(1.3,1.9,rr))*sh;
  c=mix(c,rc,ring);c=mix(c,body,disc);c=mix(c,rc,ring*front*disc);
  for(int i=0;i<3;i++){float f=float(i);vec2 m=vec2((f-1.)*2.5+(f==1.?3.3:0.),(f-1.)*-.5+.24);c+=vec3(1.,.96,.88)*smoothstep(.72+f*.09,.80+f*.09,e)*exp(-dot(q-m,q-m)*260.);}
  c+=vec3(.95,.82,.6)*exp(-length(p)/(sc*2.6))*.16*(b+.25);
  c*=1.-.55*smoothstep(.72,1.,r);
  c+=dith();O=vec4(c*al,al);
}`;
