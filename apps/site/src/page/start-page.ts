import { startMenu } from "../sections/menu/menu.ts";
import { startScrollBar } from "../sections/scroll-bar/scroll-bar.ts";
import { startTopBar } from "../sections/top-bar/top-bar.ts";
import { startGlass } from "../shared/glass/glass.ts";
import { arrive, startLanguage } from "../shared/language/remember.ts";
import { startTheme } from "../shared/look/theme.ts";
import { startScroll } from "../shared/scroll/follow.ts";
import { startLinks } from "../shared/scroll/links.ts";

/** Starts what moves on a page, once: what every page has, and `sections` in the middle, since a link needs to know where each section stands. */
export function startPage(sections?: () => void) {
  const { dataset, hidden } = document.documentElement;
  // The page in the visitor's language is on its way (choice.ts).
  if (hidden) return;
  // After an edit in development React starts a part again, and these can't start twice.
  if ("started" in dataset) return location.reload();
  dataset.started = "";
  startScroll();
  startTheme();
  startLanguage();
  startTopBar();
  startScrollBar();
  sections?.();
  startMenu();
  startGlass();
  startLinks();
  void arrive();
}
