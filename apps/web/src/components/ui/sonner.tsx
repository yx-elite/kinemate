"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

// The theme lives on <html data-theme>, and the colours below follow it, so sonner needs no theme of its own.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4 text-ok" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4 text-busy" />
        ),
        error: (
          <OctagonXIcon className="size-4 text-bad" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "transparent",
        } as React.CSSProperties
      }
      // A toast floats, so it takes the float recipe over sonner's own fill, edge and shadow.
      toastOptions={{
        classNames: {
          toast: "cn-toast float!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
