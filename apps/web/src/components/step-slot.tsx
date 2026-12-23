"use client";

import { Boxes } from "lucide-react";
import { type DragEvent, useState } from "react";
import { cn } from "cn";

/** What a place needs to take a file dropped on it, and whether one hangs over it now. */
export function useFileDrop(onFile: (file: File) => void) {
  const [over, setOver] = useState(false);
  const drop = {
    onDragOver(event: DragEvent) {
      // Without this the browser refuses the drop and opens the file instead.
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop(event: DragEvent) {
      event.preventDefault();
      setOver(false);
      const file = event.dataTransfer.files[0];
      if (file) onFile(file);
    },
  };
  return { over, drop };
}

/** An empty place for a STEP file: drop one on it, or click it to choose one. */
export function StepSlot({ title, detail, label, disabled, onFile, onPick, className }: { title: string; detail: string; label?: string; disabled?: boolean; onFile: (file: File) => void; onPick: () => void; className?: string }) {
  const { over, drop } = useFileDrop((file) => !disabled && onFile(file));
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onPick}
      {...drop}
      className={cn("slot flex flex-col items-center justify-center gap-3 p-card text-center transition-colors enabled:cursor-pointer enabled:hover:bg-muted/50", over && !disabled && "bg-muted", className)}
    >
      <Boxes aria-hidden size={32} strokeWidth={1.5} className="text-muted-foreground" />
      <span className="flex flex-col gap-1">
        <span className="text-sm font-medium">{title}</span>
        <span className="max-w-64 text-xs text-muted-foreground">{detail}</span>
      </span>
    </button>
  );
}
