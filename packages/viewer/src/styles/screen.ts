import {
  AdditiveBlending,
  AlwaysDepth,
  BufferGeometry,
  type Camera,
  Color,
  ConstantAlphaFactor,
  CustomBlending,
  DepthTexture,
  Float32BufferAttribute,
  HalfFloatType,
  Mesh,
  NearestFilter,
  NoBlending,
  NormalBlending,
  OneMinusConstantAlphaFactor,
  PerspectiveCamera,
  type RenderTargetOptions,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { SCREEN_VERTEX } from "./shaders.ts";

/** How a pass meets what is there: in its place, also in its `depth`, added to it, laid over it, or mixed into it by its `blendAlpha`. */
const MEETS = {
  replace: { blending: NoBlending },
  depth: { blending: NoBlending, depthTest: true, depthFunc: AlwaysDepth, depthWrite: true },
  add: { blending: AdditiveBlending },
  over: { blending: NormalBlending },
  mix: { blending: CustomBlending, blendSrc: ConstantAlphaFactor, blendDst: OneMinusConstantAlphaFactor },
} as const;

/** Light for each colour, in more steps than a screen has, and how much of the picture is there. */
const LIGHT = { type: HalfFloatType, depthBuffer: false } as const;

/** What draws the passes that cover a whole picture, and keeps the pictures they draw into. */
export function createScreen(renderer: WebGLRenderer) {
  // One triangle over the whole picture, drawn by each pass's own shader.
  const triangle = new BufferGeometry().setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new Mesh<BufferGeometry, ShaderMaterial>(triangle);
  mesh.frustumCulled = false;
  const alone = new Scene().add(mesh);
  alone.matrixWorldAutoUpdate = false;
  const flat = new PerspectiveCamera();
  const passes: ShaderMaterial[] = [];
  let size = { width: 0, height: 0 };
  let coarse = 1;
  let pictures = new Map<string, WebGLRenderTarget>();
  const nothing = new Color(0, 0, 0);
  const cleared = new Color();

  const forget = () => {
    for (const target of pictures.values()) target.dispose();
    pictures = new Map();
  };
  return {
    /** A pass with its own shader and what that reads. */
    pass(fragmentShader: string, uniforms: Record<string, unknown>, meets: keyof typeof MEETS = "replace") {
      const made = new ShaderMaterial({
        vertexShader: SCREEN_VERTEX,
        fragmentShader,
        uniforms: Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }])),
        depthTest: false,
        depthWrite: false,
        transparent: meets !== "replace" && meets !== "depth",
        toneMapped: false,
        ...MEETS[meets],
      });
      passes.push(made);
      return made;
    },
    /** Has the graphics chip make the shaders of `drawn`, which draw into pictures, and of `shown`, which draw on the canvas, beside the page. */
    warm(drawn: readonly ShaderMaterial[], shown: readonly ShaderMaterial[]) {
      for (const [some, into] of [[drawn, this.guide], [shown, null]] as const) {
        renderer.setRenderTarget(into);
        for (const pass of some) {
          mesh.material = pass;
          renderer.compile(alone, flat);
        }
      }
      renderer.setRenderTarget(null);
    },
    /** Draws `pass` over all of `into`, or the canvas, with `values` for what it reads. */
    cover(pass: ShaderMaterial, into: WebGLRenderTarget | null, values: Record<string, unknown> = {}) {
      for (const [name, value] of Object.entries(values)) pass.uniforms[name]!.value = value;
      mesh.material = pass;
      renderer.setRenderTarget(into);
      renderer.autoClear = false;
      renderer.render(alone, flat);
      renderer.autoClear = true;
    },
    /** Draws `scene` as `eye` sees it into `into`, see-through where nothing is. With `keepDepth` only what stands before the solids already there. */
    draw(scene: Scene, eye: Camera, into: WebGLRenderTarget, keepDepth = false) {
      renderer.getClearColor(cleared);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(nothing, 0);
      renderer.setRenderTarget(into);
      renderer.autoClearDepth = !keepDepth;
      renderer.render(scene, eye);
      renderer.autoClearDepth = true;
      renderer.setClearColor(cleared, alpha);
    },
    /** How big the pictures are, in pixels. Another size throws the old ones away. Says whether it changed. */
    resize(width: number, height: number) {
      if (width === size.width && height === size.height) return false;
      forget();
      size = { width, height };
      return true;
    },
    get size() {
      return size;
    },
    /** The picture called `name`, made the first time it is asked for: as big as the view, or `share` of it. `more` says how, only then. */
    picture(name: string, more?: (width: number, height: number) => RenderTargetOptions, share = 1) {
      const [width, height] = [size.width, size.height].map((side) => Math.max(1, Math.ceil(side * share))) as [number, number];
      const found = pictures.get(name);
      if (found?.width === width && found.height === height) return found;
      found?.dispose();
      const made = new WebGLRenderTarget(width, height, { ...LIGHT, ...more?.(width, height) });
      pictures.set(name, made);
      return made;
    },
    /** How many of the view's pixels the guide has along one side, as a share: fewer while an outline moves on a computer that needs help. */
    set coarse(share: number) {
      coarse = share;
    },
    get coarse() {
      return coarse;
    },
    /** The guide: what each pixel shows, and how far away it is, for the passes to read. A coarse one stands beside the whole one, so neither is made again each time the view stops. */
    get guide() {
      return this.picture(coarse < 1 ? "guide coarse" : "guide", (width, height) => ({ depthBuffer: true, depthTexture: new DepthTexture(width, height, UnsignedIntType), minFilter: NearestFilter, magFilter: NearestFilter }), coarse);
    },
    /** Throws the pictures away. They are made again when a pass asks for them. */
    forget() {
      forget();
      size = { width: 0, height: 0 };
    },
    dispose() {
      forget();
      triangle.dispose();
      for (const pass of passes) pass.dispose();
    },
  };
}
export type Screen = ReturnType<typeof createScreen>;
