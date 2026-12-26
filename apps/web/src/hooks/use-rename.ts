"use client";

import { RenamedWorkspace } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ApiError, api } from "@/lib/api";
import { namesChanged } from "@/lib/module-signals";

type Named = {
  /** The helper's route of the thing, which takes `{ seen, name }`. */
  route: string;
  /** The name the screen shows now. */
  name: string;
  /** What else the route needs, such as this window's id. */
  more?: object;
  /** What to say once it has its new name. `kept` says why its folder still has the old one: see `RenamedWorkspace`. */
  said: (name: string, kept: RenamedWorkspace["kept"]) => string;
};

/**
 * Renames a module or a workspace, for `useAction`. It sends the name the screen showed, so a rename someone made first is
 * never overwritten: the helper refuses, the page loads the new name, and the next try renames it anyway.
 */
export function useRename({ route, name: seen, more, said }: Named) {
  const router = useRouter();
  return async (name: string) => {
    try {
      const renamed = await api.post(route, RenamedWorkspace.partial({ kept: true }), { ...more, seen, name });
      return () => {
        toast.success(said(renamed.name, renamed.kept ?? null));
        namesChanged();
        router.refresh();
      };
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "RENAMED_MEANWHILE") router.refresh();
      throw failure;
    }
  };
}

/** What a renamed workspace says, also when its folder couldn't follow. */
export const renamedWords = (name: string, kept: RenamedWorkspace["kept"]) => t(kept ? `shell.renameWorkspace.kept.${kept}` : "shell.renameWorkspace.done", { name });
