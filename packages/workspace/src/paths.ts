import path from "node:path";

/** Every workspace folder ends in this, such as "Line A.kinemate". */
export const WORKSPACE_SUFFIX = ".kinemate";

/** The folder a new workspace called `name` gets inside `parent`. */
export function workspaceFolder(parent: string, name: string): string {
  return path.join(parent, `${name}${WORKSPACE_SUFFIX}`);
}

/** True for a folder name or path that ends in .kinemate, in any case. */
export function isWorkspaceFolder(folder: string): boolean {
  return folder.toLowerCase().endsWith(WORKSPACE_SUFFIX);
}

/** Where everything in a workspace lives. No other file builds these paths. */
export function workspacePaths(root: string) {
  return {
    root,
    file: path.join(root, "workspace.json"),
    modules: path.join(root, "modules"),
    exports: path.join(root, "exports"),
  };
}

/** Where everything in one module lives. `moduleId` is the module's folder name. */
export function modulePaths(root: string, moduleId: string) {
  const folder = path.join(workspacePaths(root).modules, moduleId);
  const lockBeats = path.join(folder, "lock-beats");
  return {
    root: folder,
    file: path.join(folder, "module.json"),
    source: path.join(folder, "source"),
    cache: path.join(folder, "cache"),
    versions: path.join(folder, "versions"),
    /** One imported STEP file: `id` is its folder name, such as "rev01". */
    revision: (id: string) => ({
      folder: path.join(folder, "source", id),
      model: path.join(folder, "source", id, "model.step"),
      file: path.join(folder, "source", id, "revision.json"),
    }),
    /** One saved version: `id` is its folder name, such as "v001". */
    version: (id: string) => ({
      folder: path.join(folder, "versions", id),
      file: path.join(folder, "versions", id, "version.json"),
      /** A deleted version's version.json, renamed. Its folder stays, so its number is never used again. */
      deleted: path.join(folder, "versions", id, "deleted.json"),
    }),
    lock: path.join(folder, "lock.json"),
    lockBeats,
    /** The heartbeat of the lock with this token. */
    lockBeat: (token: string) => path.join(lockBeats, `${token}.json`),
    /** Claim number `claim` to end the lock with this token. Only one person can make each one. */
    lockEnding: (token: string, claim: number) => path.join(lockBeats, `${token}${ENDING}${claim}`),
    /** The claim number of `name`, a file in lock-beats/, or undefined when it is no claim on this token. */
    lockEndingClaim: (token: string, name: string) => {
      const claim = name.startsWith(`${token}${ENDING}`) ? name.slice(token.length + ENDING.length) : "";
      return /^\d+$/.test(claim) ? Number(claim) : undefined;
    },
  };
}

const ENDING = ".ending.";

export type ModulePaths = ReturnType<typeof modulePaths>;
