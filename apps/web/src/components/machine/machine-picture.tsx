"use client";

import type { ModuleSummary } from "@kinemate/schema";
import { Boxes } from "lucide-react";
import dynamic from "next/dynamic";
import { type RefObject, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { useDark } from "@/hooks/use-dark";
import { useInSight } from "@/hooks/use-in-sight";
import { lessMotion } from "@/lib/glide";
import { MachineStill } from "./machine-still";
import { useMachineShot } from "./machine-shots";
import { useMachineLook } from "./use-machine";

/** How far out of sight a machine gets its picture already, in pixels: about one row of folders. */
const AHEAD = 250;
/** How long you point at a card before its machine starts to turn, in milliseconds, so crossing a page of them starts none. */
const RESTS_MS = 160;

/** The 3D view comes with the first machine you point at, so a page of pictures never waits for it. */
const LiveMachine = dynamic(() => import("./live-machine").then((found) => found.LiveMachine), { ssr: false });

/**
 * A module's machine in a small studio. It is a picture. While you point at the card around it (`data-turns`) it turns slowly
 * all the way round, and it goes back to its front when you leave, unless it is `still`. Only the one you point at is live, so a
 * page of hundreds costs no more than their pictures. A module with no machine yet has an empty place there.
 */
export function MachinePicture({ workspaceId, module, still, className }: { workspaceId: string; module: ModuleSummary; still?: boolean; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useInSight(box, { ahead: AHEAD, first: false });
  const shot = useMachineShot(workspaceId, module, { near });
  const [turns, setTurns] = usePointedAt(box, !still && !!shot);
  const [live, setLive] = useState<"never" | "drawn" | "gone">("never");
  const home = () => {
    setTurns("no");
    setLive((was) => (was === "drawn" ? "gone" : was));
  };
  return (
    <span ref={box} aria-hidden className={cn("studio", className)} data-empty={shot === null ? "" : undefined} data-waits={shot === undefined ? "" : undefined}>
      {/* The picture stays under the live machine. It goes once that one is all there, and is back at once when it leaves, so the tile never goes blank. */}
      {shot && <MachineStill shot={shot} className={live === "drawn" ? "opacity-0 delay-300" : live === "gone" ? "transition-none" : undefined} />}
      {shot && turns !== "no" && <Turning workspaceId={workspaceId} module={module} leaving={turns === "leaving"} onDrawn={() => setLive("drawn")} onHome={home} />}
      {shot === null && <Boxes strokeWidth={1.5} className="absolute inset-0 m-auto size-[28%] max-h-7 max-w-7 text-muted-foreground/70" />}
    </span>
  );
}

/** Whether a mouse rests on the card around `box`, and `leaving` from when it goes until the machine is home. */
function usePointedAt(box: RefObject<HTMLElement | null>, on: boolean) {
  const [state, setState] = useState<"no" | "yes" | "leaving">("no");
  useEffect(() => {
    const card = box.current?.closest<HTMLElement>("[data-turns]");
    if (!on || !card || lessMotion()) return;
    let timer: ReturnType<typeof setTimeout>;
    const enter = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      clearTimeout(timer);
      timer = setTimeout(() => setState("yes"), RESTS_MS);
    };
    const leave = () => {
      clearTimeout(timer);
      setState((was) => (was === "yes" ? "leaving" : was));
    };
    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", leave);
    return () => {
      clearTimeout(timer);
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", leave);
    };
  }, [box, on]);
  return [state, setState] as const;
}

/** The live machine over its picture. One you leave before it is there goes at once: its picture never went. */
function Turning({ workspaceId, module, leaving, onDrawn, onHome }: { workspaceId: string; module: ModuleSummary; leaving: boolean; onDrawn: () => void; onHome: () => void }) {
  const machine = useMachineLook(workspaceId, module);
  const shown = Boolean(machine?.shown);
  const dark = useDark();
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (leaving && !(live && shown)) onHome();
  }, [leaving, live, shown, onHome]);
  if (!machine?.shown) return null;
  return <LiveMachine workspaceId={workspaceId} moduleId={module.id} revision={machine.shown} look={machine.look} motion={null} dark={dark} leaving={leaving} onHome={onHome} onLive={setLive} onState={(state) => state === "ready" && onDrawn()} className="absolute inset-0" />;
}
