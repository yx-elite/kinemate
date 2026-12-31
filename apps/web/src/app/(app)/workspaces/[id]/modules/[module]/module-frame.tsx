import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { catchInWords, inUsualOrder, KinemateError, loadSettings, ModuleNotFoundError, NewerFormatError, openWorkspaceById } from "@kinemate/workspace";
import type { ReactNode } from "react";
import { Frame } from "@/components/app-shell/frame";
import type { ModulePage } from "@/components/app-shell/nav";
import { BuilderProvider } from "@/components/builder-state";
import { OpenTab } from "@/components/desktop/use-tabs";
import { Missing } from "@/components/page/missing";
import { MissingCard } from "@/components/page/missing-card";
import { ModulePanel } from "@/components/panels/module-panel";
import type { Viewing } from "@/lib/hrefs";

type Loaded = { workspace: OpenedWorkspace; module: ModuleSummary };

/**
 * What every module page shares: the module panel and the builder state, or a message when the module can't open. When only
 * what one page reads can't be read, the message stands in that page's place, and the panel still leads to the others.
 */
export async function ModuleFrame({
  params,
  current,
  title,
  stage,
  viewing,
  children,
}: {
  params: Promise<{ id: string; module: string }>;
  current: ModulePage;
  title: (loaded: Loaded) => string;
  stage?: boolean;
  /** The saved version or the STEP file the stage shows, if any: the panel's stage pages keep showing it. */
  viewing?: Viewing;
  children: (loaded: Loaded) => ReactNode;
}) {
  const { id, module } = await params;
  // Next.js hands a page its id still encoded, unlike a helper route: "förderband" comes as "f%C3%B6rderband".
  const moduleId = decodeURIComponent(module);
  const workspace = await catchInWords(openWorkspaceById(id, moduleId));
  if (workspace instanceof KinemateError) return <Missing title={t("workspace.missing.module")} message={workspace.message} newer={workspace instanceof NewerFormatError} />;
  const found = workspace.modules.find((candidate) => candidate.id === moduleId);
  // Nothing is gone or damaged: its own files are of a newer Kinemate.
  if (workspace.broken.some((broken) => broken.newer && broken.folder === moduleId)) return <Missing title={t("workspace.missing.module")} message={t("builder.newer.cantOpenAbout")} newer />;
  if (!found) return <Missing title={t("workspace.missing.module")} message={new ModuleNotFoundError().message} />;
  const loaded = { workspace, module: found };
  // The STEP file the module is on is the module as it is now, whatever the address names.
  const shown = viewing?.revision === found.revision ? { version: viewing?.version } : viewing;

  const page = await catchInWords(Promise.resolve(children(loaded)));
  const settings = await loadSettings();
  const others = inUsualOrder(workspace.id, workspace.modules.filter((other) => other.id !== found.id), settings);

  return (
    <Frame
      panel={<ModulePanel workspace={{ id: workspace.id, name: workspace.name, path: workspace.path }} module={{ id: found.id, name: found.name }} others={others} current={current} viewing={shown} />}
      title={title(loaded)}
      stage={stage}
      current={{ id: workspace.id, name: workspace.name, path: workspace.path }}
    >
      <OpenTab workspace={workspace.id} module={found.id} name={found.name} workspaceName={workspace.name} />
      <BuilderProvider key={`${workspace.id}/${found.id}`} workspaceId={workspace.id} moduleId={found.id}>
        {page instanceof KinemateError ? <MissingCard title={t("workspace.missing.module")} message={page.message} newer={page instanceof NewerFormatError} /> : page}
      </BuilderProvider>
    </Frame>
  );
}
