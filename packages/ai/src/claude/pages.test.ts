import { expect, test } from "vitest";
import { MOST_SEARCHES, Pages } from "./pages.ts";

const found = (...urls: string[]) => `Web search results for query: "x"\n\nLinks: ${JSON.stringify(urls.map((url) => ({ title: "A page", url })))}\n\nSome words.`;

test("only a page that a search gave back can be opened", () => {
  const pages = new Pages();
  const open = (url: string) => pages.refuse("WebFetch", { url });
  expect(open("https://example.com/data")).toContain("Only pages");
  pages.began("1", true);
  expect(pages.read("1", found("https://example.com/data"))).toEqual([{ title: "A page", url: "https://example.com/data" }]);
  expect(open("https://example.com/data")).toBeNull();
  // What a page says opens no other page, and neither does an answer that isn't the web's.
  pages.began("2", false);
  expect(pages.read("2", found("https://example.com/other"))).toEqual([]);
  expect(pages.read("3", found("https://example.com/other"))).toEqual([]);
  expect(open("https://example.com/other")).toContain("Only pages");
});

test("counts the searches, their time and the text, and stops her after the last one", () => {
  const pages = new Pages();
  for (let k = 0; k < MOST_SEARCHES; k++) expect(pages.refuse("WebSearch", { query: "x" })).toBeNull();
  expect(pages.refuse("WebSearch", { query: "x" })).toContain(`${MOST_SEARCHES} searches`);
  pages.began("1", true);
  pages.read("1", [{ text: "12345" }]);
  expect([pages.ended("1"), pages.ended("1"), pages.ended("2")]).toEqual([true, false, false]);
  expect(pages.searched).toMatchObject({ searches: MOST_SEARCHES, letters: 5 });
});
