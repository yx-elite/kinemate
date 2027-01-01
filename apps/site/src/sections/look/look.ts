// Four words, one machine. The scroll flies the camera round it, and on the way the next look sweeps over the machine. At the last word a hall opens
// round it, out to the window's edges.
import { $ } from "../../shared/dom.ts";
import { heavy } from "../../shared/heavy.ts";
import { clamp, ease, mix, part } from "../../shared/math.ts";
import { runScene, STAGE } from "../../shared/scene/scene.ts";
import { onRoom } from "../../shared/scroll/follow.ts";
import { moves } from "../../shared/scroll/moves.ts";
import { softly } from "../../shared/softly.ts";
import { runFlight } from "./flight.ts";
import { startTabs } from "./tabs.ts";

/** How large the machine's picture is before the hall opens (look.css lays the shape with the same number). */
const SMALL = 0.86,
  /** How much of the picture each of its soft sides takes, at least and at most, while it is smaller than the window, in hundredths. */
  SIDES = [1.5, 15] as const,
  PLAN = { ways: [1.3, 1.3, 1.45], stays: 0, lands: 0, names: "itself" } as const;

export function startLook(box: HTMLElement) {
  onRoom(() => pinned(box));
  startTabs($(".look-tabs", box));
}
function pinned(box: HTMLElement) {
  const frame = $(".look-frame", box),
    soft = $(".look-soft", frame),
    number = $(".number", box),
    shape = $(".look-shape", box),
    flight = runFlight(frame, shape, (step) => name(step));
  shape.style.setProperty("--small", String(SMALL));
  const to = softly([0], (step) => {
    // The hall opens on the last flight: the picture grows to the window's edges, and the soft ground round it goes. Its sides stay soft until they
    // reach those edges.
    const open = ease(part(step, 2.05, 2.85)),
      scale = mix(SMALL, 1, open);
    frame.style.transform = `scale(${scale.toFixed(4)})`;
    frame.style.setProperty("--sides", `${clamp((1 - scale) * 160, ...SIDES).toFixed(2)}%`);
    frame.toggleAttribute("data-whole", open === 1);
    soft.style.opacity = String(clamp(4 - 4 * open));
    flight.show(step);
  });
  let first = true;
  const name = runScene(box, PLAN, (step, { come, go }) => {
    const gone = part(step, 1.7, 1.98);
    Object.assign(number.style, { opacity: String(1 - gone), visibility: gone === 1 ? "hidden" : "" });
    to([step], first || !come || go === 1);
    first = false;
  });
  // The shape goes with the stage, and the number beside it doesn't. It is drawn smaller, and so is its way.
  const [comes, goes] = STAGE;
  moves(shape, box, comes / SMALL, goes / SMALL);
  heavy(box, { near: () => void flight.load(), far: flight.forget });
}
