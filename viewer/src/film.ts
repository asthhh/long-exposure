/**
 * The picture. Every player is a small light that is held over the film while the shutter is open: light adds up, so
 * what happens in many rounds glows and what happened once stays faint. Drawn with WebGL 2 into a floating point layer.
 */
import type { Roll } from './roll'
import { BYTES, pieces, type Pieces } from './segments'

export interface Shot {
  /** seconds of light */
  from: number
  to: number
  /** how many rounds share the picture: the more, the less light from each */
  rounds: number
  /** exposure correction, 0 is normal */
  ev: number
  negative: boolean
  /** older light gets weaker, for short shutters */
  fade: number
  /** a room to outline, or -1 */
  room: number
  /** the players themselves at the end of the exposure */
  heads: boolean
}

const LIGHT = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec4 ab; layout(location=1) in uvec2 at; layout(location=2) in uvec2 who;
uniform sampler2D uWho; uniform vec3 uMap; uniform vec2 uSpan; uniform float uStep, uWide, uFade; uniform bool uHeads;
out vec2 vAt; flat out vec3 vRun; flat out vec4 vHue;
vec2 uv(vec2 p){ return vec2(p.y-uMap.y, uMap.x-p.x)*uMap.z; }
void main(){
  vec4 h = texelFetch(uWho, ivec2(who.x, at.y), 0);
  float t0 = float(at.x)*uStep;
  float s = clamp((uSpan.x-t0)/uStep,0.,1.), e = clamp((uSpan.y-t0)/uStep,0.,1.);
  gl_Position = vec4(2.,2.,0.,1.); vAt = vec2(0.); vRun = vec3(0.); vHue = vec4(0.);
  if (h.a == 0. || (e <= s && !uHeads)) return;
  vec2 A = uv(mix(ab.xy, ab.zw, uHeads ? e : s)), B = uv(mix(ab.xy, ab.zw, e));
  float len = length(B-A), wide = uHeads ? uWide*2.3 : uWide;
  vec2 dir = len > 1e-7 ? (B-A)/len : vec2(1.,0.), side = vec2(-dir.y, dir.x);
  vec2 corner = vec2(gl_VertexID==0||gl_VertexID==2||gl_VertexID==3 ? 0. : 1., gl_VertexID==0||gl_VertexID==1||gl_VertexID==4 ? -1. : 1.);
  float pad = wide*3.;
  vec2 along = vec2(mix(-pad, len+pad, corner.x), corner.y*pad);
  vec2 p = A + dir*along.x + side*along.y;
  float old = uSpan.y > uSpan.x ? clamp((t0-uSpan.x)/(uSpan.y-uSpan.x),0.,1.) : 1.;
  vAt = along/wide; vRun = vec3(len/wide, (e-s)*uStep, uHeads ? 1. : 0.);
  vHue = vec4(h.rgb, h.a*(who.y == 1u ? .5 : 1.)*mix(1., mix(.12,1.,old), uFade));
  gl_Position = vec4(p.x*2.-1., 1.-p.y*2., 0., 1.);
}`

const LIGHT_F = `#version 300 es
precision highp float;
in vec2 vAt; flat in vec3 vRun; flat in vec4 vHue; out vec4 o;
float step1(float x){ return 1./(1.+exp(-2.4*x)); }
void main(){
  float across = exp(-vAt.y*vAt.y), I;
  if (vRun.z > .5) I = exp(-dot(vAt,vAt))*2.2;
  else {
    float run = step1(vAt.x)-step1(vAt.x-vRun.x);            // a light that moves: every point of the way once
    float stay = vRun.x > .3 ? 1.77*run/vRun.x : exp(-vAt.x*vAt.x); // and one that waits: longer is brighter
    I = across*(run + .5*vRun.y*stay);
  }
  I *= vHue.a; o = vec4(vHue.rgb*I, I);
}`

const FULL = `#version 300 es
out vec2 uv; void main(){ vec2 p = vec2(gl_VertexID==1?3.:-1., gl_VertexID==2?3.:-1.); uv = p*.5+.5; gl_Position = vec4(p,0.,1.); }`

const BLUR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uDir; uniform float uGain;
vec4 pick(vec2 p){ vec4 c = texture(uFrom,p); if (uGain > 0.) { float x = 1.-exp(-c.a*uGain); return vec4(c.rgb/max(c.a,1e-5)*x, x); } return c; }
void main(){ vec4 s = pick(uv)*.196; float w[4] = float[4](.175,.121,.065,.027);
  for(int i=0;i<4;i++){ vec2 d = uDir*(float(i)+1.); s += (pick(uv+d)+pick(uv-d))*w[i]*1.03; } o = s; }`

