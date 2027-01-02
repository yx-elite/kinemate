import { uiColors } from "@kinemate/design/tokens";
import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Group, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, OneMinusSrcAlphaFactor, ZeroFactor } from "three";
import { type Folded, type MakeSheet, type MakeSheetView, type SheetLine, standView } from "./make-build.ts";
import { lineLook, onlyLines } from "./make-lines.ts";
import type { LineLook } from "./styles/lines.ts";
import { LINE } from "./styles/outline.ts";

/** How the lines of the drawing look: as `plan-sheet` of the page draws them, so nobody sees one take over from the other. `wide` is in CSS pixels. */
const STYLES: Record<SheetLine, { wide: number; muted: boolean; strength: number }> = {
  body: { wide: LINE, muted: false, strength: 1 },
  detail: { wide: 0.75, muted: false, strength: 1 },
  product: { wide: 1, muted: true, strength: 1 },
  far: { wide: 1, muted: true, strength: 0.7 },
};
const KINDS = Object.keys(STYLES) as SheetLine[];

/** How strong a line in the ink is that looks as one in the quiet colour does on the `paper`. */
function quietOf(dark: boolean, paper: Color): number {
  const green = (hex: string) => new Color().setStyle(hex, LinearSRGBColorSpace).g;
  const { ink, muted } = uiColors[dark ? "dark" : "light"];
  return (paper.g - green(muted)) / (paper.g - green(ink));
}

/** After the grid, and before all that stands on it. */
const COVERS = -0.5;

/** The plan's drawing as it lies on the floor of the stage, in mm, and folds into the machine. */
export function createSheet(paper: Color) {
  const group = new Group();
  let sheet: MakeSheet | null = null;
  let views: { of: MakeSheetView; group: Group; lines: { kind: SheetLine; look: LineLook; mesh: Mesh }[]; covers: Mesh<BufferGeometry, MeshBasicMaterial> }[] = [];
  let dark = false;

  const paint = () => {
    const quiet = quietOf(dark, paper);
    for (const { lines } of views) for (const { kind, look } of lines) look.strength.value = STYLES[kind].strength * (STYLES[kind].muted ? quiet : 1);
  };
  /** The bodies of a view hide the grid under them, as their paper does on the page: they take away what is drawn there, and have no colour of their own. */
  const coversOf = (bodies: Float32Array) => {
    const material = new MeshBasicMaterial({ side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneMinusSrcAlphaFactor });
    // As far away as can be, so it takes away only the grid, and never the machine that rises behind a view that still stands.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n\tgl_Position.z = gl_Position.w * 0.999999;");
    };
    const mesh = new Mesh(new BufferGeometry().setAttribute("position", new BufferAttribute(bodies, 3)), material);
    mesh.renderOrder = COVERS;
    mesh.frustumCulled = false;
    return mesh;
  };
  const drop = () => {
    for (const one of views) {
      one.group.removeFromParent();
      one.covers.geometry.dispose();
      one.covers.material.dispose();
      for (const { mesh } of one.lines) mesh.geometry.dispose();
    }
    views = [];
  };

  return {
    group,
    show(next: MakeSheet | null) {
      if (next === sheet) return;
      drop();
      sheet = next;
      group.visible = next !== null;
      views = (next?.views ?? []).map((of) => {
        const own = new Group();
        own.matrixAutoUpdate = false;
        const lines = KINDS.filter((kind) => of.lines[kind].length > 0).map((kind) => {
          const look = lineLook("drawing", { value: 1 }, { wide: STYLES[kind].wide / LINE, bare: true, all: true });
          return { kind, look, mesh: onlyLines(of.lines[kind], look) };
        });
        const covers = coversOf(of.bodies);
        own.add(covers, ...lines.map(({ mesh }) => mesh));
        group.add(own);
        return { of, group: own, lines, covers };
      });
      paint();
    },
    /** Folds it as far as `folded` says. `over` has its top view lie over the machine that rises out of it, and not under it. */
    fold({ walls, leave, floor, solid }: Folded, over: boolean) {
      if (!sheet) return;
      for (const { of, group: own, lines, covers } of views) {
        const top = of.id === "top";
        const shows = top ? floor : leave;
        // What rises out of the top view covers the floor itself.
        covers.material.opacity = top ? 1 - solid : leave;
        covers.visible = covers.material.opacity > 0;
        own.visible = shows > 0;
        standView(sheet, of, walls, own.matrix.elements);
        own.matrixWorldNeedsUpdate = true;
        for (const { look } of lines) {
          look.there.value = shows;
          look.through.value = over && top ? 1 : 0;
        }
      }
    },
    setDark(next: boolean) {
      dark = next;
      paint();
    },
    dispose: drop,
  };
}
