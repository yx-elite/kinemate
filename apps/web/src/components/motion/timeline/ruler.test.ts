import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { marksOf, RulerMarks } from "./ruler";

/** The numbers on a ruler with one every 5 s, for a cycle and a target of so many seconds. */
const numbers = (cycle: number, target?: number) => {
  const marks = marksOf({ perSecond: 20, from: 0, to: 1000, wide: 1000 }, target ?? cycle);
  return [...renderToStaticMarkup(createElement(RulerMarks, { marks, perSecond: 20, letters: 0, cycle, target })).matchAll(/>(\d+(?:\.\d+)?) s</g)].map(([, number]) => Number(number)).sort((a, b) => a - b);
};

test("the cycle's end has its number, also when it ends on a mark of the ruler", () => {
  expect(numbers(20)).toContain(20);
  expect(numbers(21.5)).toContain(21.5);
});

test("a target after the cycle's end keeps the numbers between them", () => {
  expect(numbers(20, 40)).toEqual(expect.arrayContaining([20, 25, 30, 35]));
});
