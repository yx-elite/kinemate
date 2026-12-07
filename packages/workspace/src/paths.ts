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
    lock: path.join(folder, "lock.json"),
    lockBeats,
    /** The heartbeat of the lock with this token. */
    lockBeat: (token: string) => path.join(lockBeats, `${token}.json`),
    /** Made by the one person allowed to end the lock with this token. */
    lockEnding: (token: string) => path.join(lockBeats, `${token}.ending`),
  };
}
