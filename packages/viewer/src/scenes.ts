import { DataTexture, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, LinearSRGBColorSpace } from "three";

/** The rooms that come as a photo of all around. "studio" is not one of them: it is built from code. */
export type PhotoScene = "workshop" | "warehouse" | "lab" | "hall" | "photo-studio";

// The photos are free (CC0), from Poly Haven, and come with the app in `@pmndrs/assets`. Nothing is
// fetched from the internet. Each is loaded only when someone picks it.
const PHOTOS: Record<PhotoScene, () => Promise<{ default: string }>> = {
  workshop: () => import("@pmndrs/assets/hdri/workshop.exr"),
  warehouse: () => import("@pmndrs/assets/hdri/warehouse.exr"),
  lab: () => import("@pmndrs/assets/hdri/lab.exr"),
  hall: () => import("@pmndrs/assets/hdri/hall.exr"),
  "photo-studio": () => import("@pmndrs/assets/hdri/studio.exr"),
};

/** The photo of `scene` as a texture that wraps all around, with its real brightness. */
export async function scenePhoto(scene: PhotoScene): Promise<DataTexture> {
  const [{ default: packed }, { EXRLoader }] = await Promise.all([PHOTOS[scene](), import("three/addons/loaders/EXRLoader.js")]);
  const bytes = Uint8Array.from(atob(packed.slice(packed.indexOf(",") + 1)), (letter) => letter.charCodeAt(0));
  const photo = new EXRLoader().setDataType(HalfFloatType).parse(bytes.buffer);
  const texture = new DataTexture(photo.data, photo.width, photo.height, photo.format, photo.type);
  texture.colorSpace = LinearSRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.mapping = EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}
