import { t } from "@kinemate/words";
import { listDesigns, placesToBuild } from "@kinemate/workspace";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Frame } from "@/components/app-shell/frame";
import { DesignStart } from "@/components/make/design-start";
import { DesignsPanel } from "@/components/panels/designs-panel";
import { makeIsOn } from "@/server/make-is-on";

/** A new design, before its module, in the workspace of the address or the one used last. A trial, only where it is turned on. */
export default async function Design({ searchParams }: PageProps<"/design">) {
  if (!makeIsOn()) redirect("/");
  const { in: id, name = "" } = await searchParams;
  const places = await placesToBuild();
  const from = places.find((place) => place.id === id) ?? places[0] ?? null;
  return (
    <Frame
      // The page is there at once, and the list comes when every workspace is read.
      panel={
        <Suspense fallback={<DesignsPanel designs={null} />}>
          <RecentDesigns />
        </Suspense>
      }
      title={t("make.start.page")}
    >
      <DesignStart places={places} from={from} name={typeof name === "string" ? name : ""} />
    </Frame>
  );
}

const RecentDesigns = async () => <DesignsPanel designs={await listDesigns().catch(() => [])} />;
