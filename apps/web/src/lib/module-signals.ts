/**
 * Short messages between the parts of a module's page, which sit far apart: the lists of versions,
 * the switch on the 3D stage, the card that saves one, and every part that reads the module for itself.
 */
const CHANGED = "kinemate:versions-changed";
const SAVE = "kinemate:save-version";
const MODULE = "kinemate:module-changed";
const NAMES = "kinemate:names-changed";
const RUN = "kinemate:run-changed";

const on = (name: string) => (hear: () => void) => {
  window.addEventListener(name, hear);
  return () => window.removeEventListener(name, hear);
};
const tell = (name: string) => () => void window.dispatchEvent(new Event(name));

/** Says that a version was saved, restored, deleted or got another note, or that the module now differs from its versions, so every list reads again. */
export const versionsChanged = tell(CHANGED);
/** Calls `hear` whenever the module's versions changed on this page. Returns how to stop. */
export const onVersionsChanged = on(CHANGED);

/** Asks the part of the page that owns the Save version card to open it, as the version keys do. */
export const askToSaveVersion = tell(SAVE);
/** Calls `hear` whenever something asks for the Save version card. Returns how to stop. */
export const onAskToSaveVersion = on(SAVE);

const tellModule = tell(MODULE);
/**
 * Says that someone else changed the module while this window watched them build. Every part that
 * reads the module for itself reads again, and so does every list of versions.
 */
export function moduleChanged() {
  tellModule();
  versionsChanged();
}
/** Calls `hear` whenever someone else changed the module. Returns how to stop. */
export const onModuleChanged = on(MODULE);

/** Says that a module or a workspace was renamed, deleted or taken off your list in this window, so the desktop app's tabs follow at once. */
export const namesChanged = tell(NAMES);
/** Calls `hear` whenever a module or a workspace was renamed or went away in this window. Returns how to stop. */
export const onNamesChanged = on(NAMES);

/** Says that something happened in the run of Kinora's this page follows, so the signs of the modules follow at once. */
export const runChanged = tell(RUN);
/** Calls `hear` whenever something happened in the run this page follows. Returns how to stop. */
export const onRunChanged = on(RUN);
