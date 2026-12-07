import { Idle } from "@kinemate/design";
import { catchKinemateError, KinemateError, listRecentCards } from "@kinemate/workspace";
import { Frame } from "@/components/app-shell/frame";
import { HomeActions } from "@/components/home/home-actions";
import { WorkspaceGrid } from "@/components/home/workspace-grid";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { HomePanel } from "@/components/panels/home-panel";
import { SettingsProblem } from "@/components/settings/settings-card";

export default async function HomePage() {
  const cards = await catchKinemateError(listRecentCards());
  const list = cards instanceof KinemateError ? [] : cards;
  const network = list.filter((card) => card.network).length;
  const count = `${list.length} ${list.length === 1 ? "workspace" : "workspaces"}`;
  const description = list.length === 0 ? "Start with your first machine." : network > 0 ? `${count}, ${network} on a network drive` : count;

  return (
    <Frame panel={<HomePanel recent={list.slice(0, 5).map(({ id, name, network }) => ({ id, name, network }))} atHome />} crumbs={[{ label: "Home" }]} current={list[0] ? { id: list[0].id, name: list[0].name } : null}>
      <PageBody>
        <PageHeader title="Workspaces" description={description} actions={list.length > 0 && <HomeActions />} />
        {cards instanceof KinemateError ? <SettingsProblem message={cards.message} /> : list.length > 0 ? <WorkspaceGrid cards={list} /> : <NoWorkspaces />}
      </PageBody>
    </Frame>
  );
}

function NoWorkspaces() {
  return (
    <section className="flex flex-col items-center gap-4 rounded-xl border border-dashed px-6 py-16 text-center">
      <div className="grid size-28 place-items-center rounded-xl bg-carbon">
        <Idle theme="dark" size={56} decorative />
      </div>
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-lg font-semibold tracking-tight">No workspaces yet</h2>
        <p className="max-w-[46ch] text-sm text-muted-foreground">
          A workspace is one folder for one machine. It holds the machine&apos;s modules, their STEP files and saved versions. Make one, or open a folder a colleague shared.
        </p>
      </div>
      <HomeActions />
    </section>
  );
}
