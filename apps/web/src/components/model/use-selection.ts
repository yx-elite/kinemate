import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { NOTHING, outermost, type Selection } from "./selection";
import { menuOpen } from "./stage-tools";

/** The longest the parts may make an address, as a server refuses one much longer. A longer selection stays out of it whole, never in part. */
const LONGEST = 6000;

/**
 * The selected parts and sub-assemblies, and ways to select one (`select`), several (`selectAll`) or none. It starts
 * as the parts the address names, and the address follows it with one `?part=` for each, so a copied link or a
 * reload opens with the same parts selected, also after a link to the other page of this stage, which
 * keeps the selection. The address changes in place: no page is loaded and Back never steps through
 * selections. Escape selects nothing, unless a menu or dialog is open, which Escape closes first.
 */
export function useSelection(start: readonly string[]) {
  const [selection, selectAll] = useState<Selection>(() => ({ paths: start, lead: start.at(-1) ?? null }));
  const { paths } = selection;
  const address = useSearchParams();
  useEffect(() => {
    const named = new URLSearchParams(paths.map((path) => ["part", path]));
    const wanted = named.toString().length > LONGEST ? [] : paths;
    if (JSON.stringify(address.getAll("part")) === JSON.stringify(wanted)) return;
    const next = new URL(window.location.href);
    next.searchParams.delete("part");
    for (const path of wanted) next.searchParams.append("part", path);
    window.history.replaceState(null, "", next);
  }, [address, paths]);
  const some = paths.length > 0;
  useEffect(() => {
    if (!some) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !menuOpen()) selectAll(NOTHING);
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, [some]);
  /** Those a change acts on: a part inside a selected sub-assembly goes with it. */
  const chosen = useMemo(() => outermost(paths), [paths]);
  return {
    selection,
    chosen,
    /** The one selected part or sub-assembly, or null for none or several: for what is about one part alone. */
    selected: chosen.length === 1 ? chosen[0] : null,
    select: (path: string | null) => selectAll(path === null ? NOTHING : { paths: [path], lead: path }),
    selectAll,
  };
}
