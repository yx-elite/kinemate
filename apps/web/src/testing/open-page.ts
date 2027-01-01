import { act, createElement } from "react";
import { vi } from "vitest";

/** A turn of the program: a helper that answers after one answers once the page has drawn, as over a network. */
export const aTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * Opens a page that only calls `use` while it draws, such as some hooks, and shows nothing. The real
 * React runs it, with the few things it asks of a browser, so no browser is needed. `page.now` is what
 * `use` gave last. `page.does` runs what a person does, and `page.draws` draws again after something
 * around the page changed, such as what the helper sent it with. `page.leaves` goes to another page. All end once the
 * helper answered.
 */
export async function openPage<T>(use: () => T) {
  const window = Object.assign(new EventTarget(), { HTMLIFrameElement: class {} });
  const document = Object.assign(new EventTarget(), { nodeType: 9, defaultView: window, documentElement: { lang: "en" }, visibilityState: "visible" });
  for (const [name, value] of Object.entries({ window, document, IS_REACT_ACT_ENVIRONMENT: true })) vi.stubGlobal(name, value);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 1, tagName: "DIV", ownerDocument: document }) as unknown as HTMLElement);
  const does = async (what: () => unknown) => {
    await act(async () => void (await what()));
    for (let turn = 0; turn < 5; turn++) await act(aTurn);
  };
  const page = { now: undefined as T, does, draws: () => does(() => root.render(createElement(Page))), leaves: () => does(() => root.unmount()) };
  function Page() {
    const now = use();
    page.now = now;
    return null;
  }
  await page.draws();
  return page;
}
