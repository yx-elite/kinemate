/**
 * The code font, for a field that holds real code and is not `<code>` or `<pre>`: a folder path or
 * an API key you type. Everything else is in the main font. A lint rule fails on `font-mono`
 * anywhere but on `<code>` and `<pre>`, so this is the one way round it.
 */
// eslint-disable-next-line no-restricted-syntax -- the one place the code font is named for a field.
export const CODE_FONT = "font-mono";

/** A text field for a path: the code font at the size of the words round it. */
export const CODE_FIELD = `${CODE_FONT} text-[13px] md:text-[13px]`;
