/**
 * Says whether what was sent to be drawn is drawn by now. It only asks: waiting for it would hold the page still,
 * and for longer while another 3D view draws at the same time.
 */
export function createFence(gl: WebGL2RenderingContext) {
  let fence: WebGLSync | null = null;
  return {
    /** Everything sent until now counts, in place of what counted before. */
    set() {
      gl.deleteSync(fence);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    /** Whether some of it is still being drawn. */
    get waits(): boolean {
      if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED) return true;
      gl.deleteSync(fence);
      fence = null;
      return false;
    },
  };
}
