// What the two places that draw with the graphics chip share: one triangle over the whole canvas, and a program that colours each of its points.

const WHOLE = "#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

/** Makes the program for `colours` and takes it into use, or says nothing when this computer can't. */
export function wholeCanvas(gl: WebGL2RenderingContext, colours: string) {
  const program = gl.createProgram();
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, WHOLE],
    [gl.FRAGMENT_SHADER, colours],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("This can’t be drawn here.", ...gl.getAttachedShaders(program)!.map((one) => gl.getShaderInfoLog(one)));
    return;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  return {
    place: (name: string) => gl.getUniformLocation(program, name),
    draw: () => gl.drawArrays(gl.TRIANGLES, 0, 3),
  };
}
