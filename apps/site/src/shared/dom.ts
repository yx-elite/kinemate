// Small helpers for the page's elements.

export const $ = <T extends Element = HTMLElement>(what: string, inside: ParentNode = document) => {
  const found = inside.querySelector<T>(what);
  if (!found) throw new Error(`The page has no "${what}".`);
  return found;
};
export const $$ = <T extends Element = HTMLElement>(what: string, inside: ParentNode = document) => [...inside.querySelectorAll<T>(what)];

type Value = string | number | boolean | undefined | ((event: never) => void);
/** Makes an element: `h("button", { class: "btn" }, "Play")`. A function is a listener, by the name of its event. */
export function h<K extends keyof HTMLElementTagNameMap>(name: K, set: Record<string, Value> = {}, ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const made = document.createElement(name);
  for (const [key, value] of Object.entries(set)) {
    if (typeof value === "function") made.addEventListener(key, value as unknown as EventListener);
    else if (value === true) made.setAttribute(key, "");
    else if (value !== undefined && value !== false) made.setAttribute(key, String(value));
  }
  made.append(...inside);
  return made;
}

/** The next time the browser draws. */
export const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Calls `go` in `ms` after the page and its pictures are there. This script may start before that, or after. */
export function afterLoad(go: () => void, ms = 0) {
  const start = () => setTimeout(go, ms);
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
}

/** A length on whole points of this screen, so an edge never stands between two. */
export const sharp = (length: number) => Math.round(length * devicePixelRatio) / devicePixelRatio;
/** Moves `el` down by so many pixels, or up. At its place it keeps a move of 0: each time the first move comes or the last one goes, Safari lays out
    all that is in it again. */
export const moveDown = (el: HTMLElement, by: number) => {
  el.style.transform = `translateY(${by.toFixed(1)}px)`;
};
/** Writes `text` in `el`. Only what changes is written, so it may run with every picture. */
export const say = (el: HTMLElement, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};
/** Says which one of them somebody is at, such as a section or a step. Only what changes is written, so it may run with every scroll. */
export const pointsTo = (all: readonly Element[], at: Element | undefined, as: string) => {
  for (const one of all) {
    if (one !== at) one.removeAttribute("aria-current");
    else if (!one.hasAttribute("aria-current")) one.setAttribute("aria-current", as);
  }
};
