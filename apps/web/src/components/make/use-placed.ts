"use client";

import { type Part, type Resolved, resolvePlan, resolveSoFar } from "@kinemate/make";
import { MakeMeshFile, type MakePlan, type MakeState, type PartProgress } from "@kinemate/schema";
import type { MakeMesh, MakeShownPart } from "@kinemate/viewer";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { paintOf } from "./paint";

/** A plan, and every part of it in its place. */
export type Placed = { plan: MakePlan; machine: Resolved };

/** The plan with every part in its place, or nothing while it can't be placed. One that isn't `whole` yet shows what of it can stand already. */
export function usePlaced(plan: MakeState["plan"] | undefined, whole: boolean): Placed | null {
  // The plan comes again with each news. Only another plan is worked out again.
  const text = useMemo(() => JSON.stringify(plan ?? null), [plan]);
  return useMemo(() => {
    const read = JSON.parse(text) as MakeState["plan"];
    const machine = read && (whole ? resolvePlan(read) : resolveSoFar(read)).machine;
    return machine ? { plan: read, machine } : null;
  }, [text, whole]);
}

const numbers = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer;

/** The parts as the 3D view draws them: blocks first, and the real shape of each from the moment it is there. */
export function useShownParts(workspaceId: string, moduleId: string, machine: Resolved | null, parts: MakeState["parts"]): MakeShownPart[] {
  const [meshes, setMeshes] = useState<ReadonlyMap<string, MakeMesh>>(new Map());
  const wanted = Object.entries(parts).flatMap(([id, { state, mark }]) => (mark && state === "ready" ? [`${id} ${mark}`] : []));
  const missing = wanted.filter((key) => !meshes.has(key)).join("\n");
  const asked = useRef(new Set<string>());
  useEffect(() => {
    for (const key of missing.split("\n")) {
      if (!key || asked.current.has(key)) continue;
      asked.current.add(key);
      const [part = "", mark = ""] = key.split(" ");
      api
        .get(`${moduleApi(workspaceId, moduleId, "make/mesh")}?part=${part}&mark=${mark}`, MakeMeshFile)
        .then(({ points, normals, index, edges }) => {
          const mesh = { points: new Float32Array(numbers(points)), normals: new Float32Array(numbers(normals)), index: new Uint32Array(numbers(index)), edges: new Float32Array(numbers(edges)) };
          setMeshes((was) => new Map([...was, [key, mesh]]));
        })
        // Asked again with the next news.
        .catch(() => asked.current.delete(key));
    }
  }, [missing, workspaceId, moduleId]);

  // A part that didn't change keeps its object, so the 3D view makes only what did again.
  const states = JSON.stringify(Object.fromEntries(Object.entries(parts).map(([id, { state, mark }]) => [id, [state, mark]])));
  return useMemo(() => {
    const now = JSON.parse(states) as Record<string, [PartProgress["state"], string | null]>;
    return (machine?.parts ?? []).map((part) => shownOnce(part, now[part.id]?.[0] ?? "waiting", meshes.get(`${part.id} ${now[part.id]?.[1]}`) ?? null));
  }, [machine, states, meshes]);
}

const made = new WeakMap<Part, { state: PartProgress["state"]; mesh: MakeMesh | null; shown: MakeShownPart }>();
/** The same object as the last time for a part that is as it was. */
function shownOnce(part: Part, state: PartProgress["state"], mesh: MakeMesh | null): MakeShownPart {
  const last = made.get(part);
  if (last?.state === state && last.mesh === mesh) return last.shown;
  const shown = shownPart(part, state, mesh);
  made.set(part, { state, mesh, shown });
  return shown;
}

export const shownPart = (part: Part, state: PartProgress["state"], mesh: MakeMesh | null): MakeShownPart => ({
  id: part.id,
  name: part.name,
  ...paintOf(part),
  state: state === "ready" ? (mesh || part.kind === "product" ? "ready" : "block") : state === "fault" ? "fault" : state === "waiting" ? "block" : "drawing",
  blocks: part.blocks,
  mesh: part.kind === "product" ? null : mesh,
  copies: part.copies.map(({ id, place }) => ({ id, place })),
});
