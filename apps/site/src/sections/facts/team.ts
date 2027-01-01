import { $ } from "../../shared/dom.ts";
import { choice } from "./choice.ts";
import type { MakeFact } from "./facts.ts";

/** Three people, and one of them builds at a time. */
export const team: MakeFact = (stage) => {
  const builder = choice($(".fact-team", stage), { marks: (button) => $("img", button) });
  return {
    plays: () => {
      builder.next();
      return 2600;
    },
  };
};
