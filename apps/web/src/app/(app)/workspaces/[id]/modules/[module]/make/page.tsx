import { t } from "@kinemate/words";
import { redirect } from "next/navigation";
import { MakePage } from "@/components/make/make-page";
import { moduleHref } from "@/lib/hrefs";
import { makeIsOn } from "@/server/make-is-on";
import { ModuleFrame } from "../module-frame";

/** The Make page: Kinora makes the machine of this module from words. A trial, only where it is turned on. */
export default function Make({ params }: PageProps<"/workspaces/[id]/modules/[module]/make">) {
  return (
    <ModuleFrame params={params} current="overview" stage title={({ module }) => t("make.pageTitle", { module: module.name })}>
      {({ workspace, module }) => {
        if (!makeIsOn()) redirect(moduleHref(workspace.id, module.id));
        return <MakePage workspace={{ id: workspace.id, name: workspace.name }} module={{ id: module.id, name: module.name }} />;
      }}
    </ModuleFrame>
  );
}
