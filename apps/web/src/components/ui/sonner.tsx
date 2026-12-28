"use client"

import { t } from "@kinemate/words"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, OctagonXIcon, XIcon } from "lucide-react"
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
        error: (
          <OctagonXIcon className="size-4 text-bad" />
        ),
        close: <XIcon className="size-3" />,
      }}
      style={
        {
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "transparent",
        } as React.CSSProperties
      }
      // A toast floats, so it takes the float recipe over sonner's own fill, edge and shadow.
      // It lies over what is in the corner, such as the chat's Stop, so you can close it at once.
      closeButton
      toastOptions={{
        closeButtonAriaLabel: t("common.close"),
        classNames: {
          toast: "cn-toast float!",
          closeButton: "float! rounded-full! text-muted-foreground! hover:text-foreground! after:absolute after:-inset-1.5",
        },
      }}
      {...props}
    />
    </div>
  )
}

export { Toaster }
