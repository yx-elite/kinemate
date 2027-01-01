import { t } from "@kinemate/words";
import { catchKinemateError, KinemateError, loadHome } from "@kinemate/workspace";
import { Frame } from "@/components/app-shell/frame";
import { LibraryBoard } from "@/components/library/library-board";
import { HomePanel } from "@/components/panels/home-panel";

/** The Library: machines to download and open. Its list comes from the internet, so the page asks for it once it is open. */
export default async function LibraryPage() {
  const home = await catchKinemateError(loadHome());
  const { workspaces, lately } = home instanceof KinemateError ? { workspaces: [], lately: [] } : home;
  return (
    <Frame panel={<HomePanel workspaces={workspaces.map(({ id, name }) => ({ id, name }))} lately={lately} />} title={t("library.title")}>
      <LibraryBoard />
    </Frame>
  );
}
