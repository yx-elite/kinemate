import { cn } from "cn";
import type { ReactNode, Ref } from "react";

/**
 * The area of a page that uses the room it has: Home, a workspace and the pages of a module, all as wide, with the same
 * room at their sides. When a panel beside it opens or shuts, it glides to its new width.
 */
export function WidePage({ ref, className, children }: { ref?: Ref<HTMLDivElement>; className?: string; children: ReactNode }) {
  return (
    <div ref={ref} className="@container/shelf">
      <div className={cn("page-body page-wide pt-4 pb-12 md:pt-14", className)}>{children}</div>
    </div>
  );
}
