import { BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, FrontSide, MeshStandardMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { beamAlong, dress } from "./finish-shaders.ts";

/** Where each point of `geometry` lies along its beam, and whether the beam is even. */
function along(geometry: ConeGeometry | CylinderGeometry | BoxGeometry, scale = new Vector3(1, 1, 1)) {
  const values = beamAlong(geometry.getAttribute("position"), scale);
  const position = geometry.getAttribute("position");
  return { values, position, even: values[1] === 1 };
}

describe("beamAlong", () => {
  it("starts a cone of light at its tip and fades toward its wide end", () => {
    // three.js stands a cone on the Y axis, its tip at the top.
    const { values, position, even } = along(new ConeGeometry(0.05, 1, 16));
    expect(even).toBe(false);
    for (let index = 0; index < position.count; index++) {
      const y = position.getY(index);
      expect(values[index * 2], `y ${y}`).toBeCloseTo(0.5 - y, 5);
    }
  });

  it("finds the tip at either end, and along the longest side", () => {
    const cone = new ConeGeometry(0.05, 2, 16).rotateZ(-Math.PI / 2);
    const { values, position } = along(cone);
    // Turned, the tip points along +X: points near it are at the start.
    for (let index = 0; index < position.count; index++) expect(values[index * 2]).toBeCloseTo((1 - position.getX(index)) / 2, 5);
  });

  it("fades a beam as thick at both ends toward both ends", () => {
    expect(along(new CylinderGeometry(0.01, 0.01, 1)).even).toBe(true);
    expect(along(new BoxGeometry(0.01, 0.4, 0.02)).even).toBe(true);
  });

  it("measures in metres, so a squeezed mesh finds its real longest side", () => {
    // Stored half a metre tall and a metre wide, but scaled back to 4 m tall: the beam runs up.
    const { values, position } = along(new BoxGeometry(1, 0.5, 0.1), new Vector3(1, 8, 1));
    for (let index = 0; index < position.count; index++) expect(values[index * 2]).toBeCloseTo((position.getY(index) + 0.25) * 2, 5);
  });
});

describe("dress", () => {
  it("makes glass and light see-through on both sides, and gives a solid back the CAD file's side", () => {
    const material = new MeshStandardMaterial();
    dress(material, "glass", FrontSide, false);
    expect(material).toMatchObject({ transparent: true, depthWrite: false, side: DoubleSide });
    expect(material.defines).toHaveProperty("KM_GLASS");
    dress(material, "light-beam", FrontSide, false);
    expect(material.defines).toHaveProperty("KM_BEAM");
    expect(material.defines).not.toHaveProperty("KM_GLASS");
    expect(material.toneMapped).toBe(false);
    expect(material.defines).not.toHaveProperty("KM_SOLID");
    dress(material, "paint", FrontSide, false);
    expect(material).toMatchObject({ transparent: false, depthWrite: true, opacity: 1, side: FrontSide, toneMapped: true });
    expect(Object.keys(material.defines!)).toEqual(["STANDARD", "KM_SOLID"]);
  });

  it("builds the shader again only when the way of drawing changes", () => {
    const material = new MeshStandardMaterial();
    dress(material, "paint", FrontSide, false);
    const built = material.version;
    dress(material, "steel", FrontSide, false);
    expect(material.version).toBe(built);
    dress(material, "checker-plate", FrontSide, false);
    expect(material.version).toBeGreaterThan(built);
  });

  it("draws the plain picture's glass and light as see-through colour, and its checker plate as a solid", () => {
    const material = new MeshStandardMaterial();
    dress(material, "glass", FrontSide, true);
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBeLessThan(1);
    // Glass shows no inside where a cut opens it: only a solid does, in this picture too.
    expect(Object.keys(material.defines!)).toEqual(["STANDARD"]);
    dress(material, "checker-plate", FrontSide, true);
    expect(material.transparent).toBe(false);
    expect(Object.keys(material.defines!)).toEqual(["STANDARD", "KM_SOLID"]);
    dress(material, "light-beam", FrontSide, true);
    expect(Object.keys(material.defines!)).toEqual(["STANDARD"]);
  });
});
