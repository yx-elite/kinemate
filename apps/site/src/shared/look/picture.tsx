import type { CSSProperties } from "react";
import { media } from "../../site.ts";
import { type Look, LOOKS } from "./look.ts";

/** The files of a picture, from small to large: what stands at the end of each name, and how many points wide it is. */
export type Widths = Record<string, number>;
/** Files that are named by their width, such as `cell-light-1600.avif`. */
export const byWidth = (...widths: number[]): Widths => Object.fromEntries(widths.map((width) => [width, width]));
/** The sharp file of a picture and its small one. */
export const smallAndLarge = (small: number, large: number): Widths => ({ small: Math.round(small), large: Math.round(large) });

type Props = {
  /** Its name in the media folder, without its look, its width and its kind. */
  name: string;
  kind?: "avif" | "webp";
  widths?: Widths;
  sizes?: string;
  width?: number;
  height?: number;
  /** What it shows, for somebody who can't see it. Leave it out where the words beside it say it already. */
  alt?: string;
  style?: CSSProperties;
  /** "async" for one that comes unseen: the page never waits for it. */
  decoding?: "async";
};
function One({ name, kind = "avif", widths, look, alt = "", ...rest }: Props & { look?: Look }) {
  const file = (size?: string) => media(`${[name, look, size].filter(Boolean).join("-")}.${kind}`),
    all = Object.entries(widths ?? {});
  return (
    <img
      className={look && `on-${look}`}
      srcSet={all.length ? all.map(([size, points]) => `${file(size)} ${points}w`).join(", ") : undefined}
      src={file(all[0]?.[0])}
      loading="lazy"
      alt={alt}
      {...rest}
    />
  );
}
/** A picture that is the same in light and dark. */
export const Picture = (props: Props) => <One {...props} />;
/** A picture with a file for each look. Only the one of now shows and loads (theme.css). */
export const LookPicture = (props: Props) => LOOKS.map((look) => <One key={look} look={look} {...props} />);
