"use client";

import { EYE_HEIGHT } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ArrowUp, Box, Plus, TriangleAlert, X } from "lucide-react";
import { dotsOnHover } from "@/components/action-menu";
import { Tool } from "@/components/model/stage-tools";
import { Field } from "@/components/motion/timeline/field";
import { PickMenu } from "@/components/motion/timeline/step-card";
import { NumberField } from "@/components/number-field";
import { Button } from "@/components/ui/button";
import type { CameraLine, ChosenWalk } from "./use-camera-line";
import type { Showcase } from "./use-showcase";
import { canAddPoint, canRemovePoint, goFurther, removePoint, turnPoint } from "./walk-edits";

/**
 * A walk on its shot's card: its points, each with what the camera looks at there, and how high the camera is
 * carried. Between two points stands what it goes through on the way, with **See through** to look through
 * it. You move the points on the machine: a click on a number goes there.
 */
export function WalkFields({ camera: line, walk: { camera, way, spots }, showcase, selected }: { camera: CameraLine; walk: ChosenWalk; showcase: Showcase; selected: { path: string; name: string } | null }) {
  const { pointed, setWalk } = line;
  const { points, eye } = camera;
  const things = showcase.lookChoices(points.flatMap(({ looks }) => looks ?? []), selected).map((choice) => ({ ...choice, icon: Box }));
  return (
    <div className="flex flex-col">
      <Field label={t("tour.walk.points")}>
        <span className="flex items-center justify-between text-muted-foreground">
          {t("tour.walk.looksAt")}
          {canAddPoint(camera) && (
            <Tool
              label={t("tour.walk.add")}
              render={
                <Button
                  variant="quiet"
                  size="icon-sm"
                  className="-mr-[7px]"
                  onClick={() => {
                    setWalk(goFurther);
                    line.showWalk();
                  }}
                />
              }
            >
              <Plus />
            </Tool>
          )}
        </span>
      </Field>
      {points.map(({ looks }, n) => (
        <div key={n} className="contents">
          <div className="group grid h-8 grid-cols-[6.125rem_minmax(0,1fr)] items-center gap-x-2" onPointerEnter={() => pointed.put(n)} onPointerLeave={() => pointed.put(null)}>
            <span className="flex items-center gap-1">
              <button type="button" aria-label={t("tour.walk.show", { number: n + 1 })} onClick={line.showWalk} className="point-mark focus-ring">
                {n + 1}
              </button>
              {canRemovePoint(camera) && (
                <Button variant="quiet" size="icon-sm" aria-label={t("tour.walk.remove", { number: n + 1 })} onClick={() => setWalk((walk) => removePoint(walk, n))} className={dotsOnHover}>
                  <X />
                </Button>
              )}
            </span>
            <PickMenu label={t("tour.walk.looksAtLabel", { number: n + 1 })} value={looks ?? ""} options={[{ value: "", label: t("tour.walk.ahead"), icon: ArrowUp }, ...things]} disabled={false} onChange={(next) => setWalk((walk) => turnPoint(walk, n, next || undefined))} className="w-full" />
          </div>
          {spots
            .filter(({ share }) => share >= way.shares[n]! && share < (way.shares[n + 1] ?? 0))
            .map((spot) => (
              <div key={spot.share} className="flex h-8 items-center gap-2">
                <span className="grid w-[22px] shrink-0 place-items-center">
                  <TriangleAlert aria-hidden size={14} className="text-bad" />
                </span>
                <span className="min-w-0 flex-1 truncate" data-says={line.spotWords(spot)}>
                  {line.spotWords(spot)}
                </span>
                <Button variant="link" size="sm" className="px-0 text-(length:--fs-row)" onClick={() => line.lookThrough(spot.paths)}>
                  {t("tour.walk.seeThrough")}
                </Button>
              </div>
            ))}
        </div>
      ))}
      <Field label={t("tour.walk.eyeHeight")}>
        <NumberField label={t("tour.walk.eyeHeight")} value={eye / 1000} unit={t("common.unit.metres")} least={EYE_HEIGHT.least / 1000} most={EYE_HEIGHT.most / 1000} onCommit={(metres) => setWalk((walk) => ({ ...walk, eye: Math.round(metres * 1000) }))} className="w-full" />
      </Field>
    </div>
  );
}
