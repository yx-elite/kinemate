import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { marksOf, RulerMarks } from "./ruler";

/** The numbers on a ruler with one every 5 s, for a cycle and a target of so many seconds. The ruler is as long as the longest of them, or `span` seconds. */
const numbers = (cycle: number, target?: number, span = Math.max(cycle, target ?? 0)) => {
  const marks = marksOf({ perSecond: 20, from: 0, to: 1000, wide: 1000 }, span);
  return [...renderToStaticMarkup(createElement(RulerMarks, { marks, perSecond: 20, letters: 11, span, cycle, target })).matchAll(/>(\d+(?:\.\d+)?) s</g)].map(([, number]) => Number(number)).sort((a, b) => a - b);
};

test("the cycle's end has its number, also when it ends on a mark of the ruler", () => {
  expect(numbers(20)).toContain(20);
  expect(numbers(21.5)).toContain(21.5);
});

test("a target after the cycle's end keeps the numbers between them", () => {
  expect(numbers(20, 40, 60)).toEqual(expect.arrayContaining([20, 25, 30, 35]));
});

test("a number the ruler's end would cut is left out, such as while a shorter cycle waits for you", () => {
  expect(numbers(12, undefined, 20)).toEqual([0, 5, 12, 15]);
});

test("no number lies under the words of the target", () => {
  expect(numbers(40, 20)).toEqual([0, 5, 10, 15, 25, 30, 35, 40]);
  // Its words stand before its line here, over the cycle's own end.
  expect(numbers(20.5, 20)).toEqual([0, 5, 10]);
});