const PRINT = `#version 300 es
precision highp float; precision highp int; in vec2 uv; out vec4 o;
uniform sampler2D uLight, uNear, uWideGlow, uFloor, uMiss; uniform highp usampler2D uRooms;
uniform float uGain, uNegative, uSize; uniform int uRoom, uCells;
float room(vec2 p){ // smooth edges from a coarse grid
  vec2 q = p*float(uCells)-.5, f = fract(q); ivec2 i = ivec2(floor(q)); float s = 0.;
  for(int y=0;y<2;y++) for(int x=0;x<2;x++){ ivec2 c = clamp(i+ivec2(x,y), ivec2(0), ivec2(uCells-1));
    s += (int(texelFetch(uRooms,c,0).r)==uRoom?1.:0.)*(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y); } return s; }
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 pic = vec2(uv.x, 1.-uv.y);
  float ground = texture(uFloor, pic).r;
  vec4 L = texture(uLight, uv); vec3 hue = L.rgb/max(L.a,1e-5);
  float x = 1.-exp(-L.a*uGain);
  vec3 lit = mix(hue, vec3(1.,.985,.955), pow(x,2.4)*.92)*pow(x,.72);
  vec4 n = texture(uNear, uv), w = texture(uWideGlow, uv);
  vec3 glow = n.rgb*.34 + w.rgb*vec3(.30,.22,.20);
  float grain = (hash(floor(uv*uSize/1.5))-.5);
  float on = uRoom >= 0 ? room(pic) : 0.;
  float edge = uRoom >= 0 ? smoothstep(.12,.5,on)*(1.-smoothstep(.5,.88,on)) : 0.;
  vec3 base = vec3(.027,.040,.062) + pow(ground,1.15)*vec3(.105,.170,.250);
  base += on*step(.02,ground)*vec3(.035,.05,.07) + edge*vec3(.42,.56,.68);
  vec3 print = 1.-(1.-base)*(1.-min(lit,1.))*(1.-min(glow,1.));
  print += grain*.022*(.35+print);
  float ink = min(1., pow(x,.8) + dot(glow,vec3(.33))*.5);
  vec3 paper = vec3(.925,.945,.948) - ground*vec3(.17,.145,.125) - edge*.35;
  float miss = texture(uMiss, pic).r;
  float hatch = smoothstep(.35,.65, .5+.5*sin((pic.x+pic.y)*uSize*.62));
  paper = mix(paper, vec3(.80,.20,.13), miss*(.30+.55*hatch)*(1.-ink));
  vec3 neg = mix(paper, vec3(.055,.075,.105), ink) + grain*.018;
  o = vec4(mix(print, neg, uNegative), 1.);
}`

export class Film {
  readonly canvas: HTMLCanvasElement
  private gl: WebGL2RenderingContext
  private roll: Roll
  private pieces: Pieces
  private programs: Record<'light' | 'blur' | 'print', WebGLProgram>
  private places = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>()
  private lines: WebGLVertexArrayObject
  private buffer: WebGLBuffer
  private none: WebGLVertexArrayObject
  private who: WebGLTexture
  private floor: WebGLTexture
  private rooms: WebGLTexture
  private miss: WebGLTexture
  private layers: { texture: WebGLTexture; frame: WebGLFramebuffer; size: number }[] = []
  private size = 0

