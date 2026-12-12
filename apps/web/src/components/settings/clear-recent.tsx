import { ClearRow } from "@/components/settings/clear-row";

/** Empties the recent list. The workspace folders stay where they are. */
export function ClearRecent({ count }: { count: number }) {
  return (
    <ClearRow label="Recent list" description="Clearing the list never deletes a folder." action="Clear recent list" ask="Clear the recent list?" warning="Home forgets every workspace on it. The folders stay where they are, and you can open them again." route="workspaces/recent" cleared="Recent list cleared" empty={count === 0}>
      <p>{count === 0 ? "Empty" : `${count} ${count === 1 ? "workspace" : "workspaces"}`}</p>
    </ClearRow>
  );
}
