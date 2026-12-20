const { contextBridge, ipcRenderer } = require("electron");

// What the page may ask of the app. The page checks for window.kinemateDesktop, so in a plain
// browser these simply aren't there.
contextBridge.exposeInMainWorld("kinemateDesktop", {
  // The version downloaded and waiting to be installed, or null.
  updateReady: () => ipcRenderer.invoke("update:ready"),
  // Calls `listener(version)` when a version is ready. Returns a function that stops listening.
  onUpdateReady: (listener) => {
    const relay = (_event, version) => listener(version);
    ipcRenderer.on("update:ready", relay);
    return () => ipcRenderer.off("update:ready", relay);
  },
  // Quits, installs the waiting version and opens it.
  restartToUpdate: () => ipcRenderer.invoke("update:restart"),
});
