import { providerColours } from "@kinemate/design";
import type { ProviderKind } from "@kinemate/schema";
import { cn } from "cn";
import { type ReactNode, useId } from "react";
import { idOf, type ProviderId } from "@/components/provider/providers";

/**
 * An AI's mark on a 24 px square. `path` is the mark in one colour, drawn in the text colour: for an AI
 * whose logo has no colours (Codex uses OpenAI's, and OpenCode), and for the sidebar, whose icons have no
 * colour. `Art`, when the logo has colours, draws its own parts in the AI's brand colours
 * (`providerColours` in `@kinemate/design`). `turn` is how far it turns when you point at its button.
 */
type Mark = { turn: number; path: string; Art?: () => ReactNode };

const { gemini, antigravity } = providerColours;
const CLAUDE = "m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z";
const GEMINI = "M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z";
const ANTIGRAVITY = "M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z";

/**
 * Antigravity's soft patches of colour: each a shape, its colour, its blur and the box the blur may
 * fill. The green patch is drawn twice, as in the logo itself, which makes it stronger.
 */
const PATCHES: [d: string, fill: keyof typeof antigravity, blur: number, box: [number, number, number, number]][] = [
  ["M-1.018-3.992c-.408 3.591 2.686 6.89 6.91 7.37 4.225.48 7.98-2.043 8.387-5.633.408-3.59-2.686-6.89-6.91-7.37-4.225-.479-7.98 2.043-8.387 5.633z", "yellow", 1.117, [-3.288, -11.917, 19.838, 17.587]],
  ["M15.269 7.747c1.058 4.557 5.691 7.374 10.348 6.293 4.657-1.082 7.575-5.653 6.516-10.21-1.058-4.556-5.691-7.374-10.348-6.292-4.657 1.082-7.575 5.653-6.516 10.21z", "red", 5.4, [4.251, -13.493, 38.9, 38.565]],
  ["M-12.443 10.804c1.338 4.703 7.36 7.11 13.453 5.378 6.092-1.733 9.947-6.95 8.61-11.652C8.282-.173 2.26-2.58-3.833-.848-9.925.884-13.78 6.1-12.443 10.804z", "green", 4.591, [-21.889, -10.592, 40.955, 36.517]],
  ["M-12.443 10.804c1.338 4.703 7.36 7.11 13.453 5.378 6.092-1.733 9.947-6.95 8.61-11.652C8.282-.173 2.26-2.58-3.833-.848-9.925.884-13.78 6.1-12.443 10.804z", "green", 4.591, [-21.889, -10.592, 40.955, 36.517]],
  ["M-7.608 14.703c3.352 3.424 9.126 3.208 12.896-.483 3.77-3.69 4.108-9.459.756-12.883C2.69-2.087-3.083-1.871-6.853 1.82c-3.77 3.69-4.108 9.458-.755 12.883z", "green", 4.591, [-19.099, -10.278, 36.632, 36.595]],
  ["M9.932 27.617c1.04 4.482 5.384 7.303 9.7 6.3 4.316-1.002 6.971-5.448 5.93-9.93-1.04-4.483-5.384-7.304-9.7-6.301-4.316 1.002-6.971 5.448-5.93 9.93z", "blue", 4.363, [0.981, 8.758, 33.533, 34.087]],
  ["M2.572-8.185C.392-3.329 2.778 2.472 7.9 4.771c5.122 2.3 11.042.227 13.222-4.63 2.18-4.855-.205-10.656-5.327-12.955-5.122-2.3-11.042-.227-13.222 4.63z", "amber", 3.954, [-6.143, -21.659, 35.978, 35.276]],
  ["M-3.267 38.686c-5.277-2.072 3.742-19.117 5.984-24.83 2.243-5.712 8.34-8.664 13.616-6.592 5.278 2.071 11.533 13.482 9.29 19.195-2.242 5.713-23.613 14.298-28.89 12.227z", "blue", 3.531, [-11.96, -0.46, 45.114, 46.523]],
  ["M28.71 17.471c-1.413 1.649-5.1.808-8.236-1.878-3.135-2.687-4.531-6.201-3.118-7.85 1.412-1.649 5.1-.808 8.235 1.878s4.532 6.2 3.119 7.85z", "sky", 3.159, [10.485, 0.58, 25.094, 24.054]],
  ["M18.163 9.077c5.81 3.93 12.502 4.19 14.946.577 2.443-3.612-.287-9.727-6.098-13.658-5.81-3.931-12.502-4.19-14.946-.577-2.443 3.612.287 9.727 6.098 13.658z", "red", 2.669, [5.833, -12.467, 33.508, 30.007]],
  ["M-.915 2.684c-1.44 3.473-.97 6.967 1.05 7.804 2.02.837 4.824-1.3 6.264-4.772 1.44-3.473.97-6.967-1.05-7.804-2.02-.837-4.824 1.3-6.264 4.772z", "lemon", 3.303, [-8.355, -8.876, 22.194, 26.151]],
];

