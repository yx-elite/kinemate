"use client";

import type { MakeOptions } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ArrowUpFromLine, Image, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-name";
import { ErrorNote } from "@/components/error-note";
import { XIcon } from "@/components/icons/x";
import { Button } from "@/components/ui/button";
import { useSavedChoices } from "@/components/saved-choices";
import { useKept } from "@/hooks/use-kept";
import { type Draft, MakeBox } from "./make-box";
import { SuppliersMenu } from "./suppliers-menu";
import type { Picture } from "./use-talk";

/** What you can begin with. A machine puts its words in the box, and the picture opens your files. */
const IDEAS = { lift: ArrowUpFromLine, table: RefreshCw, picture: Image } as const;
const IDEA_NAMES = Object.keys(IDEAS) as (keyof typeof IDEAS)[];

/** The idea whose words these are, when nobody changed them. */
export const ideaOf = (text: string) => IDEA_NAMES.find((one): one is Exclude<keyof typeof IDEAS, "picture"> => one !== "picture" && t(`make.start.ideas.${one}.words`) === text.trim());

/**
 * A design before its first words: the logo, the question, a few ideas and the box, with the workspace (`where`) and the suppliers over
 * it in one frame. It is a page with a ground of its own, also where a stage lies under it.
 */
export function StartPage({ draft, where, options, disabled, names, error, onOptions, onSend }: { draft: Draft; where: ReactNode; options: MakeOptions; disabled: boolean; names: readonly string[]; error: string | null | undefined; onOptions: (options: MakeOptions) => void; onSend: (message: string, pictures: Picture[], options: MakeOptions) => Promise<unknown> }) {
  const { choices } = useSavedChoices();
  const [off, setOff] = useKept("km-design-ideas-off");
  const gone = off?.split(" ") ?? [];
  const take = (idea: keyof typeof IDEAS) => {
    if (idea === "picture") return draft.files.current?.click();
    const words = t(`make.start.ideas.${idea}.words`);
    // What you wrote yourself stays.
    draft.setText(draft.text.trim() && !ideaOf(draft.text) ? `${draft.text.trimEnd()}\n${words}` : words);
  };
  return (
    <div className="absolute inset-0 flex flex-col items-center bg-background px-4 pt-band pb-4 md:pb-10">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 pb-4 text-center">
        <span className="[@media(max-height:620px)]:hidden">
          <BrandMark size={84} />
        </span>
        <h2 className="text-2xl font-medium tracking-[-0.02em] text-balance">{t("make.start.title")}</h2>
      </div>
      <div className="flex w-full max-w-[760px] flex-col gap-3">
        <ul aria-label={t("make.start.ideas.label")} className="flex flex-col px-1.25">
          {IDEA_NAMES.filter((idea) => !gone.includes(idea)).map((idea) => {
            const Icon = IDEAS[idea];
            return (
              <li key={idea} className="group relative">
                <Button type="button" variant="quiet" disabled={disabled} className="w-full justify-start gap-3 px-3 font-normal text-foreground/80 [&_svg]:text-muted-foreground" onClick={() => take(idea)}>
                  <Icon />
                  {t(`make.start.ideas.${idea}.name`)}
                </Button>
                <Button type="button" variant="quiet" size="icon-sm" aria-label={t("make.start.ideas.hide")} className="absolute inset-y-0 right-1 my-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={() => setOff([...gone, idea].join(" ").trim())}>
                  <XIcon size={14} />
                </Button>
              </li>
            );
          })}
        </ul>
        <ErrorNote>{error}</ErrorNote>
        <div className="box-tray">
          <div className="box-words flex h-8 items-center gap-0.5 px-1 pb-1">
            {where}
            <SuppliersMenu disabled={disabled} />
          </div>
          <MakeBox draft={draft} big options={options} busy={false} disabled={disabled} placeholder={t("make.start.example")} names={names} onOptions={onOptions} onSend={(message, pictures, next) => onSend(message, pictures, { ...next, suppliers: choices.suppliers })} onStop={() => undefined} />
        </div>
      </div>
    </div>
  );
}
