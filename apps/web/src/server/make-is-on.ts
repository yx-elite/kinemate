import type { ModuleRef } from "./module-ref";

/** Design is a trial: it shows, and its code is loaded, only where this is set. */
export const makeIsOn = () => process.env.KINEMATE_MAKE === "1";

/** Whether the machine in `module` was made with Kinora here, or begun. Never a fault: a page asks it only to show a way there. */
export const isMadeHere = async (module: ModuleRef): Promise<boolean> => {
  if (!makeIsOn()) return false;
  const made = await import("./make").then(({ makeOf }) => makeOf(module)).catch(() => null);
  return !!(made?.state.plan ?? made?.state.concept);
};
