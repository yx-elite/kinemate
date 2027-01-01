// Which language somebody gets. Everyone at the first address of the site gets the language of their system, once: somebody who chose one, or who comes
// from another page of the site, is never moved. Every other address keeps its language, and one quiet line offers theirs (language-line.tsx).

/** Lets the browser go softly from a page to the next one. Both must ask for it: only those of a change of the language do. Not in Firefox: version 162 often
    lays nothing under the pointer after it, so the new page takes no clicks any more. */
export function goSoftly() {
  if (navigator.userAgent.includes("Firefox/")) return;
  document.head.append(Object.assign(document.createElement("style"), { textContent: "@view-transition { navigation: auto }" }));
}

/** Runs in the page's head before anything else, so it may use nothing from outside itself but what it is given. `starts` has the address of the home page
    in each language. The first is for everyone whose system speaks none of them. */
export function setLanguage(kept: (name: string) => string | null, goSoftly: () => void, languageKey: string, lineKey: string, starts: Record<string, string>) {
  const root = document.documentElement,
    { origin, pathname, search, hash } = location,
    /** Every Chinese counts as Chinese, and a language we don't speak is passed over. */
    spoken = (tag: string) => Object.keys(starts).find((one) => one === tag.toLowerCase().split("-")[0]),
    here = spoken(root.lang)!,
    [first] = Object.keys(starts),
    choice = spoken(kept(languageKey) ?? ""),
    closed = kept(lineKey),
    wants = choice ?? navigator.languages.map(spoken).find(Boolean) ?? first;
  if (wants !== here) {
    if (pathname === starts[first] && !choice && !closed && !document.referrer.startsWith(`${origin}/`)) {
      // Nothing of this page shows or loads any more.
      root.hidden = true;
      location.replace(starts[wants] + search + hash);
    } else if (!closed) root.dataset.offers = wants;
  } else if (
    choice &&
    Object.keys(starts).some((one) => one !== here && document.referrer.split("?")[0] === origin + starts[one] + pathname.slice(starts[here].length))
  ) {
    // They come from this very page in another language.
    root.dataset.switched = "";
    goSoftly();
  }
}
