import type * as THREE from "three";

/**
 * Keeps the graphics engine from setting its materials up again in the middle of every frame. It does
 * that whenever one material goes back and forth between two uses:
 *
 *  - A see-through material seen from both sides is drawn twice, back then front, and set up again each
 *    time. Once is enough for the glows, beams and flat pictures here.
 *  - Everything that throws a shadow shares one shadow material, single things and groups of copies
 *    alike. Groups get their own, and those with a color for each copy another.
 *
 * Call it once everything is built, before the opening frames are drawn.
 */
export function steadyMaterials(T: typeof import("three"), scene: THREE.Scene): () => void {
  const plain = new T.MeshDepthMaterial();
  const colored = new T.MeshDepthMaterial();
  scene.traverse((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.material) return;
    const mats = [mesh.material].flat() as THREE.Material[];
    for (const m of mats) if (m.side === T.DoubleSide) m.forceSinglePass = true;
    /* Leaves cut out of a picture need that picture in their shadow, which the engine sees to itself. */
    if (mesh.isInstancedMesh && !mesh.customDepthMaterial && mats.every((m) => !m.alphaTest && !m.alphaToCoverage)) mesh.customDepthMaterial = mesh.instanceColor ? colored : plain;
  });
  return () => {
    plain.dispose();
    colored.dispose();
  };
}
