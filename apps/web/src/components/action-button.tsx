"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import type { VariantProps } from "class-variance-authority";
import { useIconHover } from "@/components/animated-icon";
import type { AnimatedIcon } from "@/components/still-icon";
import { Button, buttonVariants } from "@/components/ui/button";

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

/** The same as a link: it goes to a page. */
export function ActionLink({ icon: Icon, variant, size, className, children, onMouseEnter, onMouseLeave, onFocus, onBlur, ...props }: ComponentProps<typeof Link> & VariantProps<typeof buttonVariants> & { icon: AnimatedIcon }) {
  const { ref, hover } = useIconHover({ onMouseEnter, onMouseLeave, onFocus, onBlur });
  return (
    <Link {...props} {...hover} className={buttonVariants({ variant, size, className })}>
      <Icon ref={ref} size={16} />
      <span>{children}</span>
    </Link>
  );
}
