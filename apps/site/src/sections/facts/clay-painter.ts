// Draws one picture of a clay film with its clear ground. A film is grey and holds three pictures, one under the other: how light each point is, how much of
// the page it covers, and where it is live. They are put together in the size they are shown at and not scaled, so they are sharp on every screen.
import { h } from "../../shared/dom.ts";
import { wholeCanvas } from "../../shared/webgl.ts";

/** The clay, and the live part. What is live in light mode is graphite, and already drawn so. */
const CLAY = [0.985, 0.995, 1.015],
  LIVE = [0.823, 1, 0.1];
const COLOURS = `#version 300 es
precision highp float;uniform sampler2D film;uniform vec2 size;uniform vec3 clay;uniform vec3 live;out vec4 ink;
float at(ivec2 p,int k){return texelFetch(film,p+ivec2(0,k*int(size.y)),0).r;}
void main(){ivec2 p=ivec2(int(gl_FragCoord.x),int(size.y)-1-int(gl_FragCoord.y));
float a=clamp((at(p,1)-.012)/.98,0.,1.);float g=clamp(at(p,0),0.,1.);float l=clamp((at(p,2)-.02)/max(a,.05),0.,1.);
ink=vec4(min(vec3(a),g*mix(clay,live,l)),a);}`;

type Paint = (film: HTMLVideoElement, to: CanvasRenderingContext2D) => void;
/** One for all three machines. None where this computer can't draw it: the pictures then stay. */
export function clayPainter(): Paint | undefined {
  const canvas = h("canvas"),
    gl = canvas.getContext("webgl2", { antialias: false }),
    program = gl && wholeCanvas(gl, COLOURS);
  if (!program) return;
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  gl.uniform3fv(program.place("clay"), CLAY);
  gl.uniform3fv(program.place("live"), LIVE);
  const size = program.place("size");
  return (film, to) => {
    const { width, height } = to.canvas;
    if (gl.isContextLost() || film.readyState < 2) return;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    gl.uniform2f(size, width, height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, film);
    program.draw();
    to.clearRect(0, 0, width, height);
    to.drawImage(canvas, 0, 0);
  };
}
