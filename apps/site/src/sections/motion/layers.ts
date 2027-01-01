// The pictures of the machine, over one another. The one of now is on top, so a part goes from its colour to its own material.
import { $, $$, frame } from "../../shared/dom.ts";
import { ROWS } from "./cycle.ts";

export function runLayers(machine: HTMLElement) {
  const parts = ROWS.map(({ id }) => ["colour", "own"].map((kind) => $(`[data-part="${id}"][data-kind="${kind}"]`, machine))),
    [middle, start] = ["middle", "start"].map((name) => $(`[data-layer="${name}"]`, machine));
  /** What is out of sight: the grey machine, that and its parts, or all. */
  const cover = (what?: "grey" | "parts" | "all") => (what ? machine.setAttribute("data-covered", what) : machine.removeAttribute("data-covered"));
  return {
    found(found: number, approved: number) {
      parts.forEach(([colour, own], i) => {
        colour.toggleAttribute("data-on", i < found);
        own.toggleAttribute("data-on", i < approved);
      });
      middle.toggleAttribute("data-on", approved === ROWS.length);
    },
    /** The picture of the first moment, which covers all others. `soft` lets it fade. */
    start(on: boolean, soft = true) {
      start.style.transition = soft ? "" : "none";
      start.toggleAttribute("data-on", on);
    },
    /** The picture of the first moment covers all others, or no longer. Covered ones go out of sight, so Safari has one large picture to unpack when the
        section comes back, not three. */
    cover: (all: boolean) => cover(all ? "all" : undefined),
    /** They come back one after the other: in one go Safari needs four pictures of the screen to unpack them. */
    async uncover() {
      if (!machine.hasAttribute("data-covered")) return;
      for (const still of ["parts", "grey"] as const) {
        cover(still);
        await frame();
        await frame();
      }
      cover();
    },
    clips: () => $$<HTMLVideoElement>(".clip", machine),
  };
}
