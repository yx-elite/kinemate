// The player of the film, over the page. Nothing of the film loads before a click but its picture. A click with a key held opens the file, as any link does.
import { $$, h } from "../../shared/dom.ts";
import { stopOthers } from "../../shared/one-at-a-time.ts";
import { savesData } from "../../shared/power.ts";
import { playsWell } from "../../shared/video/best-kind.ts";
import { calm } from "../../shared/window.ts";
import { FILM, media } from "../../site.ts";
import type { Later } from "./words.ts";

/** The sharp film, where this computer plays it with its video chip. Every other one gets the plain one. */
let best: Promise<string> | undefined;
const file = () =>
  (best ??= (async () => {
    const sharp = !savesData() && (await playsWell('video/mp4; codecs="av01.0.12M.10"', { width: 2560, height: 1440, bitrate: 3_000_000, framerate: 60 }));
    return sharp ? FILM.sharp : FILM.web;
  })());

/** From its picture on the page it grows to its full size. */
function grows(video: HTMLVideoElement, picture: HTMLElement) {
  const [from, to] = [picture, video].map((el) => el.getBoundingClientRect()),
    x = from.left + from.width / 2 - to.left - to.width / 2,
    y = from.top + from.height / 2 - to.top - to.height / 2;
  video.animate([{ transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})` }, { transform: "none" }], {
    duration: 620,
    easing: "cubic-bezier(.22, 1, .36, 1)",
  });
}
async function play(video: HTMLVideoElement) {
  const src = await file(),
    start = (next: string) => {
      video.src = next;
      void video.play().catch(() => undefined);
    };
  if (!video.isConnected) return;
  if (src !== FILM.web) video.addEventListener("error", () => start(FILM.web), { once: true });
  start(src);
}
function open(link: HTMLElement, words: Later) {
  stopOthers();
  const video = h("video", { controls: true, playsinline: true, preload: "auto", poster: media("film/still-1400.avif") }),
    box: HTMLDialogElement = h(
      "dialog",
      { class: "player", "aria-label": words.player, click: ({ target }: Event) => target === box && box.close() },
      video,
      h("button", { class: "btn btn-secondary btn-slim", type: "button", click: () => box.close() }, words.close),
    );
  box.addEventListener("close", () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
    box.remove();
    // The preview in the first view goes on.
    dispatchEvent(new Event("scroll"));
  });
  document.body.append(box);
  box.showModal();
  if (link.hasAttribute("data-grows") && !calm) grows(video, link);
  void play(video);
  video.focus({ preventScroll: true });
}

/** Every link to the film opens it here. */
export function startPlayer(words: Later) {
  for (const link of $$<HTMLAnchorElement>(`a[href="${FILM.web}"]`)) {
    link.addEventListener("pointerenter", () => void file(), { once: true });
    link.addEventListener("click", (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      open(link, words);
    });
  }
}
