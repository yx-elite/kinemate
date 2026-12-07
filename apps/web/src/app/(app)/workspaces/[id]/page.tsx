import { catchKinemateError, displayPath, KinemateError, openWorkspaceById } from "@kinemate/workspace";
import { Frame } from "@/components/app-shell/frame";
import { Missing } from "@/components/page/missing";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { BackPanel } from "@/components/panels/back-panel";
import { WorkspacePanel } from "@/components/panels/workspace-panel";
import { ModuleRows, NoModules } from "@/components/workspace/module-rows";
import { AddModuleButton } from "@/components/workspace/workspace-actions";
import { workspaceHref } from "@/lib/hrefs";

export default async function WorkspacePage({ params }: PageProps<"/workspaces/[id]">) {
  const { id } = await params;
  // Opening the page counts as opening the workspace, so it moves to the top of the recent list.
  const workspace = await catchKinemateError(openWorkspaceById(id));
  if (workspace instanceof KinemateError) {
    return (
      <Frame panel={<BackPanel />} crumbs={[{ label: "Workspaces", href: "/" }, { label: "Can't open" }]}>
        <PageBody>
          <Missing title="Kinemate can't open this workspace" message={workspace.message} />
        </PageBody>
      </Frame>
    );
  }

  const { name, path, modules, broken } = workspace;
  return (
    <Frame
      panel={<WorkspacePanel workspace={{ id, name, path }} modules={modules} current="overview" />}
      crumbs={[{ label: "Workspaces", href: "/" }, { label: name, href: workspaceHref(id) }, { label: "Overview" }]}
      current={{ id, name }}
    >
      <PageBody>
        <PageHeader title={name} description={displayPath(path)} actions={modules.length + broken.length > 0 && <AddModuleButton workspaceId={id} />} />
        {modules.length + broken.length > 0 ? <ModuleRows workspaceId={id} modules={modules} broken={broken} /> : <NoModules workspaceId={id} />}
      </PageBody>
    </Frame>
  );
}
