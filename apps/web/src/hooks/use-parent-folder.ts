"use client";

import { FolderListing } from "@kinemate/schema";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/**
 * The folder a new workspace goes in. It starts as the default folder, and is undefined until the helper has found it. When
 * the helper can't find it, it is empty and the person picks one with Change.
 */
export function useParentFolder() {
  const [parent, setParent] = useState<string>();
  useEffect(() => {
    api.get("folders", FolderListing).then(
      (listing) => setParent((chosen) => chosen ?? listing.path),
      () => setParent((chosen) => chosen ?? ""),
    );
  }, []);
  return [parent, setParent] as const;
}
