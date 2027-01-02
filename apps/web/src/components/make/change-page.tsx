"use client";

import { withEnds } from "@kinemate/make/given";
import type { MakeOptions, ModuleSummary, MotionFile, OpenedWorkspace, Placement } from "@kinemate/schema";
import { type Drawn, ModelPreview, type PreviewHandle, type PreviewState } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowRight, Box, FileDiff, FileDown, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBuilder } from "@/components/builder-state";
import type { ComparedFile } from "@/components/compare/compare-page";
import { SparklesIcon } from "@/components/icons/sparkles";
import type { PanelNames } from "@/components/model/panel-frame";
import { ErrorNote } from "@/components/error-note";
import { useFasteners } from "@/components/model/fasteners";
import { useFastenerHiding } from "@/components/model/use-fastener-hiding";
import { useHistory } from "@/components/model/use-history";
import { useSavedChoices } from "@/components/saved-choices";
import { still } from "@/components/still-icon";
import { Button, buttonVariants } from "@/components/ui/button";
import { useDark } from "@/hooks/use-dark";
import { useStageMarks } from "@/hooks/use-stage-marks";
import { compareHref, moduleApi } from "@/lib/hrefs";
import { ChangesList } from "./changes-list";
import { FastenerFoot } from "./fastener-rows";
import { ExportMenu, PartDrawing } from "./part-drawing";
import { MakeBox, useDraft } from "./make-box";
import { ReasonsPanel } from "./reasons-panel";
import { DoingNote, thoughtOf } from "./doing-note";
import { FOOT, isFresh, NoView, StageBars, TalkStage } from "./talk-stage";
import { usePlayback } from "./use-playback";
import { type Talk, useTalk } from "./use-talk";

const [CHANGES_ICON, REASONS_ICON] = [still(FileDiff), still(MessageCircleQuestion)];
const names = (): PanelNames => ({
  parts: { label: t("make.change.list.title"), icon: CHANGES_ICON },
  details: { label: t("make.change.why.title"), icon: REASONS_ICON },
  chat: { label: t("model.panels.chat"), icon: SparklesIcon },
});
/** How often the page looks whether the 3D model of the changed machine is made, in ms. */
const LOOKS_MS = 3000;
const NO_PATHS: readonly string[] = [];

/**
 * The Change page: you say what is different now, Kinora finds the smallest change to the machine, and programs carry it out and play the
 * cycle again. The machine shows as it is, with the parts that change marked, and from the moment it is built, as it became.
 */
