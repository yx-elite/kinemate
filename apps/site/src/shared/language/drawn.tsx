import { Fragment, type ReactNode } from "react";

/** Puts links into the blanks of a text, each where its language has it: `drawn("Free under {licence}.", { licence: <a … /> })`. */
export const drawn = (text: string, blanks: Record<string, ReactNode>) => text.split(/\{(\w+)\}/).map((part, i) => <Fragment key={i}>{i % 2 ? blanks[part] : part}</Fragment>);
