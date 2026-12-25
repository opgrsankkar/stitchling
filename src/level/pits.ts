import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh } from '../art/geo';
import { C, thread } from '../art/materials';
import { Rng, smooth } from '../core/math';
import { HALF, LEVEL, UNDERCUT } from './current';

/**
 * Pits are seams that have ripped open. An orthographic camera gives no
 * perspective, so depth has to be drawn: the far wall sinks into darkness and
 * broken threads hang down it, which gives the eye a vertical to read.
 */
export function buildPits(root: THREE.Group) {
  const rng = new Rng(404);
  const back = -HALF - 11;
  const strands = new Map<string, THREE.BufferGeometry[]>();
  const yarn = (color: string, pts: [number, number, number][], r: number) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve, 10, r, 6);
    const l = strands.get(color);
    if (l) l.push(g);
    else strands.set(color, [g]);
  };

  for (const { x0: near, x1: far } of LEVEL.pits) {
    root.add(gloom(far + UNDERCUT - 0.01, back, HALF, -0.42, 5));
    // Between staircases the far wall is toy blocks, which would otherwise look
    // like just another step.
    const rise = LEVEL.stairs.find(([x]) => x === far)?.[1] ?? 0;
    if (rise) root.add(gloom(far - 0.02, -HALF, HALF, rise - 0.07, rise - 0.07));

    // Snapped threads dangling from the far lip.
    for (let z = back + 0.4; z < HALF - 0.1; z += z < -HALF ? rng.range(0.5, 1) : rng.range(0.2, 0.42)) {
      const len = rng.range(0.5, 1) * (rng.chance(0.3) ? 1.9 : 1);
      const x = far - 0.16;
      const top = z < -HALF ? -0.38 : -0.1;
      const curl = rng.range(-0.16, 0.16);
      yarn(rng.pick([C.coral, C.coral, C.cream, C.butter]), [[x + 0.1, top + 0.06, z], [x, top - len * 0.35, z + curl * 0.3], [x + 0.04, top - len * 0.75, z - curl * 0.4], [x - 0.02, top - len, z + curl]], rng.range(0.024, 0.036));
    }

    // A few stitches still holding on, sagging into the gap. The middle lane,
    // where most jumps happen, is left clear.
    const sag = 0.3 + (far - near) * 0.16;
    for (const z of [-9.5, -6.2, -3, -2.15, 2.2, 3.05]) {
      const skew = rng.range(-0.35, 0.35);
      const y = z < -HALF ? -0.3 : 0.08;
      const at = (t: number, drop: number): [number, number, number] => [near + (far - near) * t, y - drop * sag, z + skew * t];
      yarn(C.cream, [[near - 0.42, y - 0.06, z - 0.03], [near - 0.12, y + 0.07, z], at(0.25, 0.75), at(0.5, 1), at(0.75, 0.75), [far + 0.12, y + 0.07, z + skew], [far + 0.42, y - 0.06, z + skew + 0.03]], 0.034);
    }
  }
  for (const [color, list] of strands) root.add(mesh(mergeGeometries(list)!, thread(color)));
}

/** Darkness laid over a pit's far wall: heavier with depth, lifting at the open front. */
export function gloom(x: number, z0: number, z1: number, top: number, h: number) {
  const g = new THREE.PlaneGeometry(z1 - z0, h, 60, 24).rotateY(-Math.PI / 2);
  g.translate(x, top - h / 2, (z0 + z1) / 2);
  const p = g.attributes.position;
  const c = new THREE.Color('#1b1026');
  const rgba = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const deep = smooth((top - p.getY(i)) / 1.5);
    const inside = smooth((z1 - p.getZ(i)) / 1.8);
    rgba.set([c.r, c.g, c.b, (0.5 + 0.5 * deep) * (0.3 + 0.7 * inside)], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  return m;
}
