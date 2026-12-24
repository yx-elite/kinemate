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
  // The page says which language it shows, such as "zh-CN", so the app's menu is in it too.
  showsLanguage: (locale) => ipcRenderer.send("language", locale),
  // "darwin" or "win32": the page draws its top row for this system.
  platform: process.platform,
  // The window's buttons, for the top row the page draws.
  window: {
    // { maximised, fullScreen }
    state: () => ipcRenderer.invoke("window:state"),
    // Calls `listener(state)` when the window is maximised, restored or goes full screen. Returns a
    // function that stops listening.
    onState: (listener) => {
      const relay = (_event, state) => listener(state);
      ipcRenderer.on("window:state", relay);
      return () => ipcRenderer.off("window:state", relay);
    },
    minimise: () => ipcRenderer.invoke("window:minimise"),
    toggleMaximise: () => ipcRenderer.invoke("window:toggle-maximise"),
    close: () => ipcRenderer.invoke("window:close"),
  },
});
