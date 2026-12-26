import { type Object3D, LoadingManager } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Loads the model file at `src`, and the pictures packed inside it. Anything else it points at, such as
 * a web address in a file a teammate changed, never loads: the loader gets an empty picture.
 */
export async function loadModel(src: string): Promise<Object3D> {
  const inside = new LoadingManager().setURLModifier((url) => (url === src || url.startsWith("blob:") || url.startsWith("data:") ? url : "data:,"));
  const { scene } = await new GLTFLoader(inside).setMeshoptDecoder(MeshoptDecoder).loadAsync(src);
  return scene;
}
