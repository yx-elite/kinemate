import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { chatOf } from "./chat-items";
import { ChatSteps, preloadRichText } from "./chat-steps";

const none = async () => undefined;
const props = (items: ReturnType<typeof chatOf>["items"]) => ({
  items,
  live: true,
  onAnswer: none,
  onPermit: none,
  focus: null,
  onTool: () => {},
  proposals: [],
  shown: null,
  onShow: () => {},
});

it("never says you denied a change to an approved step you didn't answer in time", () => {
  const { items } = chatOf([
    { type: "question", id: "q1", question: "May Kinora change this step?", options: ["Allow", "Deny"] },
    { type: "answer", id: "q1", answer: null },
  ]);
  const html = renderToStaticMarkup(createElement(ChatSteps, props(items)));
  expect(html).toContain("No answer in time, so nothing changed.");
  expect(html).not.toContain("You denied it.");
});

it("renders text replies immediately before Markdown loads, then uses Markdown once loaded", async () => {
  const { items } = chatOf([
    { type: "text", text: "I need **Bash**." },
    { type: "permission", id: "p1", words: "Using Bash" },
  ]);
  // Before the chunk loads, the text is still present alongside the permission card (no blank row shift).
  const initialHtml = renderToStaticMarkup(createElement(ChatSteps, props(items)));
  expect(initialHtml).toContain("I need **Bash**.");
  expect(initialHtml).toContain("Using Bash");

  // Once the Markdown chunk is loaded, replies render formatted synchronously.
  await preloadRichText();
  const richHtml = renderToStaticMarkup(createElement(ChatSteps, props(items)));
  expect(richHtml).toContain('<strong class="font-semibold">Bash</strong>');
});
