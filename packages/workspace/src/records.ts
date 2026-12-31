import type { NumberedRecords } from "./fs/numbered-folders.ts";
import type { ModulePaths } from "./paths.ts";

/** source/rev01/revision.json, source/rev02/revision.json, … */
export const revisionsIn = (paths: ModulePaths): NumberedRecords => ({ parent: paths.source, prefix: "rev", width: 2, record: (id) => paths.revision(id).file });

/** versions/v001/version.json, versions/v002/version.json, … */
export const versionsIn = (paths: ModulePaths): NumberedRecords => ({
  parent: paths.versions,
  prefix: "v",
  width: 3,
  record: (id) => paths.version(id).file,
  deleted: (id) => paths.version(id).deleted,
});

/** proposals/p001/proposal.json, proposals/p002/proposal.json, … */
export const proposalsIn = (paths: ModulePaths): NumberedRecords => ({ parent: paths.proposals, prefix: "p", width: 3, record: (id) => paths.proposal(id).file });
