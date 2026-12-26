"use client";

import { pinOf } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Tip } from "@/components/tip";
import { usePins } from "@/hooks/use-pins";
import type { BoardModule } from "./board";

/**
 * A push pin stuck in the top corner of a module's picture. While the module isn't pinned it hangs over the corner, only as you point at
 * the card, and a click pushes it in. Another click pulls it out again.
 */
export function PushPin({ thing: { workspace, module } }: { thing: BoardModule }) {
  const { isPinned, toggle } = usePins();
  const pin = pinOf(workspace.id, module.id);
  const pinned = isPinned(pin);
  const says = t(pinned ? "workspace.unpinOne" : "workspace.pinOne", { module: module.name });
  return (
    <Tip label={says}>
    <button type="button" aria-pressed={pinned} aria-label={says} onClick={() => toggle(pin)} className="push-pin focus-ring">
      <svg viewBox="0 0 32 32" aria-hidden>
        <g transform="rotate(28 16 16)">
          <path data-part="needle" d="M15.2 17h1.6L16 29.5z" />
          <path data-part="foot" d="M9.2 17.2c0-1.7 3-3 6.8-3s6.8 1.3 6.8 3-3 2.6-6.8 2.6-6.8-.9-6.8-2.6z" />
          <path data-part="neck" d="M12.9 6h6.2l1.3 10.2c-1.3.8-7.5.8-8.8 0z" />
          <path data-part="light" d="M13.9 7.5h1.3l-.4 8.4c-.7-.1-1.3-.2-1.7-.4z" />
          <ellipse data-part="head" cx="16" cy="5.4" rx="5.4" ry="2.5" />
        </g>
      </svg>
    </button>
    </Tip>
  );
}
