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
  // The page says which theme it shows, "light", "dark" or "system", so Windows' own buttons on it are in it too.
  showsTheme: (theme) => ipcRenderer.send("theme", theme),
  // "darwin" or "win32": the page draws its top row for this system.
  platform: process.platform,
  // How the window stands, for the top row the page draws.
  window: {
    // { fullScreen }
    state: () => ipcRenderer.invoke("window:state"),
    // Calls `listener(state)` when the window goes full screen or comes back. Returns a function that
    // stops listening.
    onState: (listener) => {
      const relay = (_event, state) => listener(state);
      ipcRenderer.on("window:state", relay);
      return () => ipcRenderer.off("window:state", relay);
    },
  },
});
