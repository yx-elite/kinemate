"use client";

import { AppSettings, type Theme } from "@kinemate/schema";
import { Monitor } from "lucide-react";
import { useState } from "react";
import { useIconHover } from "@/components/animated-icon";
import { type AnimatedIcon, still } from "@/components/still-icon";
import { MoonIcon } from "@/components/icons/moon";
import { SunIcon } from "@/components/icons/sun";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { api } from "@/lib/api";

const OPTIONS = [
  { value: "light", label: "Light", hint: "Paper and carbon", icon: SunIcon },
  { value: "dark", label: "Dark", hint: "Carbon and lime", icon: MoonIcon },
  { value: "system", label: "Same as system", hint: "Follows your computer", icon: still(Monitor) },
] as const satisfies { value: Theme; label: string; hint: string; icon: AnimatedIcon }[];

export function ThemePicker({ saved }: { saved: Theme }) {
  const [theme, setTheme] = useState(saved);
  const [error, setError] = useState<string>();

  async function choose(next: Theme) {
    const before = theme;
    setTheme(next);
    setError(undefined);
    document.documentElement.dataset.theme = next;
    try {
      await api.post("settings", AppSettings, { theme: next });
    } catch (failure) {
      setTheme(before);
      document.documentElement.dataset.theme = before;
      setError(`The theme was not saved. ${(failure as Error).message}`);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <RadioGroup aria-label="Theme" value={theme} onValueChange={(value) => choose(value as Theme)} className="grid gap-3 sm:grid-cols-3">
        {OPTIONS.map((option) => (
          <ThemeCard key={option.value} {...option} />
        ))}
      </RadioGroup>
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

function ThemeCard({ value, label, hint, icon: Icon }: (typeof OPTIONS)[number]) {
  const { ref, hover } = useIconHover();
  return (
    <label
      className="flex cursor-pointer items-start gap-3 rounded-xl border bg-surface p-4 transition-colors hover:bg-muted has-data-checked:border-foreground"
      {...hover}
    >
      <RadioGroupItem value={value} aria-label={label} className="mt-0.5" />
      <span className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          <Icon ref={ref} size={16} />
          {label}
        </span>
        <span className="text-[13px] text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}
