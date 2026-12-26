"use client";

import { NAME_MAX, workspaceNameProblem } from "@kinemate/schema";
import { t, told } from "@kinemate/words";
import { cn } from "cn";
import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { NameCount } from "@/components/name-field";
import { PAGE_TITLE } from "@/components/page/page-header";
import { RenameField } from "@/components/rename-field";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { useNewSaved } from "@/hooks/use-new-saved";
import { renamedWords, useRename } from "@/hooks/use-rename";
import { workspaceHref } from "@/lib/hrefs";

/**
 * The name of a workspace as the title of its page. Point at it and a pencil shows beside it, which turns the name into a
 * field in its place. The new name shows at once, while it is saved.
 */
export function WorkspaceTitle({ workspace: { id, name }, className = PAGE_TITLE }: { workspace: { id: string; name: string }; className?: string }) {
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The new name, until the page brings it. Tied to the old one, so a later rename by someone else shows too.
  const [next, setNext] = useState<{ from: string; to: string }>();
  useNewSaved(name, () => setNext(undefined));
  const pencil = useRef<HTMLButtonElement>(null);
  const action = useAction();
  /** The name as you clicked the pencil. A name someone else gives it while you type is never overwritten unseen. */
  const [seen, setSeen] = useState(name);
  const rename = useRename({ route: workspaceHref(id).slice(1), name: seen, said: renamedWords });
  const [typed, setTyped] = useState("");
  const wrong = problem ?? action.error;
  const save = (to?: string) => {
    setEditing(false);
    setProblem(null);
    if (!to) return;
    setNext({ from: name, to });
    action.run(async () => {
      try {
        return await rename(to);
      } catch (failure) {
        setNext(undefined);
        throw failure;
      }
    });
  };
  return (
    <div className="relative min-w-0">
      <div className={cn("group/title flex h-9 min-w-0 items-center gap-1.5", className)}>
        {editing ? (
          // Pulled out by its padding, so the words stay where they are.
          <RenameField
            label={t("shell.renameWorkspace.field", { name })}
            name={name}
            maxLength={NAME_MAX}
            back={pencil}
            problemOf={(next) => {
              const found = workspaceNameProblem(next);
              return found && told(found);
            }}
            onProblem={setProblem}
            onType={setTyped}
            onDone={save}
            className="-ml-2.5 field-sizing-content h-9 w-auto max-w-full min-w-[min(100%,20rem)] pr-10 pl-2.5 text-[length:inherit] md:text-[length:inherit]"
          />
        ) : (
          <>
            <h1 className="truncate">{next?.from === name ? next.to : name}</h1>
            <Tip label={t("common.rename")}>
            <Button
              ref={pencil}
              variant="quiet"
              size="icon-sm"
              aria-label={t("shell.renameWorkspace.action", { name })}
              disabled={action.pending}
              focusableWhenDisabled
              className="opacity-0 group-hover/title:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
              onClick={() => {
                action.clearError();
                setSeen(name);
                setTyped(name);
                setEditing(true);
              }}
            >
              <Pencil />
            </Button>
            </Tip>
          </>
        )}
      </div>
      {editing && !wrong && (
        <p className="absolute top-full left-0">
          <NameCount typed={typed} most={NAME_MAX} />
        </p>
      )}
      {wrong && (
        // Hangs under the name, so nothing on the page moves.
        <p role="alert" className="absolute top-full left-0 w-max max-w-[min(100%,36rem)] text-[13px] text-bad">
          {wrong}
        </p>
      )}
    </div>
  );
}
