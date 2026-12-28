import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { onTestFinished, vi } from "vitest";

function eventTarget() {
  const listeners = new Map<string, Set<() => void>>();
  return {
    addEventListener(type: string, fn: () => void) {
      let set = listeners.get(type);
      if (!set) listeners.set(type, (set = new Set()));
      set.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event: Event | { type: string }) {
      for (const fn of [...(listeners.get(event.type) ?? [])]) fn();
      return true;
    },
  };
}

/** Just enough of a browser for React to run components that draw nothing, with their state and effects. */
function browser() {
  const listens = { addEventListener() {}, removeEventListener() {} };
  const document = { ...eventTarget(), nodeType: 9, hidden: false, activeElement: null, documentElement: { dataset: {} as Record<string, string> }, defaultView: null as unknown };
  const box = { ...listens, nodeType: 1, nodeName: "DIV", tagName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: document, textContent: "", firstChild: null, lastChild: null };
  const window = { ...eventTarget(), document, HTMLIFrameElement: class {}, event: undefined };
  document.defaultView = window;
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  return box as unknown as Element;
}

/** A page for one test, gone when the test ends: `show` draws it, again with what is new in it. Its components run for real, but may draw nothing. */
export function testPage() {
  const box = browser();
  let root: Root | undefined;
  onTestFinished(async () => {
    await act(async () => root?.unmount());
    vi.unstubAllGlobals();
  });
  return {
    show: (page: ReactNode) =>
      act(async () => {
        root ??= (await import("react-dom/client")).createRoot(box);
        root.render(page);
      }),
  };
}
