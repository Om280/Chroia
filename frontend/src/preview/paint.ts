import { hexToOklab, hexToRgb } from '@/lib/color'
import { locate, ramp, type Gradient } from './gradient'

/* Mesh: every pixel is a distance-weighted mix of the points in OKLab. Averaging opposite hues would go grey,
   so chroma is averaged on its own and partly given back. The slow warp stops the points reading as discs. */
const MAX = 16
const FRAG = `precision highp float;
uniform vec2 size; uniform int count; uniform vec2 at[${MAX}]; uniform vec3 lab[${MAX}]; uniform float soft; uniform float warp;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 uv=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/size;
  vec2 k=vec2(size.x/size.y,1.); k/=sqrt(k.x);
  vec2 p=uv*k;
  for(int i=0;i<3;i++){ float f=float(i)*1.7+1.9; p+=warp*.085*vec2(sin(p.y*f*2.1+f*1.3),cos(p.x*f*1.9+f*2.1)); }
  vec3 sum=vec3(0.); float c=0., w=0.;
  for(int i=0;i<${MAX};i++){ if(i>=count) break;
    vec2 d=p-at[i]*k; float g=pow(dot(d,d)+.006,-mix(2.6,1.05,soft));
    sum+=lab[i]*g; c+=length(lab[i].yz)*g; w+=g; }
  sum/=w; c/=w; float m=length(sum.yz);
  sum.yz*=mix(1.,min(c/max(m,.0001),2.2),.55);
  float L=sum.x+.3963377774*sum.y+.2158037573*sum.z, M=sum.x-.1055613458*sum.y-.0638541728*sum.z, S=sum.x-.0894841775*sum.y-1.291485548*sum.z;
  L=L*L*L; M=M*M*M; S=S*S*S;
  vec3 rgb=clamp(vec3(4.0767416621*L-3.3077115913*M+.2309699292*S,-1.2684380046*L+2.6097574011*M-.3413193965*S,-.0041960863*L-.7034186147*M+1.707614701*S),0.,1.);
  rgb=mix(rgb*12.92,1.055*pow(rgb,vec3(1./2.4))-.055,step(.0031308,rgb));
  gl_FragColor=vec4(rgb+(hash(gl_FragCoord.xy)-.5)/255.,1.);
}`
interface Program { gl: WebGLRenderingContext; loc: (n: string) => WebGLUniformLocation | null }
const programs = new WeakMap<HTMLCanvasElement, Program>()
function program(canvas: HTMLCanvasElement): Program | null {
  const found = programs.get(canvas)
  if (found && !found.gl.isContextLost()) return found
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false })
  if (!gl || gl.isContextLost()) return null
  const p = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }'], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(p, s)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null
  gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(gl.getAttribLocation(p, 'p'), 2, gl.FLOAT, false, 0, 0)
  const made = { gl, loc: (n: string) => gl.getUniformLocation(p, n) }
  programs.set(canvas, made)
  return made
}
/** Draws the mesh at the canvas's own size. False when WebGL is not available. */
export function paintMesh(canvas: HTMLCanvasElement, g: Gradient): boolean {
  const made = program(canvas)
  if (!made) return false
  const { gl, loc } = made
  const pts = g.points.slice(0, MAX)
  gl.viewport(0, 0, canvas.width, canvas.height)
  gl.uniform2f(loc('size'), canvas.width, canvas.height)
  gl.uniform1i(loc('count'), pts.length)
  gl.uniform2fv(loc('at'), new Float32Array(Array.from({ length: MAX * 2 }, (_, i) => { const p = pts[i >> 1]; return p ? (i % 2 ? p.y : p.x) / 100 : 0 })))
  gl.uniform3fv(loc('lab'), new Float32Array(Array.from({ length: MAX }, (_, i) => (pts[i] ? hexToOklab(pts[i]!.hex) : [0, 0, 0])).flat()))
  gl.uniform1f(loc('soft'), g.soft / 100)
  gl.uniform1f(loc('warp'), g.warp / 100)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  return true
}

/** Renders at full size off screen. Throws a plain sentence when the browser cannot. */
export async function toPng(g: Gradient, w: number, h: number): Promise<Blob> {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser could not make the picture. Try a smaller size.')
  const grain = g.grain * 0.55
  if (g.kind === 'mesh') {
    const source = Object.assign(document.createElement('canvas'), { width: w, height: h })
    if (!paintMesh(source, g)) throw new Error('Mesh pictures need WebGL, which is switched off in this browser.')
    ctx.drawImage(source, 0, 0)
    programs.get(source)?.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  if (g.kind !== 'mesh' || grain) {
    const lut = g.kind === 'mesh' ? null : Float32Array.from(ramp(g, 2048).flatMap(hexToRgb))
    // Rows in bands, so a large export does not need one enormous buffer.
    for (let top = 0; top < h; top += 256) {
      const rows = Math.min(256, h - top)
      const img = lut ? ctx.createImageData(w, rows) : ctx.getImageData(0, top, w, rows)
      const d = img.data
      for (let y = 0, i = 0; y < rows; y++)
        for (let x = 0; x < w; x++, i += 4) {
          const n = (Math.random() + Math.random() - 1) * grain + Math.random() - 0.5
          if (lut) {
            const t = Math.round(Math.max(0, Math.min(1, locate(g, x + 0.5, top + y + 0.5, w, h))) * 2047) * 3
            d[i] = lut[t]! + n
            d[i + 1] = lut[t + 1]! + n
            d[i + 2] = lut[t + 2]! + n
            d[i + 3] = 255
          } else {
            d[i] = d[i]! + n
            d[i + 1] = d[i + 1]! + n
            d[i + 2] = d[i + 2]! + n
          }
        }
      ctx.putImageData(img, 0, top)
      await new Promise((r) => setTimeout(r))
    }
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (!blob) throw new Error('This browser could not make the picture. Try a smaller size.')
  return blob
}
