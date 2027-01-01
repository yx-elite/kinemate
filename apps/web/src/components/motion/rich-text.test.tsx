import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RichText } from "./rich-text";

const shown = (text: string) => renderToStaticMarkup(<RichText text={text} />);

it("shows a picture as its words, so the page loads nothing by itself", () => {
  const html = shown("Look: ![the lift](https://example.com/lift.png) and ![the belt][far].\n\n[far]: https://example.com/far.png");
  expect(html).toContain("Look: the lift and the belt.");
  expect(html).not.toMatch(/<(img|link)\b/);
  expect(html).not.toMatch(/src="|href="/);
});

it("keeps a link to the web, which loads only when you click it", () => {
  expect(shown("[the guide](https://example.com/guide)")).toContain('<a href="https://example.com/guide" target="_blank"');
});
