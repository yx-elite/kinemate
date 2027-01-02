"use client";

import type { MakeState } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Download, FileDown, FileText, type LucideIcon, RefreshCw } from "lucide-react";
import type { ReactElement } from "react";
import { ActionMenu } from "@/components/action-menu";
import { AppDialog } from "@/components/app-dialog";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { GIVES, useRows } from "./stage-rows";

/** Saves a file the helper sends, without leaving the page. */
function save(href: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = "";
  link.click();
}

/** The button with the files of the finished machine to save. In a row with little room it is its icon alone. While they are older than the machine (`behind`) it is off, and brings them up to date once that was cut off. */
export function ExportMenu({ files, behind = null, onUpdate }: { files: { label: string; icon: LucideIcon; href: string }[]; behind?: MakeState["behind"]; onUpdate?: () => void }) {
  const bare = useRows().level >= GIVES.extras;
  if (behind) {
    const stopped = behind === "stopped";
    const label = t(stopped ? "make.behind.update" : "make.export.title");
    return (
      <Waits why={t(`make.behind.${behind}`)}>
        <Button variant="raised" className={cn(bare && "aspect-square px-0")} aria-label={label} disabled={!stopped || !onUpdate} onClick={onUpdate}>
          {stopped ? <RefreshCw /> : <Download />}
          {!bare && label}
        </Button>
      </Waits>
    );
  }
  return (
    <ActionMenu
      label={t("make.export.title")}
      trigger={
        <Button variant="raised" className={cn(bare && "aspect-square px-0")} aria-label={t("make.export.title")} data-says={bare ? t("make.export.title") : undefined}>
          <Download />
          {!bare && t("make.export.title")}
        </Button>
      }
      groups={[files.map(({ label, icon, href }) => ({ label, icon, onSelect: () => save(href) }))]}
    />
  );
}

/** Says why the button in it is off. */
export const Waits = ({ why, children }: { why: string | undefined; children: ReactElement }) =>
  why ? (
    <Tip label={why}>
      <span className="flex">{children}</span>
    </Tip>
  ) : (
    children
  );

/** One part's drawing, large, with its files. `file` says where each kind of it is, and `dwg` if there is one. */
export function PartDrawing({ name, file, dwg = false, onClose }: { name: string | null; file: (kind: "svg" | "pdf" | "dxf" | "dwg") => string; dwg?: boolean; onClose: () => void }) {
  return (
    <AppDialog open={name !== null} onOpenChange={(open) => !open && onClose()} size="sheet">
      {() =>
        name !== null && (
          <div className="sheet flex flex-col gap-4 p-card">
            <div className="flex items-center gap-2 pr-8">
              <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{name}</h2>
              <Button variant="raised" size="sm" onClick={() => save(file("pdf"))}>
                <FileText />
                PDF
              </Button>
              <Button variant="raised" size="sm" onClick={() => save(file("dxf"))}>
                <FileDown />
                DXF
              </Button>
              {dwg && (
                <Button variant="raised" size="sm" onClick={() => save(file("dwg"))}>
                  <FileDown />
                  DWG
                </Button>
              )}
            </div>
            {/* Every sheet lies on its long side, and its lines take the colour of the words round it. */}
            <div role="img" aria-label={t("make.drawingOf", { name })} className="pane p-2">
              <div style={{ maskImage: `url("${file("svg")}")` }} className="aspect-[1.4142] w-full bg-foreground mask-contain mask-center mask-no-repeat" />
            </div>
          </div>
        )
      }
    </AppDialog>
  );
}
