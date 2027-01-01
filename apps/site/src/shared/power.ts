// What this computer can do. Nobody needs a strong one to see the page: this decides whether the machine may open in 3D when somebody turns it, whether glass
// bends what is behind it, and whether things move with the mouse.
import { afterLoad } from "./dom.ts";
import { calm } from "./window.ts";

type Power = "strong" | "weak" | "none";
declare global {
  interface Navigator {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  }
}

/** Somebody pays for each megabyte, so nothing big loads by itself. */
export const savesData = () => !!navigator.connection?.saveData;
export const slowLine = () => ["slow-2g", "2g", "3g"].includes(navigator.connection?.effectiveType ?? "");

let found: Power | undefined,
  slow = false;
const heard: (() => void)[] = [];
/** This computer was slow: from now on the pictures stay, and nothing that is only nice to have runs. */
export function wasSlow() {
  if (slow) return;
  slow = true;
  for (const go of heard) go();
}
/** Calls `go` once this computer turned out slow while the page is open. */
export const onWeak = (go: () => void) => void heard.push(go);

/** `?power=weak`, `strong` or `none`: to see each way by hand. */
function asked(): Power | undefined {
  const name = new URLSearchParams(location.search).get("power");
  return name === "strong" || name === "weak" || name === "none" ? name : undefined;
}

/** Watches the first second of the page. A computer that is busy with pictures alone is no place for 3D. */
export function watchPower() {
  if (asked()) return;
  afterLoad(() => {
    const gaps: number[] = [];
    let last = performance.now();
    const next = (now: number) => {
      gaps.push(now - last);
      last = now;
      if (gaps.length < 45) requestAnimationFrame(next);
      else if (gaps.sort((a, b) => a - b)[22] > 30) wasSlow();
    };
    if (!document.hidden) requestAnimationFrame(next);
  }, 300);
}

function draws(options?: WebGLContextAttributes) {
  const made = document.createElement("canvas").getContext("webgl2", options);
  made?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!made;
}
function look(): Power {
  if (!draws()) return "none";
  // A browser that draws 3D on the processor says no to this one.
  if (!draws({ failIfMajorPerformanceCaveat: true })) return "weak";
  const { hardwareConcurrency: cores = 8, deviceMemory = 8 } = navigator;
  return cores < 4 || deviceMemory < 4 || savesData() || slowLine() ? "weak" : "strong";
}
export function power(): Power {
  found ??= asked() ?? look();
  return found === "strong" && (slow || calm) ? "weak" : found;
}