export function ChangePage({ workspace, module, files, motion, placement }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: Pick<ModuleSummary, "id" | "name" | "revision">; files: ComparedFile[]; motion: MotionFile | null; placement: Placement }) {
  const dark = useDark();
  const router = useRouter();
  const { choices } = useSavedChoices();
  const { canEdit } = useBuilder();
  const talk = useTalk("change", workspace.id, module.id);
  const { state } = talk;
  const view = useRef<PreviewHandle>(null);
  const [shows, setShows] = useState<PreviewState>("loading");
  const [drawn, setDrawn] = useState<Drawn>();
  const [chosen, setChosen] = useState<number | null>(null);
  const [drawing, setDrawing] = useState<number | null>(null);
  useStageMarks({ drawn: shows === "ready" ? drawn : undefined, dark, backdropDark: dark });

  const stageNow = state?.stage ?? "start";
  const done = stageNow === "done" && state?.revision;
  const became = done ? files.find(({ id }) => id === done) : undefined;
  // The 3D model of the changed machine takes a moment more than its file.
  useEffect(() => {
    if (!done || became) return;
    const timer = setInterval(() => router.refresh(), LOOKS_MS);
    return () => clearInterval(timer);
  }, [done, became, router]);
  const file = became ?? files.find(({ id }) => id === (state?.from ?? module.revision)) ?? files[0];
  const ends = JSON.stringify(became ? (state?.change?.ends ?? []) : []);
  const plays = useMemo(() => motion && withEnds(motion, JSON.parse(ends) as { step: string; to: number }[]), [motion, ends]);
  const cycle = usePlayback(view, plays, shows === "ready");

  const fates = state?.fates;
  const marked = useMemo(() => (chosen !== null ? (fates?.[chosen]?.paths ?? NO_PATHS) : (fates ?? []).filter(({ product, what }) => !product && what !== "moves").flatMap(({ paths }) => paths)), [fates, chosen]);
  const { paths: fasteners } = useFasteners(moduleApi(workspace.id, module.id, `revisions/${file!.id}/fasteners`), file!.madeAt, useHistory(false));
  const hiding = useFastenerHiding(`km-hidden:${workspace.id}/${module.id}/change`, fasteners);
  // The one you chose shows, as long as it is chosen.
  const hidden = useMemo(() => {
    const own = new Set(chosen === null ? NO_PATHS : fates?.[chosen]?.paths);
    return own.size > 0 ? hiding.hidden.filter((path) => !own.has(path)) : hiding.hidden;
  }, [hiding.hidden, fates, chosen]);
  const few = useMemo(() => new Set(fasteners), [fasteners]);
  const pick = (path: string | null) => {
    const at = path === null ? -1 : (fates ?? []).findIndex(({ paths }) => paths.some((one) => one === path || one.startsWith(`${path}/`)));
    setChosen(at < 0 ? null : at);
  };
  const model = (name: "model.glb" | "model-far.glb") => `/api/${moduleApi(workspace.id, module.id, `revisions/${file!.id}/model/${name}`)}?made=${encodeURIComponent(file!.madeAt)}`;
  const sent = (kind: string, part?: number) => `/api/${moduleApi(workspace.id, module.id, "change/file")}?kind=${kind}${part === undefined ? "" : `&part=${part}`}`;
  const ours = (fates ?? []).some(({ product }) => !product);

  const actions = state && !state.running && (
    <>
      {stageNow === "plan" && ours && (
        <Button disabled={!canEdit} onClick={() => void talk.approve()}>
          {t("make.change.approve")}
        </Button>
      )}
      {done && (
        <>
          <ExportMenu
            files={[
              { label: t("make.change.downloads.machine"), icon: Box, href: sent("step") },
              { label: t("make.change.downloads.parts"), icon: FileDown, href: sent("zip") },
            ]}
          />
          {became && state.from && (
            <Link href={compareHref(workspace.id, module.id, { from: state.from, to: became.id })} className={buttonVariants({})}>
              <span>{t("make.change.compare")}</span>
              <ArrowRight />
            </Link>
          )}
        </>
      )}
    </>
  );

  return (
    <>
      <TalkStage
        workspace={workspace}
        module={module}
        talk={talk}
        names={names()}
        parts={<ChangesList state={state} chosen={chosen} onChoose={setChosen} onDrawing={setDrawing} fasteners={few} foot={<FastenerFoot hiding={hiding} paths={fasteners} />} />}
        details={<ReasonsPanel state={state} motion={motion} onChoose={pick} />}
        start={state && <ChangeStart talk={talk} options={state.options} error={state.error} disabled={!canEdit} names={[workspace.name, module.name]} />}
        hint={stageNow === "plan" && ours ? t("make.change.approveOrChange") : null}
        thought={state ? thoughtOf(state) : null}
        place={stageNow === "building" ? t("make.place", { step: t("make.places.changes"), n: 2, all: 2 }) : t("make.place", { step: t("make.places.plan"), n: 1, all: 2 })}
        actions={actions}
      >
        {(room) => (
          <>
            {file && (
              <ModelPreview
                ref={view}
                src={model("model.glb")}
                far={model("model-far.glb")}
                label={t("make.view", { name: module.name })}
                dark={dark}
                placement={placement}
                grid={choices.floorGrid}
                covered={room.covered.left}
                coveredRight={room.covered.right}
                coveredBottom={!state || isFresh(state) ? 190 : room.covered.bottom}
                marked={marked}
                hidden={hidden}
                motion={plays}
                motionOf={`${module.id}/${file.id}`}
                onPick={pick}
                onDrawn={setDrawn}
                onState={setShows}
                className={cn("absolute inset-0 touch-none transition-opacity duration-300", shows !== "ready" && "opacity-0")}
              />
            )}
            {shows === "failed" && <NoView />}
            {shows === "ready" && state && !isFresh(state) && <StageBars view={view} room={room} cycle={cycle} />}
            {state?.running && !isFresh(state) && <DoingNote room={room} state={state} over={FOOT} />}
          </>
        )}
      </TalkStage>
      <PartDrawing name={drawing === null ? null : (fates?.[drawing]?.name ?? "")} dwg={fates?.[drawing ?? -1]?.dwg} file={(kind) => sent(kind, drawing ?? undefined)} onClose={() => setDrawing(null)} />
    </>
  );
}

/** What is different now, asked at the foot, so the machine over it stays in sight. */
function ChangeStart({ talk, options, error, disabled, names }: { talk: Talk; options: MakeOptions; error: string | null; disabled: boolean; names: readonly string[] }) {
  const draft = useDraft();
  return (
    <div className="menu absolute inset-x-0 bottom-3 mx-auto flex h-fit w-[min(560px,calc(100%-2rem))] flex-col gap-4 p-3">
      <div className="flex flex-col gap-1 px-1.5 pt-1">
        <h2 className="text-sm font-semibold tracking-[-0.01em]">{t("make.change.title")}</h2>
        <p className="text-[13px] text-muted-foreground">{t("make.change.about")}</p>
      </div>
      <MakeBox draft={draft} options={options} busy={false} disabled={disabled} placeholder={t("make.change.example")} names={names} onOptions={talk.setOptions} onSend={talk.say} onStop={talk.stop} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
