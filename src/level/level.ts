import * as THREE from 'three';
import type { Game } from '../game';
import type { World } from '../core/physics';
import { Rng } from '../core/math';
import { button, coinGeo, coinHolesGeo, cutout, mesh, softBox, starShape, Stitcher } from '../art/geo';
import { C, fabric, plastic, thread } from '../art/materials';
import { pictureSign, type Device } from '../art/pictures';
import { Mope, Yarnail } from '../entities/enemies';
import { GoldButton, HalfwayFlag, Plant } from '../entities/items';
import { biscuitRow } from '../entities/biscuit';
import { Stack } from '../entities/stack';
import { Purse } from '../entities/purse';
import { RibbonRoll } from '../entities/ribbon';
import type { Enemy } from '../entities/entity';
import { HALF, LEVEL, POCKET_Z, UNDERCUT, type SpoolDef } from './current';
import { buildBasket } from './basketScenery';
import { buildFood } from './food';
import { buildPits } from './pits';
import { looseThread } from './kitten';
import { buildPocket, buildScenery } from './scenery';

const QUILTS: [string, 'felt' | 'weave' | 'knit' | 'denim' | 'rib', ('plain' | 'dots' | 'gingham' | 'stripes' | 'stars' | 'zigzag')?][][] = [
  [['#a9c26a', 'felt'], ['#8fb35c', 'felt', 'dots'], ['#c3d08a', 'weave'], ['#9dc08a', 'felt', 'gingham'], ['#b8c76f', 'knit'], ['#e4d9a4', 'weave', 'stripes']],
  [['#eab95c', 'felt'], ['#e8cf96', 'weave'], ['#dd9a52', 'felt', 'dots'], ['#f0d9a0', 'felt', 'gingham'], ['#d9ab6a', 'knit']],
  [['#eab4bd', 'felt'], ['#cfb4dc', 'felt', 'dots'], ['#f1d6c8', 'weave'], ['#dd95a7', 'felt', 'gingham'], ['#c3a3cf', 'knit'], ['#f3dfd0', 'weave', 'zigzag']],
  [['#93c9cc', 'felt'], ['#b6dcd2', 'weave'], ['#7fb6cf', 'felt', 'stars'], ['#a3d1c0', 'felt', 'gingham'], ['#88b9d8', 'knit'], ['#d8e6d2', 'weave', 'stripes']],
  // Picnic blankets: red checks, and blue.
  [['#e8776a', 'felt', 'gingham'], ['#f3e3c3', 'weave'], ['#ee8f80', 'felt', 'dots'], ['#f3e3c3', 'felt', 'gingham'], ['#e8776a', 'weave', 'stripes']],
  [['#6fa8cf', 'felt', 'gingham'], ['#f3e3c3', 'weave'], ['#8cbfe0', 'felt', 'dots'], ['#f3e3c3', 'felt', 'gingham']],
  // Knitting: oatmeal and rust, and heather.
  [['#e0c598', 'knit'], ['#d99a72', 'knit', 'stripes'], ['#ecdcb8', 'knit'], ['#c9b07a', 'rib'], ['#e6b28c', 'knit', 'dots']],
  [['#b9aed6', 'knit'], ['#d9cfe4', 'knit', 'stripes'], ['#a9c4bd', 'knit'], ['#c7b3cf', 'rib'], ['#e3dcd0', 'knit', 'dots']],
];

/** Builds the stage once, and re-spawns its living parts for each new game. */
export class Level {
  outdoors = new THREE.Group();
  pocket = new THREE.Group();
  /** Outdoor things that move for the whole game: the kitten, the zip. */
  live = new THREE.Group();
  /** Entities; emptied for each new game. */
  dynamic = new THREE.Group();
  coins: { x: number; y: number; z: number; got: boolean }[] = [];
  private signs: ((d: Device) => void)[] = [];
  private coinA: THREE.InstancedMesh;
  private coinB: THREE.InstancedMesh;
  private tmp = new THREE.Object3D();

