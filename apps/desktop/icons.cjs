// Draws the app icons from the design package's SVG files (pnpm --filter @kinemate/design assets)
// into .cache/icons as 1024 px PNG files, the size the installer builder makes every other size from.
// Electron draws them, so the build needs no other picture program. Run: electron icons.cjs
const { app, BrowserWindow, nativeImage } = require("electron");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");

const SIZE = 1024;
const assets = path.join(__dirname, "..", "..", "packages", "design", "assets");
const out = path.join(__dirname, ".cache", "icons");

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  mkdirSync(out, { recursive: true });
  // The page draws each icon on a canvas and hands back the PNG, so the size never depends on the
  // window, which Windows keeps no taller than the screen.
  const window = new BrowserWindow({ show: false });
  await window.loadURL("about:blank");
  for (const system of ["mac", "windows"]) {
    const svg = readFileSync(path.join(assets, `app-icon-${system}.svg`)).toString("base64");
    const png = await window.webContents.executeJavaScript(`(async () => {
      const image = new Image();
      image.src = "data:image/svg+xml;base64,${svg}";
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: ${SIZE}, height: ${SIZE} });
      canvas.getContext("2d").drawImage(image, 0, 0, ${SIZE}, ${SIZE});
      return canvas.toDataURL("image/png");
    })()`);
    const image = nativeImage.createFromDataURL(png);
    const { width, height } = image.getSize();
    if (width !== SIZE || height !== SIZE) throw new Error(`The ${system} icon came out ${width}x${height}, not ${SIZE}x${SIZE}.`);
    writeFileSync(path.join(out, `${system}.png`), image.toPNG());
  }
  window.destroy();
  console.log(`Drew the app icons into ${out}.`);
  app.quit();
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
