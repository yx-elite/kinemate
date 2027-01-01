import type { Text } from "./language/language.ts";

/** What isn't there yet. */
export const SOON: Text = { en: "Soon", zh: "即将推出" };
/** A quiet chip with a word, such as the one behind a name. */
export const Soon = ({ words }: { words: string }) => <em className="soon">{words}</em>;
