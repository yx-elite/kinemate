import { $, $$ } from "../../shared/dom.ts";
import { choice } from "./choice.ts";
import type { MakeFact } from "./facts.ts";

/** A word of the app, in English or Chinese. It shows the other language for a moment, and comes back to the page's own with the next word. */
export const languages: MakeFact = (stage, free) => {
  const words = $$(".fact-word b", stage),
    tongue = choice($(".fact-tongues", stage), { hears: () => show() }),
    own = tongue.now(),
    many = $$("button", stage).length;
  let word = 0;
  const show = () => words.forEach((one, i) => one.toggleAttribute("data-on", i === word * many + tongue.now()));
  return {
    plays: () => {
      tongue.next();
      setTimeout(() => {
        if (!free()) return;
        word = (word + 1) % (words.length / many);
        show();
      }, 1500);
      setTimeout(() => free() && tongue.to(own), 3000);
      return 4400;
    },
  };
};