  constructor(scene: THREE.Scene, private world: World) {
    scene.add(this.outdoors, this.pocket, this.live, this.dynamic);
    this.buildGround();
    this.buildStairs();
    this.buildSpools();
    this.buildProps();
    buildFood(this.outdoors, world);
    buildBasket(this.outdoors, world);
    buildScenery(this.outdoors);
    looseThread(this.outdoors);
    buildPits(this.outdoors);
    buildPocket(this.pocket, POCKET_Z);
    this.buildPocketSolids();
    this.setZone(false);

    this.coins = LEVEL.buttons.map(([x, y, z]) => ({ x, y, z, got: false }));
    this.coinA = new THREE.InstancedMesh(coinGeo, plastic(C.mustard, 0.3), this.coins.length);
    this.coinB = new THREE.InstancedMesh(coinHolesGeo, new THREE.MeshStandardMaterial({ color: '#6a3c12', roughness: 1, side: THREE.DoubleSide }), this.coins.length);
    this.coinA.castShadow = true;
    this.coinA.frustumCulled = this.coinB.frustumCulled = false;
    scene.add(this.coinA, this.coinB);

    // Nothing here ever moves, so skip matrix updates for it.
    for (const g of [this.outdoors, this.pocket]) {
      g.updateMatrixWorld(true);
      g.traverse((o) => (o.matrixAutoUpdate = false));
    }
  }

  setZone(pocket: boolean) {
    this.outdoors.visible = this.live.visible = !pocket;
    this.pocket.visible = pocket;
  }

