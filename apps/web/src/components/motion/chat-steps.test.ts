import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { chatOf } from "./chat-items";
import { ChatSteps } from "./chat-steps";

it("never says you denied a change to an approved step you didn't answer in time", () => {
  const { items } = chatOf([
    { type: "question", id: "q1", question: "May Kinora change this step?", options: ["Allow", "Deny"] },
    { type: "answer", id: "q1", answer: null },
  ]);
  const none = async () => undefined;
  const html = renderToStaticMarkup(createElement(ChatSteps, { items, live: true, onAnswer: none, onPermit: none, focus: null, onTool: () => {}, proposals: [], shown: null, onShow: () => {} }));
  expect(html).toContain("No answer in time, so nothing changed.");
  expect(html).not.toContain("You denied it.");
});
