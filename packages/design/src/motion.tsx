import { gridLines, LOCKUP, markNodes, markParts } from "./geometry.ts";
import type { LockupProps } from "./logo.tsx";
import { captionColor, markColors } from "./tokens.ts";
import { accessibleName, displayFamily, displayType, Frame, kmVars, renderNodes, type LogoProps } from "./svg.tsx";

export function Loader({ theme = "dark", size = 48, className, decorative }: LogoProps) {
  const parts = markParts(markColors[theme]);
  return (
    <Frame size={size} label="Loading" decorative={decorative} className={className}>
      <g className="km-loader-curve">{renderNodes(parts.curve)}</g>
      {renderNodes(parts.startKey)}
      <g className="km-loader-key">{renderNodes(parts.endKey)}</g>
      {renderNodes(parts.curve, { pathLength: 100, className: "km-comet" })}
    </Frame>
  );
}

export function Intro({ theme = "dark", size = 120, className, decorative }: LogoProps) {
  const colors = markColors[theme];
  const parts = markParts(colors);
  return (
    <Frame size={size} decorative={decorative} className={className}>
      {renderNodes(gridLines(colors, 1).flat())}
      {renderNodes(parts.handles)}
      {renderNodes(parts.curve, { pathLength: 100, className: "km-intro-draw" })}
      {renderNodes(parts.startKey)}
      {renderNodes(parts.endKey)}
    </Frame>
  );
}

export function Idle({ theme = "dark", size = 120, className, decorative }: LogoProps) {
  const colors = markColors[theme];
  return (
    <Frame size={size} decorative={decorative} className={className}>
      {gridLines(colors, 1).map((pair, step) => (
        <g key={step}>
          {renderNodes(pair, { pathLength: 100, className: "km-idle-grid", style: kmVars({ "--km-step": step }) })}
        </g>
      ))}
      {renderNodes(markNodes(colors))}
    </Frame>
  );
}

const WORD = [..."kinemate"];

/** `bare` leaves out the card (its colour and padding), so the moment plays on the page's own colour. */
export type BrandMomentProps = LockupProps & { bare?: boolean };

export function BrandMoment({ theme = "dark", markSize = 60, className, decorative, bare }: BrandMomentProps) {
  const colors = markColors[theme];
  const parts = markParts(colors);
  return (
    <div
      className={className}
      style={{
        ...kmVars({ "--km-size": `${markSize}px` }),
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: colors.text,
        ...(!bare && { padding: markSize / 2, overflow: "hidden", background: colors.background }),
      }}
      {...accessibleName("Kinemate", decorative)}
    >
      <div className="km-brand-mark" style={{ display: "flex" }}>
        <Frame size={markSize} decorative>
          <g className="km-brand-grid">{renderNodes(gridLines(colors, 1.4).flat())}</g>
          {renderNodes(parts.handles)}
          {renderNodes(parts.curve, { pathLength: 100, className: "km-brand-draw" })}
          {renderNodes(parts.startKey)}
          <g className="km-brand-key">{renderNodes(parts.endKey)}</g>
        </Frame>
      </div>
      <span className="km-brand-word" style={{ ...displayType(markSize * LOCKUP.fontSize), lineHeight: 1.15 }}>
        {WORD.map((letter, i) => (
          <span key={i} className="km-brand-letter" style={kmVars({ "--km-step": i - (WORD.length - 1) })}>
            {letter}
          </span>
        ))}
      </span>
    </div>
  );
}

const EXPLAINER_ROWS = [
  { y: 38, label: "linear", tone: "curve", className: "km-explain-linear" },
  { y: 70, label: "ease", tone: "accent", className: "km-explain-ease" },
] as const;

const TRAIL = [
  { step: 2, opacity: 0.15 },
  { step: 1, opacity: 0.35 },
  { step: 0, opacity: 1 },
];

function diamond(x: number, y: number): string {
  return `M${x} ${y - 3} L${x + 3} ${y} L${x} ${y + 3} L${x - 3} ${y} Z`;
}

export function Explainer({ theme = "dark", size = 200, className, decorative }: LogoProps) {
  const colors = markColors[theme];
  return (
    <Frame size={size} label="Linear and ease timing compared" decorative={decorative} className={className}>
      {EXPLAINER_ROWS.map((row) => (
        <g key={row.label}>
          <line x1={14} y1={row.y} x2={86} y2={row.y} stroke={colors.curve} strokeWidth={1} opacity={0.25} />
          <path d={diamond(14, row.y)} fill={colors.curve} opacity={0.5} />
          <path d={diamond(86, row.y)} fill={colors.curve} opacity={0.5} />
          <text x={10} y={row.y - 8} fill={captionColor} fontSize={5} style={{ fontFamily: displayFamily }}>
            {row.label}
          </text>
          {TRAIL.map(({ step, opacity }) => (
            <circle
              key={step}
              className={row.className}
              style={kmVars({ "--km-step": step })}
              cx={14}
              cy={row.y}
              r={3.2}
              fill={colors[row.tone]}
              opacity={opacity}
            />
          ))}
        </g>
      ))}
    </Frame>
  );
}
