"use client"

import { t } from "@kinemate/words"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import { useEffect, useRef } from "react"

// The theme lives on <html data-theme>, and the colours below follow it, so sonner needs no theme of its own.
const Toaster = ({ ...props }: ToasterProps) => {
  // When focus leaves the toasts, sonner sends it back to where it was before, for its Alt+T key.
  // Reached with Tab, that trapped you: Tab out of a toast went back to the control before it,
  // and Tab again into the toast. A Tab out of the toasts now moves on, past sonner.
  const tabbing = useRef(false)
  useEffect(() => {
    const press = (event: KeyboardEvent) => (tabbing.current = event.key === "Tab")
    const point = () => (tabbing.current = false)
    window.addEventListener("keydown", press, true)
    window.addEventListener("pointerdown", point, true)
    return () => {
      window.removeEventListener("keydown", press, true)
      window.removeEventListener("pointerdown", point, true)
    }
  }, [])
  return (
    <div className="contents" onBlurCapture={(event) => tabbing.current && event.stopPropagation()}>
    <Sonner
      className="toaster group"
      containerAriaLabel={t("shell.notifications")}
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
    </div>
  )
}

export { Toaster }
