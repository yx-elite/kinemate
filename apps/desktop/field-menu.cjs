const { Menu } = require("electron");
const { t } = require("./language.cjs");

/**
 * The system's own small menu for a right-click in a field you can write in, or on words you selected.
 * Where Kinemate opens a menu of its own, the page stops the click (`preventDefault`), so nothing comes here.
 */
function followFields(window) {
  const contents = window.webContents;
  contents.on("context-menu", (_event, { x, y, isEditable, selectionText, editFlags }) => {
    // Each does its work by itself, not by its Electron role: on a Mac the system decides when a role is off, not `editFlags`.
    const item = (label, enabled, click) => ({ label, enabled, click });
    // Apple says 拷贝 for Copy in Chinese, and Windows says 复制, as Kinemate's pages do.
    const copy = item(t(process.platform === "darwin" ? "desktop.menu.copy" : "common.copy"), editFlags.canCopy, () => contents.copy());
    const line = { type: "separator" };
    let items;
    if (isEditable) {
      items = [
        item(t("desktop.menu.undo"), editFlags.canUndo, () => contents.undo()),
        item(t("desktop.menu.redo"), editFlags.canRedo, () => contents.redo()),
        line,
        item(t("desktop.menu.cut"), editFlags.canCut, () => contents.cut()),
        copy,
        item(t("desktop.menu.paste"), editFlags.canPaste, () => contents.paste()),
        line,
        item(t("desktop.menu.selectAll"), editFlags.canSelectAll, () => contents.selectAll()),
      ];
    } else if (selectionText.trim() && editFlags.canCopy) items = [copy];
    // At the place of the click, which the page knows for the menu key of a keyboard too.
    if (items) Menu.buildFromTemplate(items).popup({ window, x, y });
  });
}

module.exports = { followFields };
