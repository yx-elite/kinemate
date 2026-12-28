import type { Playback } from "@kinemate/schema";
import { type backdropOf, ModelPreview } from "@kinemate/viewer";
import type { ComponentProps } from "react";

type Props = Pick<ComponentProps<typeof ModelPreview>, "ref" | "src" | "label" | "onState" | "onDrawn" | "onMiddles" | "gone" | "coveredBottom" | "className" | "style"> & { playback: Playback; backdrop: ReturnType<typeof backdropOf> };

/** The machine as `playback` says it stands, moves and looks: on the customer's page and in the video alike. */
export const PlaybackView = ({ playback: { placement, light, quality, materials, grid, hidden, motion }, backdrop, ...view }: Props) => (
  <ModelPreview
    dark={backdrop.dark}
    backdrop={backdrop.scene}
    floor={backdrop.floor}
    factory={backdrop.factory}
    paper={backdrop.paper}
    placement={placement}
    light={light}
    quality={quality}
    materials={materials}
    grid={grid}
    hidden={hidden}
    motion={motion}
    {...view}
  />
);
