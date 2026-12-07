const KEY = "kinemate.window";
let unsaved: string | undefined;

/**
 * This browser window's id, so the helper can tell your windows apart. It lives in sessionStorage:
 * each tab has its own, and it lasts through a reload.
 */
export function windowId(): string {
  try {
    let id = sessionStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    // Storage can be turned off. Then the id lasts until the page reloads.
    return (unsaved ??= crypto.randomUUID());
  }
}
