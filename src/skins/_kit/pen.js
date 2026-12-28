import { CALM_MS, later } from './board.js';

// 着色器的笔：一个 WebGL2 上下文，几支程序。编译全交给驱动在后台做，没编好之前 ready() 是 false，
// 用的人先摆静态图；从不停下来等。画到自己的画布上，或者借去贴进别的 2D 画布。
const HEAD = `#version 300 es
precision highp float;
uniform vec2 R;uniform float P,T,DK,Y0;layout(location=0) out vec4 O;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*1.7+p.y*.37);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=p*2.03+17.3;a*=.5;}return s/.9375;}
float gs(float x,float s){return exp(-x*x/(2.*s*s));}
vec2 uv(){return vec2(gl_FragCoord.x,R.y*P-gl_FragCoord.y)/P+vec2(0.,Y0);}
float dith(){return (h2(gl_FragCoord.xy+T*7.)-.5)/255.;}
`;
const FULL = '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1.);}';

/**
 * @param node     直接画到哪块画布上，少贴一道；上一张会留着，能只重画一小块（见 patch.js）。不给就自己留一块看不见的，用 onto() 贴出去
 * @param programs { 名字: 片元着色器正文 }，坐标用 uv()：CSS 像素，左上角是原点
 * @param solid    node 整块都不透明：垫在它底下的，浏览器就不用再合成
 * @param onlost   显卡把画布收走了（驱动重启之类），先摆回静态图；ready() 再变回 true 就能接着画
 */
export function createPen(ctx, programs, node = null, { solid = false, onlost = () => {} } = {}) {
  const doc = ctx.root.host.ownerDocument;
  const canvas = node ?? doc.createElement('canvas');
  const win = doc.defaultView;
  const born = win.performance.now();
  let gl = null;       // 用到时才建：换皮肤那一口气里不建也不还，不拖住漫开
  let parallel = null;
  let none = false;    // 这台机器给不了 WebGL
  const textures = new Map();
  let cache = new Map();
  let dead = false;
  let vertex = null;

  function boot() {
    if (gl || none) return Boolean(gl);
    gl = canvas.getContext('webgl2', { alpha: !solid, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: Boolean(node) });
    none = !gl;
    parallel = gl?.getExtension('KHR_parallel_shader_compile') ?? null;
    return Boolean(gl);
  }

  const compile = (type, source) => { const shader = gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader); return shader; };
  const lost = (event) => { event.preventDefault(); if (dead) return; dead = true; onlost(); };
  const back = () => { dead = false; vertex = null; cache = new Map(); textures.clear(); };
  ctx.on(canvas, 'webglcontextlost', lost);
  ctx.on(canvas, 'webglcontextrestored', back);

  function start(name) {
    if (cache.has(name)) return cache.get(name);
    if (!vertex) { vertex = compile(gl.VERTEX_SHADER, FULL); gl.bindVertexArray(gl.createVertexArray()); }
    const program = gl.createProgram();
    const fragment = compile(gl.FRAGMENT_SHADER, HEAD + programs[name]);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program); // 只递交，不问结果：一问就得干等
    const entry = { program, fragment, uniforms: null, bad: false };
    cache.set(name, entry);
    return entry;
  }

  function ready(name) {
    if (dead || !boot()) return false;
    if (!parallel && win.performance.now() - born < CALM_MS) return false; // 编译会卡住窗口的机器，等漫开完了再编
    const entry = start(name);
    if (entry.bad) return false;
    if (entry.uniforms) return true;
    if (parallel && !gl.getProgramParameter(entry.program, parallel.COMPLETION_STATUS_KHR)) return false;
    if (!gl.getProgramParameter(entry.program, gl.LINK_STATUS)) {
      entry.bad = true;
      if (!gl.isContextLost()) ctx.log(`着色器 ${name} 编不出来：${gl.getShaderInfoLog(entry.fragment) || gl.getProgramInfoLog(entry.program)}`);
      return false;
    }
    entry.uniforms = {};
    for (let i = gl.getProgramParameter(entry.program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i -= 1) {
      const info = gl.getActiveUniform(entry.program, i);
      entry.uniforms[info.name] = [gl.getUniformLocation(entry.program, info.name), info.type];
    }
    return true;
  }

  /**
   * 画一张 w × h（CSS 像素）。k 把同一幅画缩小了画，小样用。没编好就什么也不做。
   * go 自己决定往哪画，不写就是整张。
   */
  function draw(name, w, h, scale, values, { k = 1, baking = false, go = null } = {}) {
    if (!ready(name)) return false;
    const [W, H] = [Math.round(w * scale), Math.round(h * scale)];
    if (W < 1 || H < 1) return false;
    if (!node && !baking && (canvas.width < W || canvas.height < H)) { canvas.width = Math.max(canvas.width, W); canvas.height = Math.max(canvas.height, H); }
    const { program, uniforms } = cache.get(name);
    gl.viewport(0, 0, W, H);
    gl.useProgram(program);
    const all = { R: [w * k, h * k], P: scale / k, T: 0, Y0: 0, ...values };
    let unit = 0;
    for (const [key, [at, type]] of Object.entries(uniforms)) {
      const value = all[key];
      if (type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, textures.get(value) ?? null); gl.uniform1i(at, unit); unit += 1; }
      else if (value === undefined) throw new Error(`着色器 ${name} 缺 ${key}`);
      else if (type === gl.FLOAT) gl.uniform1f(at, value);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, value);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value);
      else if (type === gl.FLOAT_VEC4) gl.uniform4fv(at, value);
    }
    if (go) go(gl, W, H); else gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  return {
    canvas, ready, draw,
    failed: (name) => none || Boolean(cache.get(name)?.bad),
    get lost() { return dead; },
    /** 画好贴进一块 2D 画布的 (x, y, w, h)。 */
    onto(g, name, x, y, w, h, scale, values, k) {
      if (!draw(name, w, h, scale, values, { k })) return false;
      const [W, H] = [Math.round(w * scale), Math.round(h * scale)];
      g.drawImage(canvas, 0, canvas.height - H, W, H, x, y, w, h);
      return true;
    },
    /** 一张数据图：w × h 个浮点数，着色器用 texelFetch 取。 */
    texture(name, data, w, h) {
      if (dead) return;
      let texture = textures.get(name);
      if (!texture) { texture = gl.createTexture(); textures.set(name, texture); }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, w, h, 0, gl.RED, gl.FLOAT, data);
    },
    has: (name) => !dead && textures.has(name),
    /** 把一支程序的几路输出画进几张图里留着，以后每帧直接取。names 照输出的顺序。 */
    bake(names, name, w, h, scale, values) {
      if (!ready(name)) return false;
      const [W, H] = [Math.round(w * scale), Math.round(h * scale)];
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      names.forEach((key, i) => {
        gl.deleteTexture(textures.get(key) ?? null);
        const texture = gl.createTexture();
        textures.set(key, texture);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
        for (const [key_, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.texParameteri(gl.TEXTURE_2D, key_, value);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
      });
      gl.drawBuffers(names.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      const done = draw(name, w, h, scale, values, { baking: true });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(frame);
      return done;
    },
    dispose() {
      dead = true;
      const mine = gl;
      if (mine) later(ctx, () => { mine.getExtension('WEBGL_lose_context')?.loseContext(); if (!node) canvas.width = canvas.height = 0; }); // 一页里能开的数量有限，要主动还
    },
  };
}
