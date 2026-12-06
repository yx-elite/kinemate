import { LOCKUP, markNodes } from "./geometry.ts";
import { markColors } from "./tokens.ts";
import { accessibleName, displayType, Frame, renderNodes, type LogoProps } from "./svg.tsx";

export function Mark({ theme = "dark", size = 32, className, decorative }: LogoProps) {
  return (
    <Frame size={size} decorative={decorative} className={className}>
      {renderNodes(markNodes(markColors[theme]))}
    </Frame>
  );
}

export type LockupProps = Omit<LogoProps, "size"> & { markSize?: number };

export function Lockup({ theme = "dark", markSize = 60, className, decorative }: LockupProps) {
  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: markSize * LOCKUP.gap,
        color: markColors[theme].text,
        ...displayType((markSize * 40) / 60),
      }}
      {...accessibleName("Kinemate", decorative)}
    >
      <Mark theme={theme} size={markSize} decorative />
      kinemate
    </span>
  );
}
