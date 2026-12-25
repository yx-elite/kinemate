/**
 * While an input method puts a word together, as when you type Chinese, its keys belong to that word: Enter takes the
 * letters as they are, and Escape or an arrow works its own list. So no field, menu or shortcut hears them. Next.js runs
 * this file before the app draws, so this listener is the first of all.
 *
 * 229 is the key code of such a key. Safari says so after `isComposing` has already ended.
 */
window.addEventListener("keydown", (event) => (event.isComposing || event.keyCode === 229) && event.stopImmediatePropagation(), { capture: true });
