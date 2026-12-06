import { createElement, type CSSProperties, type ReactNode, type SVGProps } from "react";
import { VIEWBOX, type SvgNode } from "./geometry.ts";
import { displayFont, type MarkTheme } from "./tokens.ts";

export type LogoProps = {
  theme?: MarkTheme;
  size?: number;
  className?: string;
  decorative?: boolean;
};

export function accessibleName(label: string, decorative = false) {
  return decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label };
}

export function renderNodes(nodes: SvgNode[], extra: SVGProps<SVGElement> = {}): ReactNode[] {
  return nodes.map((node, index) =>
    createElement(node.tag, { key: index, ...node.attrs, ...extra }, node.children && renderNodes(node.children)),
  );
}

export function kmVars(vars: Record<`--km-${string}`, string | number>): CSSProperties {
  return vars;
}

export const displayFamily = `var(${displayFont.cssVar}, ${displayFont.family}, sans-serif)`;

export function displayType(fontSize: number): CSSProperties {
  return { fontFamily: displayFamily, fontWeight: displayFont.weight, letterSpacing: displayFont.tracking, fontSize };
}

type FrameProps = {
  size: number;
  label?: string;
  decorative?: boolean;
  className?: string;
  children: ReactNode;
};

export function Frame({ size, label = "Kinemate", decorative, className, children }: FrameProps) {
  return (
    <svg
      viewBox={VIEWBOX}
      width={size}
      height={size}
      overflow="visible"
      className={className}
      {...accessibleName(label, decorative)}
    >
      {children}
    </svg>
  );
}
