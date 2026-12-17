"use client";

import { useRef, useState } from "react";

/**
 * What `get` answered last, and `read`, which asks again. Undefined until the first answer. Answers
 * can arrive out of order: one to an older question than the one shown is thrown away. A failed
 * read keeps what is shown, and the next one tries again.
 */
export function useNewestAnswer<Answer>(get: () => Promise<Answer>): [Answer | undefined, () => Promise<void>] {
  const [answer, setAnswer] = useState<Answer>();
  const order = useRef({ asked: 0, shown: 0 });
  const read = () => {
    const mine = ++order.current.asked;
    return get().then(
      (found) => {
        if (mine < order.current.shown) return;
        order.current.shown = mine;
        setAnswer(found);
      },
      () => undefined,
    );
  };
  return [answer, read];
}
