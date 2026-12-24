import { Children, type ReactNode } from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Solid buttons wear the 3D look of `btn` in app/buttons.css, which also sets their icons to 14 px.
const SOLID = "btn select-none disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-(--btn-icon)"
// Buttons with no fill take their look from the recipes in globals.css. A leading icon gets 2 px less
// padding than the text side, because an icon's edge looks further in than a letter's.
const FLAT =
  "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background-color,box-shadow] select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

const solid = ["default", "raised", "destructive"] as const
const flat = ["quiet", "link"] as const

const buttonVariants = cva("", {
  variants: {
    variant: {
      default: [SOLID, "btn-primary"],
      // It keeps its pointed-at look while the menu it opened is open.
      raised: [SOLID, "btn-secondary aria-expanded:before:opacity-100"],
      destructive: [SOLID, "btn-primary btn-danger"],
      quiet: [FLAT, "item text-muted-foreground hover:text-foreground aria-expanded:text-foreground disabled:opacity-35"],
      link: [FLAT, "link"],
    },
    size: {
      sm: "",
      default: "",
      lg: "",
      "icon-sm": "size-7",
    },
  },
  // A solid button's height, padding and font size are the only things a size may change. The default is `btn`'s own.
  compoundVariants: [
    { variant: [...solid], size: "sm", className: "h-7 px-2 py-0 text-[13px]" },
    { variant: [...solid], size: "lg", className: "h-9 px-3.5" },
    { variant: [...solid], size: "icon-sm", className: "p-0" },
    { variant: [...flat], size: "sm", className: "h-7 gap-1.5 px-2.5 text-[13px] has-[>svg:first-child,>div:first-child]:pl-2" },
    { variant: [...flat], size: "default", className: "h-8 gap-1.5 px-3 text-[13px] has-[>svg:first-child,>div:first-child]:pl-2.5" },
    { variant: [...flat], size: "lg", className: "h-9 gap-2 px-3.5 text-sm has-[>svg:first-child,>div:first-child]:pl-3" },
  ],
  defaultVariants: {
    variant: "default",
    size: "default",
  },
})

/** Puts bare words in a `<span>`, where `btn` gives a label its room. Words side by side share one, as in "Send {count} answers". */
function labelled(children: ReactNode): ReactNode {
  const parts: ReactNode[] = []
  let words: (string | number)[] = []
  const close = () => {
    if (words.length > 0) parts.push(<span key={`words-${parts.length}`}>{words}</span>)
    words = []
  }
  for (const part of Children.toArray(children)) {
    if (typeof part === "string" || typeof part === "number") words.push(part)
    else {
      close()
      parts.push(part)
    }
  }
  close()
  return parts
}

function Button({
  className,
  variant = "default",
  size = "default",
  children,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {variant === "quiet" || variant === "link" ? children : labelled(children)}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
