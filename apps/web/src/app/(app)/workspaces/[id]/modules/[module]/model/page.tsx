import { guessUp, type ModuleSummary, type OpenedWorkspace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { currentRevision, listRevisions, NOTHING_CHOSEN, readLook, readPlacement, readVersion, switchMark, unlessNewer, VersionNotFoundError } from "@kinemate/workspace";
import { redirect } from "next/navigation";
import { ModelStage } from "@/components/model/model-stage";
import { modulePageHref } from "@/lib/hrefs";
import { ModuleFrame } from "../module-frame";

/**
 * The Model page: one STEP file of the module as a 3D stage, with its parts tree. It is the newest
 * revision, unless the address names another one the module has, as `?revision=rev01`. A part the
 * address names, as `?part=Line/Motor:1`, opens selected, and so do several, with one `part` each. With
 * `?view=look` it is the Look page: the same stage, with the scene, materials and quality settings beside it.
 * With `?view=motion` it is the Motion page: the same stage, with the chat that finds what moves.
 * There `&tour=open` opens the showcase tour's card, as the tour's button on Model and Look does.
 * With `?version=v003` it shows that saved version instead, read-only: its STEP file, motion, look
 * and placement, on all three pages. A version that isn't there, or was deleted meanwhile, leads to
 * the same page of the module as it is now. The switch beside the module's name says which of these
 * the stage shows, and leads to the others.
 */
type StagePage = "model" | "look" | "motion";

/** A version that isn't there, or was deleted, is nothing to view. */
const notFound = (error: unknown) => {
  if (error instanceof VersionNotFoundError) return null;
  throw error;
};

export default async function ModelPage({ params, searchParams }: PageProps<"/workspaces/[id]/modules/[module]/model">) {
  const { revision, view, part, version } = await searchParams;
  const page = view === "look" || view === "motion" ? view : "model";
  const text = (value: unknown) => (typeof value === "string" ? value : undefined);
  const parts = part === undefined ? [] : [part].flat();
  return (
    <ModuleFrame params={params} current={page} stage viewing={{ version: text(version), revision: text(revision) }} title={({ module }) => `${module.name} · ${t(`pages.${page}`)}`}>
      {({ workspace, module }) => stageOf({ workspace, module, page, asked: { revision: text(revision), parts, version: text(version) } })}
    </ModuleFrame>
  );
}

/** Reads what the stage shows, of the module as it is now or of the saved version the address names, and draws the stage. */
async function stageOf({ workspace, module, page, asked }: { workspace: OpenedWorkspace; module: ModuleSummary; page: StagePage; asked: { revision?: string; parts: string[]; version?: string } }) {
  const viewing = asked.version === undefined ? null : await readVersion(workspace.path, module.id, asked.version).catch(notFound);
  if (asked.version !== undefined && !viewing) redirect(modulePageHref(page, workspace.id, module.id));
  // Before the rest: when the module is switched while this reads, the page's saves are refused until it reads again.
  const on = await switchMark(workspace.path, module.id);
  // The page was read before that, so which STEP file the module is on is read again.
  const now = { ...module, revision: await currentRevision(workspace.path, module.id) };
  const [revisions, look, placement] = await Promise.all([listRevisions(workspace.path, module.id), viewing?.machine.look ?? unlessNewer(readLook(workspace.path, module.id), NOTHING_CHOSEN), viewing?.machine.placement ?? unlessNewer(readPlacement(workspace.path, module.id), NOTHING_CHOSEN)]);
  // A version shows its own STEP file or none, never another one under its name.
  const shown = viewing ? revisions.find((revision) => revision.id === viewing.version.revision) : (revisions.find((revision) => revision.id === asked.revision) ?? revisions.find((revision) => revision.id === now.revision));
  // The stage starts anew when it goes from a version to the module as it is now, or to another version: nothing of the one stays in the other.
  const files = revisions.map(({ id, fileName, importedAt, importedBy, waits }) => ({ id, fileName, importedAt, importedBy, waits }));
  return <ModelStage key={viewing?.version.id ?? "now"} workspace={workspace} module={now} revision={shown?.id ?? null} revisions={files} placement={{ chosen: placement, guess: guessUp(shown?.program), on }} light={look.light} quality={look.quality} background={look.background} style={look.style} materials={look.materials} views={look.views} arrows={look.arrows} tours={look.tours} parts={asked.parts} view={page} version={viewing?.version} />;
}
