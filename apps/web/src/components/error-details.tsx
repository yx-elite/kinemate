"use client";

import { t } from "@kinemate/words";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { createContext, use } from "react";
import { AppDialog, DialogHeading } from "@/components/app-dialog";
import { useCopy } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogFooter, DialogSheet } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { REPO_URL, reportErrorUrl, withoutUserNames } from "@/lib/links";

/** The new-issue link of this copy of Kinemate, with its version and system. The frame around a page sets it. */
export const IssueUrl = createContext(`${REPO_URL}/issues/new`);

/**
 * A quiet "Details" button beside a problem. Its dialog shows the error lines, copies them, and
 * opens a new issue on GitHub with them filled in. User names in folder paths are left out of all three.
 */
export function ErrorDetails({ title, message, lines }: { title: string; message: string; lines: string[] }) {
  const issueUrl = use(IssueUrl);
  const safe = lines.map(withoutUserNames);
  const report = reportErrorUrl(issueUrl, withoutUserNames(message), safe);
  const [copied, copy] = useCopy(safe.join("\n"));
  return (
    <AppDialog
      size="list"
      trigger={
        <Button variant="quiet" size="sm" className="-my-1">
          {t("common.details")}
        </Button>
      }
    >
      {() => (
        <>
          <DialogSheet>
            <DialogHeading title={title} description={t("shell.errorDetails.about")} />
            <DialogBody>
              <ScrollArea className="field max-h-80">
                <pre className="p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere">{safe.join("\n")}</pre>
              </ScrollArea>
            </DialogBody>
          </DialogSheet>
          <DialogFooter>
            <Button variant="raised" onClick={copy}>
              {copied ? <Check /> : <Copy />}
              {t(copied ? "common.copied" : "common.copy")}
            </Button>
            <Button nativeButton={false} render={<a href={report} target="_blank" rel="noreferrer" />}>
              {t("shell.errorDetails.report")}
              <ArrowUpRight />
            </Button>
          </DialogFooter>
        </>
      )}
    </AppDialog>
  );
}
