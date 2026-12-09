import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { localCacheFolder } from "./paths.ts";
import { settingsPath } from "./settings-store.ts";

const platform = process.platform;
afterEach(() => {
  Object.defineProperty(process, "platform", { value: platform });
  vi.unstubAllEnvs();
});

const home = os.homedir();
it.each([
  ["win32", "LOCALAPPDATA", localCacheFolder, path.join(home, "AppData", "Local", "Kinemate", "Cache")],
  ["linux", "XDG_CACHE_HOME", localCacheFolder, path.join(home, ".cache", "Kinemate")],
  ["win32", "APPDATA", settingsPath, path.join(home, "AppData", "Roaming", "Kinemate", "settings.json")],
  ["linux", "XDG_CONFIG_HOME", settingsPath, path.join(home, ".config", "Kinemate", "settings.json")],
])("keeps Kinemate's files in the home folder on %s when %s is set but empty", (system, variable, where, expected) => {
  Object.defineProperty(process, "platform", { value: system });
  vi.stubEnv("KINEMATE_HOME", undefined);
  vi.stubEnv(variable, "");
  expect(where()).toBe(expected);
});
