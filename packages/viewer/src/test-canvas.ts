import { vi } from "vitest";

// The overlays' shading is drawn on a canvas. Tests run without a browser, so a canvas that draws
// nothing stands in. A test that makes an overlay imports this file.
vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) });