  private buildGround() {
    const w = this.world;
    const st = new Stitcher();
    const rng = new Rng(7);
    const out = this.outdoors;
    const strata: [number, THREE.Material, string][] = [
      [0.55, fabric('corrugated', '#c08f58', { tile: 0.9 }), ''],
      [0.8, fabric('felt', '#9a5a49', { tile: 2.4 }), C.cream],
      [0.45, fabric('corrugated', '#cfa06a', { tile: 0.8 }), ''],
      [1.0, fabric('felt', '#6f4a5c', { tile: 2.4 }), C.pink],
      [0.5, fabric('corrugated', '#b5834d', { tile: 0.9 }), ''],
      [1.5, fabric('felt', '#4b3a56', { tile: 2.4 }), C.lilac],
    ];
    for (const g of LEVEL.ground) {
      w.box(g.x0, g.x1, -12, 0, g.z0, g.z1, 'ground');
      const len = g.x1 - g.x0;
      const nx = Math.max(1, Math.round(len / 3.4));
      const px = len / nx;
      const nz = Math.max(1, Math.round((g.z1 - g.z0) / 3.5));
      const pz = (g.z1 - g.z0) / nz;
      const pal = QUILTS[g.quilt];
      let last = -1;
      for (let i = 0; i < nx; i++)
        for (let k = 0; k < nz; k++) {
          let c = rng.int(0, pal.length - 1);
          if (c === last) c = (c + 1) % pal.length;
          last = c;
          const [col, kind, pattern] = pal[c];
          const x = g.x0 + (i + 0.5) * px;
          const z = g.z0 + (k + 0.5) * pz;
          out.add(mesh(softBox(px + 0.015, 0.6, pz + 0.015, 0.15, 3), fabric(kind, col, { pattern, ink: pattern ? 1.2 : 1, tile: kind === 'felt' ? 3 : undefined }), x, -0.3, z));
          st.rectTop(C.white, x - px / 2 + 0.2, x + px / 2 - 0.2, z - pz / 2 + 0.2, z + pz / 2 - 0.2, 0.01, 0.2, 0.15, 0.027);
        }
      // Layered card and felt below; only the front and left faces ever show.
      const joined = (x: number) => LEVEL.ground.some((o) => o !== g && o.z1 === g.z1 && (o.x0 === x || o.x1 === x));
      const back = g.z0 > -HALF ? g.z0 : Math.min(g.z0, -HALF - 11);
      const pitL = LEVEL.pits.some((p) => p.x1 === g.x0);
      const pitR = LEVEL.pits.some((p) => p.x0 === g.x1);
      const x0 = g.x0 + (pitL ? UNDERCUT : 0);
      const x1 = g.x1 - (pitR ? UNDERCUT : 0);
      let y = -0.45;
      strata.forEach(([h, m, thr], li) => {
        const inset = li % 2 ? 0.1 : 0.02;
        const parts = Math.ceil(len / 18);
        for (let i = 0; i < parts; i++) {
          const a = x0 + ((x1 - x0) * i) / parts + (i === 0 && !joined(g.x0) ? inset : 0);
          const b = x0 + ((x1 - x0) * (i + 1)) / parts;
          out.add(mesh(softBox(b - a, h, g.z1 - inset - back, 0.05, 2), m, (a + b) / 2, y - h / 2, (g.z1 - inset + back) / 2));
        }
        if (thr && !g.inner) {
          st.line(thr, new THREE.Vector3(x0 + 0.3, y - h * 0.5, g.z1 - inset + 0.01), new THREE.Vector3(x1 - 0.1, y - h * 0.5, g.z1 - inset + 0.01), new THREE.Vector3(0, 0, 1), 0.24, 0.17, 0.034);
          // Never on a wall facing a pit: a dashed line down a strip reads as a road.
          if (!pitL && !joined(g.x0)) st.line(thr, new THREE.Vector3(g.x0 + inset - 0.01, y - h * 0.5, back), new THREE.Vector3(g.x0 + inset - 0.01, y - h * 0.5, g.z1 - 0.3), new THREE.Vector3(-1, 0, 0), 0.24, 0.17, 0.034);
        }
        y -= h;
      });
      // Rolled hem along the front lip.
      const hem = mesh(new THREE.CapsuleGeometry(0.15, len - 0.3 + 0.2 * (+joined(g.x0) + +joined(g.x1)), 6, 12).rotateZ(Math.PI / 2), fabric('rib', C.cream, { repeat: [1, len / 2] }), (g.x0 + g.x1) / 2, -0.03, g.z1 + 0.02);
      if (!g.inner) out.add(hem);
      // Bright bias tape on both lips of every pit, so they read as level.
      for (const [x, s] of [[g.x0, -1], [g.x1, 1]]) {
        if (!(s < 0 ? pitL : pitR)) continue;
        out.add(mesh(new THREE.CapsuleGeometry(0.17, g.z1 - g.z0 - 0.1, 6, 12).rotateX(Math.PI / 2), fabric('rib', C.coral, { repeat: [1, 3.5] }), x + s * 0.02, -0.03, (g.z0 + g.z1) / 2));
      }
    }

    // Invisible side walls hug whatever width the path has at each x.
    // They are far thicker than any side area is deep, so none can be jumped past.
    const areas = [...LEVEL.ground, ...LEVEL.lawns];
    const THICK = 40;
    for (const l of LEVEL.lawns) w.box(l.x0, l.x1, -12, 0, l.z0, l.z1, 'ground');
    const cuts = [...new Set(areas.flatMap((g) => [g.x0, g.x1]))].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]];
      const here = areas.filter((q) => q.x0 <= a && q.x1 >= b);
      const z0 = Math.min(-HALF, ...here.map((q) => q.z0));
      const z1 = Math.max(HALF, ...here.map((q) => q.z1));
      w.box(a, b, -30, 60, z0 - THICK, z0, 'wall');
      w.box(a, b, -30, 60, z1, z1 + THICK, 'wall');
    }
    w.box(-11, -9, -30, 60, -THICK, THICK, 'wall');
    w.box(LEVEL.end, LEVEL.end + 2, -30, 60, -THICK, THICK, 'wall');

    st.build(out);
  }

  private buildStairs() {
    const at = new Map(LEVEL.stairs);
    const lanes = [-3, -2, -1, 0, 1, 2, 3];
    // No vowels, so the pile never spells anything by accident.
    const faces = ['S', 'T', 'M', 'C', 'R', '7', '★', '♥', 'B', 'D'];
    const inks = [C.coral, C.teal, C.mustard, C.denim, C.berry, C.leaf];
    const lists: THREE.Matrix4[][] = faces.map(() => []);
    for (const [x, h] of LEVEL.stairs) {
      this.world.box(x, x + 1, 0, h, -HALF, HALF, 'prop');
      const left = at.get(x - 1) ?? 0;
      for (let y = 0; y < h; y++)
        for (const z of lanes) {
          // Skip cubes no camera angle can see, but keep one below each seam so
          // the hollow inside never shows through as a black line.
          if (y < h - 1 && z !== 3 && y < left - 1) continue;
          const i = Math.abs((x * 7 + y * 13 + z * 5) ^ (x * y)) % faces.length;
          lists[i].push(new THREE.Matrix4().makeTranslation(x + 0.5, y + 0.5, z));
        }
    }
    const geo = softBox(0.985, 0.985, 0.985, 0.075, 3).clone();
    // World-unit UVs run -0.5..0.5 here; shift to 0..1 for the printed face.
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5);
    faces.forEach((f, i) => {
      if (!lists[i].length) return;
      const im = new THREE.InstancedMesh(geo, toyBlockMaterial(f, inks[i % inks.length], i), lists[i].length);
      lists[i].forEach((m, k) => im.setMatrixAt(k, m));
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      this.outdoors.add(im);
    });
  }

  /** A giant wooden thread spool, `h` high. */
  private spool(def: SpoolDef, i: number) {
    const cx = def.x + 1;
    const g = new THREE.Group();
    g.position.set(cx, 0, 0);
    const wood = fabric('wood', '#e6c290', { tile: 1.1 });
    const rim = (r: number) => new THREE.LatheGeometry([[0, 0], [r - 0.06, 0], [r, 0.05], [r, 0.2], [r - 0.06, 0.25], [0, 0.25]].map(([x, y]) => new THREE.Vector2(x, y)), 44);
    g.add(mesh(rim(0.97), wood), mesh(rim(0.93), wood, 0, def.h - 0.25));
    // Thread, wound a little fatter in the middle.
    const len = def.h - 0.5;
    const n = 24;
    const wound = Array.from({ length: n + 1 }, (_, k) => new THREE.Vector2(0.74 + Math.sin((k / n) * Math.PI) ** 0.5 * 0.07, (k / n) * len));
    g.add(mesh(new THREE.LatheGeometry(wound, 48), fabric('rib', def.color, { repeat: [0.5, len * 1.7] }), 0, 0.25));
    // Its loose end, tucked round the side and left dangling.
    const tail = [[-0.8, 0.62, 0.3], [-0.72, 0.6, 0.52], [-0.62, 0.42, 0.72], [-0.7, 0.2, 0.92], [-0.78, 0.03, 1.02], [-1.02, 0.03, 1.12], [-1.22, 0.03, 0.92]].map(([x, y, z]) => new THREE.Vector3(x, y + 0.02, z));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tail), 40, 0.035, 7), thread(def.color)));
    // Paper label with a star or a heart, and the small hole for the bobbin.
    const top = def.h + 0.002;
    g.add(mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.02, 40), fabric('cardboard', def.color, { tile: 1.6 }), 0, top), mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 40), fabric('cardboard', C.cream, { tile: 1.6 }), 0, top + 0.006));
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + i;
      const s = mesh(cutout(starShape(0.09, 0.5), 0.02, 0).rotateX(-Math.PI / 2), fabric('felt', def.color, { tile: 1 }), Math.cos(a) * 0.35, top + 0.02, Math.sin(a) * 0.35);
      s.rotation.y = -a;
      g.add(s);
    }
    const hole = mesh(new THREE.CircleGeometry(0.15, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3b2a24' }), 0, top + 0.022);
    hole.castShadow = false;
    g.add(hole);
    this.outdoors.add(g);
    this.world.box(cx - 0.9, cx + 0.9, 0, def.h, -0.9, 0.9, 'prop');
  }

  private cushions(parent: THREE.Object3D, x0: number, x1: number, z0: number, z1: number, h: number, seed: number) {
    const tints: [string, 'felt' | 'weave' | 'knit', ('dots' | 'gingham' | 'stripes' | 'plain')?][] = [
      ['#e9826a', 'weave'], ['#f3cf7a', 'felt', 'gingham'], ['#6fb3b0', 'felt', 'dots'], ['#c79bc4', 'knit'], ['#f0dcc0', 'weave', 'stripes'], ['#8fb072', 'felt'],
    ];
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    for (let i = 0; i < h; i++) {
      const [col, kind, pattern] = tints[(seed + i) % tints.length];
      const c = mesh(softBox(x1 - x0 + 0.02, 1.03, z1 - z0 - 0.02, 0.3, 5), fabric(kind, col, { pattern, ink: 1.22 }), cx, i + 0.5, cz);
      c.rotation.y = Math.sin(seed * 3 + i * 5) * 0.025;
      parent.add(c);
      // Corduroy piping around the waist of each cushion.
      const r = 0.045;
      const pipe = fabric('felt', C.cream, { tile: 1 });
      for (const s of [-1, 1]) {
        parent.add(mesh(new THREE.CapsuleGeometry(r, x1 - x0 - 0.5, 4, 8).rotateZ(Math.PI / 2), pipe, cx, i + 0.5, cz + (s * (z1 - z0)) / 2));
        parent.add(mesh(new THREE.CapsuleGeometry(r, z1 - z0 - 0.5, 4, 8).rotateX(Math.PI / 2), pipe, cx + (s * (x1 - x0)) / 2, i + 0.5, cz));
      }
    }
    if (h > 0) {
      const b = button(C.white, 0.17, C.coral);
      b.position.set(cx, h + 0.02, cz);
      parent.add(b);
      this.world.box(x0, x1, 0, h, z0, z1, 'prop');
    }
  }

  private buildSpools() {
    LEVEL.spools.forEach((t, i) => {
      this.spool(t, i);
      this.cushions(this.outdoors, t.x, t.x + 2, 0.98, HALF, t.front, i * 2);
      this.cushions(this.outdoors, t.x, t.x + 2, -HALF, -0.98, t.back, i * 2 + 3);
    });
    LEVEL.cushions.forEach(([x, z, h], i) => this.cushions(this.outdoors, x - 0.68, x + 0.68, z - 1.1, z + 1.1, h, i + 1));
  }

  private buildPocketSolids() {
    const w = this.world;
    const z = POCKET_Z;
    w.box(0, 18, -4, 0, z - HALF, z + HALF, 'ground');
    w.box(-2, 0, -4, 40, z - 6, z + 6, 'wall');
    w.box(18, 20, -4, 40, z - 6, z + 6, 'wall');
    w.box(-2, 20, -4, 40, z - 6, z - HALF, 'wall');
    w.box(-2, 20, -4, 40, z + HALF, z + 6, 'wall');
    this.cushions(this.pocket, 4.5, 7.9, z - 2, z + 2, 2, 2);
    this.cushions(this.pocket, 7.9, 11.3, z - 2, z + 2, 2, 4);
    this.cushions(this.pocket, 14.3, 16.1, z - HALF, z - 1.5, 2, 1);
    // The springy cushion that leads out, and the coins leaning on the wall: see `buildPocket`.
    w.box(14.7, 16.5, 0, 0.3, z + 0.6, z + 2.4, 'prop');
    for (const [x, top] of [[1.2, 1.2], [2.1, 1.05], [12.7, 1.2]]) w.box(x - 0.5, x + 0.5, 0, top, z - HALF, z - 3.1, 'prop');
  }

  private buildProps() {
    for (const s of LEVEL.signs) {
      const { root: g, show } = pictureSign(s.pic);
      this.signs.push(show);
      g.position.set(s.x, 0, s.z);
      g.rotation.y = -Math.PI / 4;
      this.outdoors.add(g);
    }
  }

  /** Redraws the signs to show the controls of the device in use. */
  setDevice(d: Device) {
    this.signs.forEach((show) => show(d));
  }

  /** Puts out purses, plants, enemies, pickups and loose buttons for a new game. */
  spawn(game: Game, golds: boolean[]) {
    this.dynamic.clear();
    LEVEL.purses.forEach((d, i) => game.spawn(new Purse(d, i, game)));
    for (const d of LEVEL.plants) game.spawn(new Plant(d));
    if (LEVEL.ribbon) game.spawn(new RibbonRoll(game));
    for (const r of LEVEL.biscuits ?? []) for (const b of biscuitRow(r, game)) game.spawn(b);
    for (const d of LEVEL.stacks ?? []) game.spawn(new Stack(d, game));
    this.coins.forEach((c) => (c.got = false));
    LEVEL.enemies.forEach((e, i) => {
      const o: Enemy = e.kind === 'mope' ? new Mope(e.x, e.y ?? 0, e.z, i) : new Yarnail(e.x, e.y ?? 0, e.z);
      game.spawn(o);
    });
    LEVEL.golds.forEach(([x, y, z], i) => {
      if (i !== LEVEL.ribbon?.gold) game.spawn(new GoldButton(i, x, y, z, golds[i]));
    });
    game.basket?.spawn();
    if (LEVEL.halfway) game.spawn(new HalfwayFlag(LEVEL.halfway.x, LEVEL.halfway.z, game));
  }

  collect(game: Game) {
    const p = game.player.body;
    const mid = p.pos.y + p.height / 2;
    for (const c of this.coins) {
      if (c.got || Math.abs(c.x - p.pos.x) > 0.85 || Math.abs(c.z - p.pos.z) > 0.85 || Math.abs(c.y - mid) > 0.45 + p.height / 2) continue;
      c.got = true;
      const at = new THREE.Vector3(c.x, c.y, c.z);
      game.fx.burst('spark', at, 5, 2.6);
      game.addButton();
    }
  }

  animate(t: number) {
    const o = this.tmp;
    this.coins.forEach((c, i) => {
      o.position.set(c.x, c.y + Math.sin(t * 2.6 + c.x) * 0.07, c.z);
      o.rotation.set(Math.PI / 2, t * 2.4 + c.x * 0.3, 0, 'YXZ');
      o.scale.setScalar(c.got ? 0.0001 : 0.31);
      o.updateMatrix();
      this.coinA.setMatrixAt(i, o.matrix);
      this.coinB.setMatrixAt(i, o.matrix);
    });
    this.coinA.instanceMatrix.needsUpdate = this.coinB.instanceMatrix.needsUpdate = true;
  }
}

/** Painted wooden alphabet block. */
function toyBlockMaterial(letter: string, ink: string, seed: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!;
  const rng = new Rng(seed + 90);
  c.fillStyle = '#edd0a0';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    c.strokeStyle = `rgba(150,95,45,${rng.range(0.05, 0.2)})`;
    c.lineWidth = rng.range(1, 3);
    c.beginPath();
    const y = rng.range(0, 256);
    c.moveTo(0, y);
    c.bezierCurveTo(80, y + rng.range(-8, 8), 170, y + rng.range(-8, 8), 256, y);
    c.stroke();
  }
  c.strokeStyle = ink;
  c.lineWidth = 17;
  c.strokeRect(25, 25, 206, 206);
  c.fillStyle = ink;
  c.font = '150px Chewy, "Fredoka Variable", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(letter, 128, 138);
  // Paint wear.
  for (let i = 0; i < 90; i++) {
    c.fillStyle = `rgba(240,214,168,${rng.range(0.15, 0.6)})`;
    c.fillRect(rng.range(15, 240), rng.range(15, 240), rng.range(1, 7), rng.range(1, 3));
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.68 });
}