  constructor(canvas: HTMLCanvasElement, roll: Roll, floor: TexImageSource) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
    if (!gl) throw new Error('This browser has no WebGL 2, which draws the light. Try a current Chrome, Edge, Firefox or Safari.')
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
      throw new Error('This graphics card cannot add up light (no floating point layers).')
    this.canvas = canvas
    this.gl = gl
    this.roll = roll
    this.pieces = pieces(roll)
    this.programs = { light: this.program(LIGHT, LIGHT_F), blur: this.program(FULL, BLUR), print: this.program(FULL, PRINT) }
    this.none = gl.createVertexArray()!
    this.lines = gl.createVertexArray()!
    this.buffer = gl.createBuffer()!
    gl.bindVertexArray(this.lines)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, this.pieces.data, gl.STATIC_DRAW)
    for (const i of [0, 1, 2]) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribDivisor(i, 1)
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.who = this.texture(gl.NEAREST)
    this.setWho(new Uint8Array(roll.rounds.length * 40))
    this.floor = this.texture(gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, floor)
    this.rooms = this.texture(gl.NEAREST)
    const cells = roll.floor.cells
    const rooms = roll.rooms.slice()
    for (let i = 0; i < rooms.length; i++) if (!roll.walk[i]) rooms[i] = 255
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, cells, cells, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, rooms)
    this.miss = this.texture(gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1))
  }

  /** Hue and strength (r, g, b, a) of each of the ten players in every round. Strength 0 switches a light off. */
  setWho(colours: Uint8Array): void {
    const { gl } = this
    gl.bindTexture(gl.TEXTURE_2D, this.who)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 10, this.roll.rounds.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, colours)
  }

  /** Where others go and this team does not: a square of 0–255, shown on the negative. */
  setMissing(values: Uint8Array, size: number): void {
    const { gl } = this
    gl.bindTexture(gl.TEXTURE_2D, this.miss)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, values)
  }

  draw(shot: Shot): void {
    const { gl, roll } = this
    const size = this.canvas.width
    if (size !== this.size) this.resize(size)
    const gain = (12 / Math.max(1, shot.rounds)) * 2 ** shot.ev
    const [light, n1, n2, w1, w2] = this.layers as [
      (typeof this.layers)[0],
      (typeof this.layers)[0],
      (typeof this.layers)[0],
      (typeof this.layers)[0],
      (typeof this.layers)[0],
    ]

    // the light
    gl.bindFramebuffer(gl.FRAMEBUFFER, light.frame)
    gl.viewport(0, 0, size, size)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const p = this.programs.light
    gl.useProgram(p)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    this.bind(p, 'uWho', this.who, 0)
    gl.uniform3f(this.at(p, 'uMap'), roll.floor.top, roll.floor.left, 1 / roll.floor.span)
    gl.uniform2f(this.at(p, 'uSpan'), shot.from, shot.to)
    gl.uniform1f(this.at(p, 'uStep'), roll.step)
    gl.uniform1f(this.at(p, 'uWide'), Math.max(1.7 / 1400, 1.05 / size))
    gl.uniform1f(this.at(p, 'uFade'), shot.fade)
    const last = this.pieces.start.length - 2
    const a = Math.max(0, Math.min(last + 1, Math.floor(shot.from / roll.step)))
    const b = Math.max(0, Math.min(last + 1, Math.ceil(shot.to / roll.step)))
    gl.uniform1i(this.at(p, 'uHeads'), 0)
    this.run(this.pieces.start[a] ?? 0, this.pieces.start[b] ?? 0)
    if (shot.heads) {
      const f = Math.max(0, Math.min(last, Math.floor(shot.to / roll.step)))
      gl.uniform1i(this.at(p, 'uHeads'), 1)
      this.run(this.pieces.start[f] ?? 0, this.pieces.start[f + 1] ?? 0)
    }
    gl.disable(gl.BLEND)

    // light that spreads in the film
    gl.bindVertexArray(this.none)
    this.blur(light, n1, 1 / size, 0, gain * 0.35)
    this.blur(n1, n2, 0, 1 / n1.size, 0)
    this.blur(n2, w1, 1 / n1.size, 0, 0)
    this.blur(w1, w2, 0, 1 / w1.size, 0)
    this.blur(w2, w1, 2 / w1.size, 0, 0)
    this.blur(w1, w2, 0, 2 / w1.size, 0)

    // the print
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, size, size)
    const q = this.programs.print
    gl.useProgram(q)
    this.bind(q, 'uLight', light.texture, 0)
    this.bind(q, 'uNear', n2.texture, 1)
    this.bind(q, 'uWideGlow', w2.texture, 2)
    this.bind(q, 'uFloor', this.floor, 3)
    this.bind(q, 'uMiss', this.miss, 4)
    this.bind(q, 'uRooms', this.rooms, 5)
    gl.uniform1f(this.at(q, 'uGain'), gain)
    gl.uniform1f(this.at(q, 'uNegative'), shot.negative ? 1 : 0)
    gl.uniform1f(this.at(q, 'uSize'), size)
    gl.uniform1i(this.at(q, 'uRoom'), shot.room)
    gl.uniform1i(this.at(q, 'uCells'), roll.floor.cells)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  dispose(): void {
    const { gl } = this
    for (const l of this.layers) {
      gl.deleteTexture(l.texture)
      gl.deleteFramebuffer(l.frame)
    }
    this.layers = []
    this.size = 0
    for (const t of [this.who, this.floor, this.rooms, this.miss]) gl.deleteTexture(t)
    for (const p of Object.values(this.programs)) gl.deleteProgram(p)
    gl.deleteBuffer(this.buffer)
    gl.deleteVertexArray(this.lines)
    gl.deleteVertexArray(this.none)
  }

  private run(from: number, to: number): void {
    if (to <= from) return
    const { gl } = this
    gl.bindVertexArray(this.lines)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    const o = from * BYTES
    gl.vertexAttribPointer(0, 4, gl.SHORT, false, BYTES, o)
    gl.vertexAttribIPointer(1, 2, gl.UNSIGNED_SHORT, BYTES, o + 8)
    gl.vertexAttribIPointer(2, 2, gl.UNSIGNED_BYTE, BYTES, o + 12)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, to - from)
  }

  private blur(from: { texture: WebGLTexture }, to: { frame: WebGLFramebuffer; size: number }, dx: number, dy: number, gain: number): void {
    const { gl } = this
    const p = this.programs.blur
    gl.useProgram(p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame)
    gl.viewport(0, 0, to.size, to.size)
    this.bind(p, 'uFrom', from.texture, 0)
    gl.uniform2f(this.at(p, 'uDir'), dx * 1.5, dy * 1.5)
    gl.uniform1f(this.at(p, 'uGain'), gain)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private resize(size: number): void {
    const { gl } = this
    for (const l of this.layers) {
      gl.deleteTexture(l.texture)
      gl.deleteFramebuffer(l.frame)
    }
    this.size = size
    const small = Math.max(64, Math.round(size / 2))
    const tiny = Math.max(32, Math.round(size / 8))
    this.layers = [size, small, small, tiny, tiny].map((s) => {
      const texture = this.texture(gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, s, s, 0, gl.RGBA, gl.HALF_FLOAT, null)
      const frame = gl.createFramebuffer()!
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
      return { texture, frame, size: s }
    })
  }

  private texture(filter: number): WebGLTexture {
    const { gl } = this
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }

  private bind(p: WebGLProgram, name: string, texture: WebGLTexture, unit: number): void {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(this.at(p, name), unit)
    gl.activeTexture(gl.TEXTURE0)
  }

  private at(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.places.get(p)
    if (!m) this.places.set(p, (m = new Map()))
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name))
    return m.get(name)!
  }

  private program(vertex: string, fragment: string): WebGLProgram {
    const { gl } = this
    const p = gl.createProgram()!
    for (const [type, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, text)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`The light could not be set up: ${gl.getShaderInfoLog(s)}`)
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`The light could not be set up: ${gl.getProgramInfoLog(p)}`)
    return p
  }
}
