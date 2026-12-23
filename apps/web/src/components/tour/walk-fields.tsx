"use client";

import { EYE_HEIGHT } from "@kinemate/schema";
import { cn } from "cn";
import { ArrowUp, Box, Plus, TriangleAlert, X } from "lucide-react";
import { dotsOnHover } from "@/components/action-menu";
import { Row } from "@/components/look/parts";
import { Tool } from "@/components/model/stage-tools";
import { CONTROL, PickMenu } from "@/components/motion/timeline/step-card";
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
      <Row label="Points">
        <span className={cn(CONTROL, "justify-between font-normal text-muted-foreground")}>
          Looks at
          {canAddPoint(camera) && (
            <Tool
              label="Add a point"
              render={
                <Button
                  variant="quiet"
                  size="icon-sm"
                  className="-mr-1.5"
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
      </Row>
      {points.map(({ looks }, n) => (
        <div key={n} className="contents">
          <div className="group flex h-8 items-center gap-2" onPointerEnter={() => pointed.put(n)} onPointerLeave={() => pointed.put(null)}>
            <button type="button" aria-label={`Show point ${n + 1} on the machine`} onClick={line.showWalk} className="point-mark focus-ring">
              {n + 1}
            </button>
            {canRemovePoint(camera) && (
              <Button variant="quiet" size="icon-sm" aria-label={`Remove point ${n + 1}`} onClick={() => setWalk((walk) => removePoint(walk, n))} className={dotsOnHover}>
                <X />
              </Button>
            )}
            <PickMenu label={`What the camera looks at from point ${n + 1}`} value={looks ?? ""} options={[{ value: "", label: "Straight ahead", icon: ArrowUp }, ...things]} disabled={false} onChange={(next) => setWalk((walk) => turnPoint(walk, n, next || undefined))} className="ml-auto" />
          </div>
          {spots
            .filter(({ share }) => share >= way.shares[n]! && share < (way.shares[n + 1] ?? 0))
            .map((spot) => (
              <div key={spot.share} className="flex h-8 items-center gap-2 text-[13px]">
                <span className="grid w-[22px] shrink-0 place-items-center">
                  <TriangleAlert aria-hidden size={15} className="text-bad" />
                </span>
                <span className="min-w-0 flex-1 truncate" title={line.spotWords(spot)}>
                  {line.spotWords(spot)}
                </span>
                <Button variant="link" size="sm" className="px-0" onClick={() => line.lookThrough(spot.paths)}>
                  See through
                </Button>
              </div>
            ))}
        </div>
      ))}
      <Row label="Eye height">
        <span className={CONTROL}>
          <NumberField label="Eye height" value={eye / 1000} unit="m" least={EYE_HEIGHT.least / 1000} most={EYE_HEIGHT.most / 1000} onCommit={(metres) => setWalk((walk) => ({ ...walk, eye: Math.round(metres * 1000) }))} />
        </span>
      </Row>
    </div>
  );
}
