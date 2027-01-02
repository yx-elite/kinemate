import { expect, test } from "vitest";
import { createDesk } from "./desk";

type Job = { n: number; size: number };
type Answer = { n: number; over: boolean };

test("one job at a time, and only the last of those that wait", () => {
  const sent: Job[] = [];
  let answer: (data: Answer) => void = () => {};
  const worker = { postMessage: (job: Job) => void sent.push(job), addEventListener: (name: string, hears: (event: { data: Answer }) => void) => void (answer = (data) => hears({ data })), terminate: () => {} };
  const heard: number[] = [];
  const desk = createDesk<Job, Answer>(worker as never, ({ over }, { size }) => (heard.push(size), over));
  for (const size of [10, 20, 30]) desk.ask({ size });
  expect(sent.map(({ size }) => size)).toEqual([10]);
  // The first part of an answer doesn't end the job, and an answer to another job counts for nothing.
  answer({ n: 1, over: false });
  answer({ n: 7, over: true });
  expect(sent).toHaveLength(1);
  answer({ n: 1, over: true });
  expect(sent.map(({ size }) => size)).toEqual([10, 30]);
  answer({ n: 3, over: true });
  desk.ask({ size: 40 });
  expect(sent.map(({ size }) => size)).toEqual([10, 30, 40]);
  expect(heard).toEqual([10, 10, 30]);
});
