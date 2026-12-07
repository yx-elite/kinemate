import type { LucideIcon } from "lucide-react";
import type { ComponentType, Ref } from "react";

/** What every icon in `components/icons` (from lucide-animated) lets its parent do. */
export type IconHandle = { startAnimation: () => void; stopAnimation: () => void };

export type AnimatedIcon = ComponentType<{ ref?: Ref<IconHandle>; size?: number; className?: string }>;

/** For a Lucide icon that has no animated version yet. It looks the same and stays still. */
export function still(Icon: LucideIcon): AnimatedIcon {
  return function StillIcon({ size, className }) {
    return <Icon size={size} className={className} />;
  };
}
