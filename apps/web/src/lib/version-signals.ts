/**
 * Two short messages between the parts of a module's page that deal with versions, which sit far
 * apart: the lists of versions, the switch on the 3D stage, and the card that saves one.
 */
const CHANGED = "kinemate:versions-changed";
const SAVE = "kinemate:save-version";

const on = (name: string) => (hear: () => void) => {
  window.addEventListener(name, hear);
  return () => window.removeEventListener(name, hear);
};
const tell = (name: string) => () => void window.dispatchEvent(new Event(name));

/** Says that a version was saved, restored, deleted or got another note, so every list reads again. */
export const versionsChanged = tell(CHANGED);
/** Calls `hear` whenever the module's versions changed on this page. Returns how to stop. */
export const onVersionsChanged = on(CHANGED);

/** Asks the part of the page that owns the Save version card to open it, as the version keys do. */
export const askToSaveVersion = tell(SAVE);
/** Calls `hear` whenever something asks for the Save version card. Returns how to stop. */
export const onAskToSaveVersion = on(SAVE);
