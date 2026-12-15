import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// The look comes from the recipes in globals.css. A leading icon gets 2 px less padding than
// the text side, because an icon's edge looks further in than a letter's.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background-color,box-shadow] select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "primary",
        raised: "raised",
        destructive: "destructive",
        quiet: "item text-muted-foreground hover:text-foreground aria-expanded:text-foreground disabled:opacity-35",
        link: "link",
      },
      size: {
        sm: "h-7 gap-1.5 px-2.5 text-[13px] has-[>svg:first-child,>div:first-child]:pl-2",
        default: "h-8 gap-1.5 px-3 text-[13px] has-[>svg:first-child,>div:first-child]:pl-2.5",
        lg: "h-9 gap-2 px-3.5 text-sm has-[>svg:first-child,>div:first-child]:pl-3",
        "icon-sm": "size-7",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
