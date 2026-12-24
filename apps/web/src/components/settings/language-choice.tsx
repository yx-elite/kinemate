"use client";

import { AppSettings } from "@kinemate/schema";
import { type Language, SAME_AS_COMPUTER, t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ErrorNote } from "@/components/error-note";
import { SelectMenu } from "@/components/select-menu";
import { api } from "@/lib/api";

/** A language is being picked here. Meanwhile the button is off, and a new language draws it anew: both lose the focus, so it gets it back. */
let picking = false;

/** The language of the app. Each language goes by its own name, so you find yours in one you can't read. Once saved, the page comes again in it. */
export function LanguageChoice({ saved, offered }: { saved: string; offered: readonly Language[] }) {
  const router = useRouter();
  const [changing, change] = useTransition();
  const [error, setError] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const options = [{ value: SAME_AS_COMPUTER, label: t("settings.appearance.language.auto") }, ...offered.map(({ id, name }) => ({ value: id, label: name }))];

  useEffect(() => {
    if (changing || !picking) return;
    picking = false;
    box.current?.querySelector("button")?.focus();
  }, [changing]);

  const choose = (language: string) => {
    picking = true;
    change(async () => {
      setError(undefined);
      try {
        await api.post("settings", AppSettings, { language });
        router.refresh();
      } catch (failure) {
        setError(t("settings.appearance.language.notSaved", { why: (failure as Error).message }));
      }
    });
  };

  return (
    <div ref={box} className="flex flex-col items-end gap-2">
      <SelectMenu label={t("settings.appearance.language.name")} value={options.some(({ value }) => value === saved) ? saved : SAME_AS_COMPUTER} options={options} onChange={choose} disabled={changing} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
