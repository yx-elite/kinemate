import path from "node:path";
import { t } from "@kinemate/words";
import { catchKinemateError, displayPath, KinemateError, moduleCards, openWorkspaceById } from "@kinemate/workspace";
import { cookies } from "next/headers";
import { Frame } from "@/components/app-shell/frame";
import { Missing } from "@/components/page/missing";
import { PageHeader } from "@/components/page/page-header";
import { WidePage } from "@/components/page/wide-page";
import { WorkspacePanel } from "@/components/panels/workspace-panel";
import { WorkspaceTitle } from "@/components/workspace-title";
import { ModuleBoard, NoModules } from "@/components/workspace/module-board";
import { moduleViewOf } from "@/components/workspace/module-views";
import { PAGE_COOKIES } from "@/lib/page-cookies";

export default async function WorkspacePage({ params }: PageProps<"/workspaces/[id]">) {
  const { id } = await params;
  // Opening the page counts as opening the workspace, so it moves to the top of the recent list.
  const workspace = await catchKinemateError(openWorkspaceById(id));
  if (workspace instanceof KinemateError) return <Missing title={t("workspace.missing.workspace")} message={workspace.message} />;

  const { name, path: root, broken } = workspace;
  const [modules, kept] = await Promise.all([moduleCards({ id, path: root }, workspace.modules), cookies()]);
  const view = moduleViewOf(kept.get(PAGE_COOKIES.modules)?.value);
  return (
    <Frame panel={<WorkspacePanel workspace={{ id, name, path: root }} modules={modules} />} title={name} stage={view === "showroom" && modules.length > 0} current={{ id, name, path: root }}>
      {modules.length + broken.length > 0 ? (
        <ModuleBoard key={id} workspace={{ id, name, path: root, folder: displayPath(path.dirname(root)) }} modules={modules} broken={broken} view={view} />
      ) : (
        <WidePage>
          <PageHeader title={<WorkspaceTitle workspace={{ id, name }} />} description={displayPath(root)} />
          <NoModules workspaceId={id} />
        </WidePage>
      )}
    </Frame>
  );
}
