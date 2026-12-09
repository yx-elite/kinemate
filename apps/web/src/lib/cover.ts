import { coverFamilies, coverMist } from "@kinemate/design";
import { hash } from "./hash";

/** The size a cover is drawn at. Cards are 16:9, and this stays sharp on a 2x screen. */
export const COVER_WIDTH = 720;
export const COVER_HEIGHT = 405;

/** A workspace's cover: four colours and where each one sits. */
export type Cover = { colours: string[]; seed: [number, number] };

/** A small seeded random number source, so the same name always gives the same cover. */
function randomFrom(seed: number) {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One colour family, its three pastels and the mist in a random order, and a random place for each. */
export function coverOf(id: string): Cover {
  const random = randomFrom(hash(id));
  const families = Object.values(coverFamilies);
  const colours: string[] = [...families[Math.floor(random() * families.length)]];
  for (let i = colours.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [colours[i], colours[j]] = [colours[j], colours[i]];
  }
  colours.splice(Math.floor(random() * 4), 0, coverMist);
  return { colours, seed: [random(), random()] };
}

/** Where colour `i` sits at time `t`, from 0 to 1 across and up. The shader uses the same sums. */
function region([sx, sy]: [number, number], i: number, t: number) {
  return {
    x: 0.5 + 0.42 * Math.sin(t * 0.9 * (i + 1) + sx * Math.PI * 2 + i * 1.7),
    y: 0.5 + 0.48 * Math.cos(t * 0.7 * (i + 0.6) + sy * Math.PI * 2 + i * 2.3),
  };
}

/** A plain CSS version of the cover: shown before the shader draws, or if this browser has no WebGL. */
export function coverFallback(cover: Cover) {
  const spots = cover.colours.map((colour, i) => {
    const { x, y } = region(cover.seed, i, 0);
    return `radial-gradient(circle at ${(x * 100).toFixed(1)}% ${((1 - y) * 100).toFixed(1)}%, ${colour}, transparent 70%)`;
  });
  return `${spots.join(", ")}, linear-gradient(${cover.colours[0]}, ${cover.colours[3]})`;
}

// A soft mesh gradient: four colours, each pulling the pixels near it, gently warped, with fine grain.
const FRAGMENT = `precision highp float;
uniform vec2 R;uniform float T;uniform vec2 S;uniform vec3 c0,c1,c2,c3;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
 return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
 vec2 uv=gl_FragCoord.xy/R;float asp=R.x/R.y;float t=T*.06;
 vec2 o=uv*vec2(asp,1.);
 o+=(vec2(fbm(o*1.3+t+S.x*9.),fbm(o*1.3-t+S.y*7.))-.5)*.35;
 vec3 acc=vec3(0);float ws=0.;
 for(int i=0;i<4;i++){float fi=float(i);
  vec2 pt=vec2((.5+.42*sin(t*.9*(fi+1.)+S.x*6.2832+fi*1.7))*asp,.5+.48*cos(t*.7*(fi+.6)+S.y*6.2832+fi*2.3));
  float w=1./(pow(length(o-pt),2.6)+.004);vec3 c=i==0?c0:i==1?c1:i==2?c2:c3;acc+=c*w;ws+=w;}
 vec3 col=mix(acc/ws,vec3(1.),.06);
 col+=(h(gl_FragCoord.xy+fract(T)*61.)-.5)*.035;
 gl_FragColor=vec4(col,1.);
}`;

type Painter = { gl: WebGLRenderingContext; at: (name: string) => WebGLUniformLocation | null };
let painter: Painter | null | undefined;

/** One WebGL context for every cover, made the first time one is drawn. Browsers allow only a few. */
function getPainter(): Painter | null {
  if (painter && !painter.gl.isContextLost()) return painter;
  const canvas = document.createElement("canvas");
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: false });
  if (!gl) return (painter = null);
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}"],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return (painter = null);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  // One triangle that covers the whole canvas.
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, COVER_WIDTH, COVER_HEIGHT);
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform2f(at("R"), COVER_WIDTH, COVER_HEIGHT);
  return (painter = { gl, at });
}

const rgb = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);

/** Draws a cover at time `t` (seconds of motion) onto a card's canvas. False when there is no WebGL. */
export function drawCover(target: CanvasRenderingContext2D, cover: Cover, t: number) {
  const p = getPainter();
  if (!p) return false;
  p.gl.uniform1f(p.at("T"), t);
  p.gl.uniform2f(p.at("S"), ...cover.seed);
  cover.colours.forEach((colour, i) => p.gl.uniform3fv(p.at(`c${i}`), rgb(colour)));
  p.gl.drawArrays(p.gl.TRIANGLES, 0, 3);
  target.drawImage(p.gl.canvas, 0, 0);
  return true;
}
