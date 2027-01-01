// The desk while one comes nearer (zoom.ts). A browser draws a picture once at some size and then stretches it, so a thin cable got soft and had stairs.
// Here the desk is drawn anew for each moment, from a picture with twice the points round the laptop and its cable. It takes the place of the desk as
// the zoom begins, and gives it back at the end. Without WebGL the desk's own pictures are stretched.
import { frame, h } from "../../shared/dom.ts";
import { blobOf } from "../../shared/files.ts";
import type { Look } from "../../shared/look/look.ts";
import { lookNow, onLook } from "../../shared/look/theme.ts";
import { stands } from "../../shared/scroll/follow.ts";
import { wholeCanvas } from "../../shared/webgl.ts";
import { image, media } from "../../site.ts";
import { SHARP_BOX, WIDE } from "./layout.ts";

const { width: W, height: H } = WIDE,
  /** The mat and the small things on it are wider and higher than the desk's own picture (desk.css). */
  LAYER = [0, 0, W * 1.08, H * 1.06];
/** The layers, from the lowest up: each one's place in the points of the desk's picture, and its file. */
const LAYERS: { box: number[]; file: (look: Look) => string }[] = [
  { box: LAYER, file: (look) => image(`hero/mat-wide-${look}.webp`) },
  { box: LAYER, file: (look) => image(`hero/things-${look}.webp`) },
  { box: [0, 0, W, H], file: (look) => media(`hero/desk-wide-${look}-2880.avif`) },
  { box: SHARP_BOX, file: (look) => media(`hero/desk-sharp-${look}.avif`) },
];
/** The widest of the files: a graphics chip that can't hold it can't do this. */
const WIDEST_FILE = 4200;
/** A large picture goes to the graphics chip in strips of this many points, one to a frame and none while the page moves. So nothing on the page stops for it.
    Until all are there, the desk's own pictures are stretched. */
const STRIP = 768 * 1024;

const COLOURS = `#version 300 es
precision highp float;
uniform mat3 back;uniform float high;uniform vec4 box[4];
uniform sampler2D t0,t1,t2,t3;out vec4 c;
vec4 take(sampler2D t,vec4 b,vec2 p){vec2 u=(p-b.xy)/b.zw;vec2 e=step(vec2(0.),u)*step(u,vec2(1.));return texture(t,clamp(u,0.,1.),-.35)*e.x*e.y;}
vec4 over(vec4 a,vec4 b){return a+b*(1.-a.a);}
void main(){vec3 q=back*vec3(gl_FragCoord.x,high-gl_FragCoord.y,1.);vec2 p=q.xy/q.z;
vec4 b=over(take(t1,box[1],p),take(t0,box[0],p));
vec2 e=min(p-box[3].xy,box[3].xy+box[3].zw-p);float k=smoothstep(2.,60.,min(e.x,e.y));
c=over(mix(take(t2,box[2],p),take(t3,box[3],p),k),b);}`;

/** The way back of the picture's plane: from a point of the window to a point of the picture, as the graphics chip wants it. */
function wayBack({ m11, m21, m41, m12, m22, m42, m14, m24, m44 }: DOMMatrix, ratio: number) {
  const [a, b, c, d, e, f, g, i, j] = [...[m11, m21, m41, m12, m22, m42].map((one) => one * ratio), m14, m24, m44],
    all = [e * j - f * i, f * g - d * j, d * i - e * g, c * i - b * j, a * j - c * g, b * g - a * i, b * f - c * e, c * d - a * f, a * e - b * d],
    largest = Math.max(...all.map(Math.abs)) * (Math.sign(all[8]) || 1);
  return all.map((one) => one / largest);
}

/** Loads the pictures of a look into textures, each once. */
function texturesOf(gl: WebGL2RenderingContext) {
  const comes = new Map<string, Promise<void>>(),
    there = new Map<string, WebGLTexture>(),
    /** A place for the one that is being filled, beside those that are drawn. */
    SPARE = gl.TEXTURE0 + LAYERS.length,
    smooth = gl.getExtension("EXT_texture_filter_anisotropic");
  async function fill(file: string) {
    const blob = await blobOf(file);
    await stands();
    const picture = await createImageBitmap(blob, { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" }),
      { width, height } = picture,
      texture = gl.createTexture(),
      strip = Math.ceil(STRIP / width),
      bind = () => {
        gl.activeTexture(SPARE);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      };
    bind();
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.RGBA8, width, height);
    for (let y = 0; y < height; y += strip) {
      await frame();
      await stands();
      if (gl.isContextLost()) throw new Error("The view is gone.");
      bind();
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, Math.min(strip, height - y), gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
    await stands();
    bind();
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
    if (smooth) gl.texParameteri(gl.TEXTURE_2D, smooth.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    picture.close();
    there.set(file, texture);
  }
  const load = (file: string) => {
    const old = comes.get(file);
    if (old) return old;
    const made = fill(file);
    comes.set(file, made);
    made.catch(() => comes.delete(file));
    return made;
  };
  return {
    async load(look: Look) {
      for (const { file } of LAYERS) await load(file(look));
    },
    ready: (look: Look) => !gl.isContextLost() && LAYERS.every(({ file }) => there.has(file(look))),
    bind(look: Look) {
      LAYERS.forEach(({ file }, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, there.get(file(look))!);
      });
    },
  };
}

export function sharpDesk(pin: HTMLElement, before: HTMLElement) {
  const canvas = h("canvas", { class: "desk-sharp", "aria-hidden": "true" }),
    gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < WIDEST_FILE) return;
  const program = wholeCanvas(gl, COLOURS);
  if (!program) return;
  const textures = texturesOf(gl),
    [back, high] = ["back", "high"].map(program.place);
  LAYERS.forEach((_, i) => gl.uniform1i(program.place(`t${i}`), i));
  gl.uniform4fv(
    program.place("box"),
    LAYERS.flatMap(({ box }) => box),
  );
  let shown = false,
    way = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  before.before(canvas);

  function draw() {
    const ratio = Math.min(devicePixelRatio, 2),
      [width, height] = [pin.clientWidth, pin.clientHeight].map((size) => Math.round(size * ratio));
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl!.viewport(0, 0, width, height);
    textures.bind(lookNow());
    gl!.uniformMatrix3fv(back, false, way);
    gl!.uniform1f(high, height);
    program!.draw();
  }
  async function load(look = lookNow()) {
    try {
      await textures.load(look);
      // The first picture of a program takes long, so one is drawn while nobody sees it.
      if (!shown && textures.ready(lookNow())) draw();
    } catch (error) {
      console.warn("The sharp desk did not load.", error);
    }
  }
  function hide() {
    shown = false;
    pin.removeAttribute("data-sharp");
  }
  canvas.addEventListener("webglcontextlost", hide);
  onLook(async (next) => {
    if (shown) await load(next);
    return () => {
      // Nobody sees it, so it loads only now.
      if (!shown) return void load();
      if (textures.ready(next)) draw();
      else hide();
    };
  });
  void load();
  return {
    canvas,
    hide,
    isShown: () => shown,
    /** Draws the desk under `matrix`, a transform of its picture, which stands at `left` and `top` and is shown `scale` times its size. */
    show(matrix: DOMMatrix, left: number, top: number, scale: number) {
      if (!textures.ready(lookNow())) return void load();
      way = wayBack(new DOMMatrix().translate(left, top).multiply(matrix).scale(scale), Math.min(devicePixelRatio, 2));
      shown = true;
      draw();
      pin.toggleAttribute("data-sharp", true);
    },
  };
}