/**
 * Antigravity's colour mark as a picture of its own, made once. The browser blurs its patches once and
 * shows that picture in every mark on the page, instead of blurring eleven patches again in each.
 */
const ANTIGRAVITY_ART = `data:image/svg+xml,${encodeURIComponent(
  [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs>`,
    `<mask id="shape" maskUnits="userSpaceOnUse" x="0" y="1" width="24" height="23"><path d="${ANTIGRAVITY}" fill="white"/></mask>`,
    ...PATCHES.map(([, , blur, [x, y, width, height]], at) => `<filter id="blur${at}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB" x="${x}" y="${y}" width="${width}" height="${height}"><feGaussianBlur stdDeviation="${blur}"/></filter>`),
    `</defs><g mask="url(#shape)">`,
    ...PATCHES.map(([d, fill], at) => `<path d="${d}" fill="${antigravity[fill]}" filter="url(#blur${at})"/>`),
    `</g></svg>`,
  ].join(""),
)}`;

// The browser decodes the picture once as the page loads, so the first mark that shows it never stays blank for a moment.
if (typeof Image !== "undefined") void Object.assign(new Image(), { src: ANTIGRAVITY_ART }).decode().catch(() => undefined);

/** A gradient from `colour` at its start to nothing at `fade`, along the line from (x1, y1) to (x2, y2). */
function Fade({ id, colour, line: [x1, y1, x2, y2], fade = 1 }: { id: string; colour: string; line: [number, number, number, number]; fade?: number }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
      <stop stopColor={colour} />
      <stop offset={fade} stopColor={colour} stopOpacity={0} />
    </linearGradient>
  );
}

/** Gemini's star, its blue under three fading colours. Its gradients' ids are unique to each drawing, so several marks on one page never mix. */
function GeminiArt() {
  // useId gives letters such as "«r1»"; ids in `url(#...)` keep to plain ones.
  const id = `mark${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <>
      <defs>
        <Fade id={`${id}-green`} colour={gemini.green} line={[7, 15.5, 11, 12]} />
        <Fade id={`${id}-red`} colour={gemini.red} line={[8, 5.5, 11.5, 11]} />
        <Fade id={`${id}-yellow`} colour={gemini.yellow} line={[3.5, 13.5, 17.5, 12]} fade={0.46} />
      </defs>
      <path d={GEMINI} fill={gemini.blue} />
      {["green", "red", "yellow"].map((part) => (
        <path key={part} d={GEMINI} fill={`url(#${id}-${part})`} />
      ))}
    </>
  );
}

/**
 * Every AI's mark. Codex and OpenCode come from Simple Icons (CC0; each mark belongs to its maker), as
 * mono paths. Claude Code's spark is Simple Icons' path, in Claude's orange. Gemini CLI's and
 * Antigravity's colour marks come from Lobe Icons (`@lobehub/icons-static-svg` 1.107.0,
 * `icons/gemini-color.svg` and `icons/antigravity-color.svg`, MIT: see NOTICE).
 */
const MARKS: Record<ProviderId, Mark> = {
  "claude-code": { turn: 45, path: CLAUDE, Art: () => <path d={CLAUDE} fill={providerColours.claude} /> },
  codex: { turn: 60, path: "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" },
  antigravity: {
    turn: 0,
    path: ANTIGRAVITY,
    Art: () => <image href={ANTIGRAVITY_ART} width={24} height={24} />,
  },
  "gemini-cli": {
    turn: 90,
    path: GEMINI,
    Art: GeminiArt,
  },
  opencode: { turn: 0, path: "M22 24H2V0h20zM17 4.8H7v14.4h10z" },
};

/** The mark of the AI a way to the AI belongs to: an API key is Claude Code's. */
export const markOf = (kind: ProviderKind) => MARKS[idOf(kind)];

/**
 * What goes inside the mark's 24 px `<svg>`: the colour mark's own parts, or the one path in the text
 * colour for a mark with no colours, or when `mono` asks for it. Put `markColour(mono)` last on the svg.
 */
export function MarkArt({ kind, mono = false }: { kind: ProviderKind; mono?: boolean }) {
  const { path, Art } = markOf(kind);
  return Art && !mono ? <Art /> : <path d={path} />;
}

/**
 * The classes a mark's `<svg>` ends with. A logo with no colours takes the full text colour, never a
 * muted one, whether the AI is ready or not. A `mono` mark, in the sidebar, takes the colour
 * around it, like the other icons there.
 */
export const markColour = (mono = false) => (mono ? "fill-current" : "fill-current text-foreground");

/**
 * An AI's mark, as small as an icon, beside its name, so screen readers skip it. It shows in the AI's
 * own brand colours (or the full text colour, for a logo that has none), whether the AI is ready or not.
 */
export function ProviderMark({ kind, size, className }: { kind: ProviderKind; size?: number; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" style={size ? { width: size, height: size } : undefined} className={cn("size-3.5 shrink-0", className, markColour())}>
      <MarkArt kind={kind} />
    </svg>
  );
}
