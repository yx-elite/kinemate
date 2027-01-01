import { Idle } from "@kinemate/design";
import { t } from "@kinemate/words";
import { catchKinemateError, KinemateError, loadHome, tryLoadSettings } from "@kinemate/workspace";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Frame } from "@/components/app-shell/frame";
import { HomeActions } from "@/components/home/home-actions";
import { HomeBoard } from "@/components/home/home-board";
import { PageHeader } from "@/components/page/page-header";
import { WidePage } from "@/components/page/wide-page";
import { HomePanel } from "@/components/panels/home-panel";
import { SettingsProblem } from "@/components/settings/settings-card";
import { buttonVariants } from "@/components/ui/button";

/** Home: every workspace as a folder. */
export default async function HomePage() {
  // On first start, choose how Kinemate talks to the AI. A broken settings file is explained here instead.
  const settings = await tryLoadSettings();
  if (!(settings instanceof KinemateError) && !settings.provider && !settings.welcomed) redirect("/welcome");
  const home = await catchKinemateError(loadHome());
  const { workspaces, lately } = home instanceof KinemateError ? { workspaces: [], lately: [] } : home;
  const last = workspaces.toSorted((a, b) => b.openedAt.localeCompare(a.openedAt))[0];

  return (
    <Frame
      panel={<HomePanel workspaces={workspaces.map(({ id, name }) => ({ id, name }))} lately={lately} />}
      title={t("home.title")}
      current={last ? { id: last.id, name: last.name, path: last.path } : null}
    >
      {workspaces.length > 0 ? (
        <HomeBoard cards={workspaces} />
      ) : (
        <WidePage>
          <PageHeader title={t("home.workspaces")} />
          {home instanceof KinemateError ? <SettingsProblem message={home.message} /> : <NoWorkspaces />}
        </WidePage>
      )}
    </Frame>
  );
}

function NoWorkspaces() {
  return (
    <section className="slot flex flex-col items-center gap-4 px-card py-16 text-center">
      <div className="card grid size-28 place-items-center overflow-hidden bg-(--fill-stage)">
        <Idle theme="light" size={92} decorative className="dark:hidden" />
        <Idle theme="dark" size={92} decorative className="hidden dark:block" />
      </div>
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-lg font-semibold tracking-tight">{t("home.empty.title")}</h2>
        <p className="max-w-[46ch] text-sm text-muted-foreground">{t("home.empty.detail")}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <HomeActions />
      </div>
      {/* Its words stand 16 px under the buttons. Its own box is higher than they are. */}
      <Link href="/library" className={buttonVariants({ variant: "link", className: "-my-1.5 gap-0.5" })}>
        {t("library.browse")}
        <ChevronRight aria-hidden className="size-3.5" />
      </Link>
    </section>
  );
}
