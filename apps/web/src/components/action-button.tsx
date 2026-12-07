"use client";

import type { ComponentProps } from "react";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { Button } from "@/components/ui/button";

/** A button with an animated icon that plays when the pointer or keyboard reaches any part of it. */
export function ActionButton({ icon: Icon, children, onMouseEnter, onMouseLeave, onFocus, onBlur, ...props }: ComponentProps<typeof Button> & { icon: AnimatedIcon }) {
  const { ref, hover } = useIconHover({ onMouseEnter, onMouseLeave, onFocus, onBlur });
  return (
    <Button {...props} {...hover}>
      <Icon ref={ref} size={16} />
      {children}
    </Button>
  );
}
