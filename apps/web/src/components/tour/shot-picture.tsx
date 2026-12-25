"use client";

import type { TourShot } from "@kinemate/schema";
import { useMoving } from "./quiet";
import type { CameraLine } from "./use-camera-line";
import { useLooked } from "./use-settled";
import { type PictureEnd, useShotPicture } from "./use-shot-pictures";

/**
 * The picture of a shot as its camera starts or ends, once it is drawn, and only where it shows. Those of
 * the chosen shot's card go `first`. A shot Kinemate made waits until the 3D view looked along it, so it
 * shows from its clear side at once. That never happens while the cycle plays, so then it shows as it was
 * made until the machine rests.
 */
export function usePicture(camera: CameraLine, shot: TourShot, end: PictureEnd, first = false) {
  const looked = useLooked(camera.looked, shot.id);
  const moving = useMoving();
  const framed = camera.known || camera.ghosts?.has(shot.id) ? shot : (looked ?? (moving ? shot : undefined));
  return useShotPicture(camera.pictures, `${camera.tourId}:${shot.id}:${end}`, framed ? camera.pictureKey(shot, end, framed) : null, () => camera.drawPicture(shot, end, framed), first);
}
