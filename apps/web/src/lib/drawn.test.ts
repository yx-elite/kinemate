import { setLocale } from "@kinemate/words";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test } from "vitest";
import { drawn } from "./drawn";

afterEach(() => setLocale("en"));

const page = createElement("b", null, "Motion");

test("a drawn thing stands in its blank, wherever the language puts it", () => {
  expect(renderToStaticMarkup(drawn("shortcuts.panel.thisPage", { page }))).toBe("For the <b>Motion</b> page, and for every page.");
  setLocale("en-XA");
  expect(renderToStaticMarkup(drawn("shortcuts.panel.thisPage", { page }))).toMatch(/^\[.*<b>Motion<\/b>.*\]$/);
});

test("words and drawn things fill the blanks of one text together", () => {
  expect(renderToStaticMarkup(drawn("errors.builder.known", { person: createElement("b", null, "Mei"), computer: "CAD-03" }))).toBe("<b>Mei</b> on CAD-03");
});
