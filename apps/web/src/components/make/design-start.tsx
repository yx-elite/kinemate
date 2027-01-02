"use client";

import { type BuildPlace, type MakeOptions, moduleNameProblem, ModuleSummary } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useKept } from "@/hooks/use-kept";
import { api } from "@/lib/api";
import { freeName, nameFrom } from "@/lib/design-name";
import { makeHref, workspaceHref } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";
import { useDraft } from "./make-box";
import { ideaOf, StartPage } from "./start-page";
import type { Picture } from "./use-talk";
import { type WorkspaceDialogName, WorkspaceMenu } from "./workspace-menu";

/**
 * A new design, before its module: nothing is made until you send, and then in the workspace the menu shows. `from` is the one it begins
 * with, null while there is none. The module is called `name`, or else after your own words.
 */
export function DesignStart({ places, from, name }: { places: readonly BuildPlace[]; from: Pick<BuildPlace, "id" | "name"> | null; name: string }) {
  const router = useRouter();
  const draft = useDraft();
  const [at, setAt] = useState(from);
  const [dialog, setDialog] = useState<WorkspaceDialogName>(null);
  const [auto, setAuto] = useKept("km-design-auto");
  const [rest, setRest] = useState<Omit<MakeOptions, "auto">>({ builders: 3 });
  const [error, setError] = useState<string>();
  const idea = ideaOf(draft.text);
  const wanted = name.trim() && !moduleNameProblem(name) ? name.trim() : idea ? t(`make.start.ideas.${idea}.short`) : nameFrom(draft.text, t("make.start.page"));

  const send = async (message: string, pictures: Picture[], options: MakeOptions) => {
    setError(undefined);
    if (!at) {
      setDialog("new");
      throw new Error();
    }
    const taken = places.find(({ id }) => id === at.id)?.taken ?? [];
    const made = await api.post(`${workspaceHref(at.id).slice(1)}/design`, ModuleSummary, { name: freeName(wanted, taken), window: windowId(), message, pictures, options }).catch((failed: Error) => {
      setError(t("make.start.failed", { why: failed.message }));
      throw failed;
    });
    // In the place of this page, so Back goes to where you came from.
    router.replace(makeHref(at.id, made.id));
    // Your words stay in the box until the module's page shows them.
    await new Promise(() => undefined);
  };

  return (
    <div className="@container/stage absolute inset-0 overflow-clip max-md:top-band">
      <StartPage
        draft={draft}
        where={
          <WorkspaceMenu
            places={places}
            at={at}
            dialog={dialog}
            onDialog={setDialog}
            onPlace={(next) => {
              setAt(next);
              setError(undefined);
              // One made or opened just now joins the list, with the names it has already.
              if (!places.some(({ id }) => id === next.id)) router.refresh();
            }}
          />
        }
        options={{ ...rest, auto: auto === "yes" }}
        disabled={false}
        names={at ? [at.name] : []}
        error={error}
        onOptions={({ auto, ...next }) => (setAuto(auto ? "yes" : "no"), setRest(next))}
        onSend={send}
      />
    </div>
  );
}
