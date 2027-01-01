// The small picture on a card of the menu: a photo of the thing, or a drawing where there is nothing to photograph.
import type { ReactNode } from "react";
import { AiMarks } from "../../shared/ai-marks.tsx";
import { FileIcon, TalkIcon } from "../../shared/icons.tsx";
import { LookPicture, Picture } from "../../shared/look/picture.tsx";
import "./picture.css";

const SMALL = { width: 480, height: 320 },
  WIDE = { width: 960, height: 560 };
const photo = (name: string, size = SMALL) => <LookPicture name={`menu/${name}`} {...size} />;

/** Balls in the colours of six materials (picture.css). */
const Balls = () => (
  <span className="menu-balls">
    {["steel", "yellow", "black", "orange", "glass", "blue"].map((material) => (
      <i key={material} data-of={material} />
    ))}
  </span>
);
const photos: Record<string, ReactNode> = {
  motion: photo("motion", WIDE),
  looks: photo("looks"),
  compare: photo("compare"),
  share: <Picture name="menu/share" {...SMALL} />,
  machines: (
    <span className="menu-three">
      {["cell", "rotary", "amr"].map((machine) => (
        <span key={machine}>{photo(machine)}</span>
      ))}
    </span>
  ),
  motions: photo("motions"),
  drawings: photo("drawings"),
  guides: photo("guides", WIDE),
};
const drawings: Record<string, ReactNode> = {
  materials: <Balls />,
  ai: (
    <span className="menu-marks">
      <AiMarks />
    </span>
  ),
  talk: <TalkIcon />,
  file: <FileIcon />,
};
export const MenuPicture = ({ of }: { of: string }) => <span className={`menu-picture framed${of in drawings ? " menu-drawn" : ""}`}>{photos[of] ?? drawings[of]}</span>;
