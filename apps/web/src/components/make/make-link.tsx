"use client";

import { MakeNews } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowLeft, PencilRuler } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Tool } from "@/components/model/stage-tools";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { changeHref, makeHref, moduleApi } from "@/lib/hrefs";

/** Whether Kinora made the machine of a module. Undefined until that is known, and always while Design is off: then nobody is asked. */
function useMade(workspaceId: string, moduleId: string): boolean | undefined {
  const [made, setMade] = useState<boolean>();
  useEffect(() => {
    if (!("make" in document.documentElement.dataset)) return;
    const stop = new AbortController();
    api.get(moduleApi(workspaceId, moduleId, "make"), MakeNews, stop.signal).then(
      ({ state }) => setMade(state.plan !== null),
      () => undefined,
    );
    return () => stop.abort();
  }, [workspaceId, moduleId]);
  return made;
}

/** The way from a module's 3D stage back to the plan of a machine Kinora made, or to change the design of any other machine. Motion has a button of its own back to the plan. */
export function MakeLink({ workspaceId, moduleId, hasMachine, onMotion }: { workspaceId: string; moduleId: string; hasMachine: boolean; onMotion: boolean }) {
  const made = useMade(workspaceId, moduleId);
  if (made === undefined || (made ? onMotion : !hasMachine)) return <span />;
  const [label, href] = made ? [t("make.openDesign"), makeHref(workspaceId, moduleId)] : [t("make.change.open"), changeHref(workspaceId, moduleId)];
  return (
    <div className="menu p-1 max-md:hidden">
      <Tool label={label} side="bottom" render={<Link href={href} className={buttonVariants({ variant: "quiet", size: "icon-sm" })} />}>
        <PencilRuler size={16} />
      </Tool>
    </div>
  );
}

/** From Motion back to the design, where Design has Open Motion. `small` where the row is short of room: its icon alone. */
export function OpenDesign({ workspaceId, moduleId, small }: { workspaceId: string; moduleId: string; small: boolean }) {
  if (!useMade(workspaceId, moduleId)) return null;
  return (
    <Link href={makeHref(workspaceId, moduleId)} aria-label={t("make.openDesign")} data-says={small ? t("make.openDesign") : undefined} className={buttonVariants({ variant: "raised", className: cn("max-md:hidden", small && "size-(--control) px-0") })}>
      {small ? <PencilRuler /> : <ArrowLeft />}
      {!small && <span>{t("make.openDesign")}</span>}
    </Link>
  );
}

/** The same way from the module's Overview, as one of its buttons. */
export function DesignLink({ workspaceId, moduleId }: { workspaceId: string; moduleId: string }) {
  return (
    <Link href={makeHref(workspaceId, moduleId)} className={buttonVariants({ variant: "raised", size: "sm" })}>
      <PencilRuler />
      <span>{t("make.openDesign")}</span>
    </Link>
  );
}
