import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { setSheen } from '../art/materials';
import { clamp, damp } from '../core/math';

const VIEW_NEAR = 1;
const VIEW_FAR = 140;
const CAM_DIST = 60;

/** `least` is only for auto: it is `low` with fewer pixels. */
export type Quality = 'high' | 'medium' | 'low' | 'least';
/** Most device pixels per CSS pixel, and most pixels along the short side of the screen. */
const SHARPNESS: Record<Quality, [ratio: number, lines: number]> = {
  high: [2, Infinity],
  medium: [1.35, Infinity],
  low: [1, 720],
  least: [1, 540],
};
/** Auto aims for 60 frames a second. This leaves room for a late frame or two. */
const AIM = 1 / 54;

const quadVert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** The camera is orthographic, so depth is linear and AO is cheap to do well. */
const aoFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDepth;
uniform vec2 uHalf;     // half extents of the view in world units
uniform vec2 uTexel;
uniform float uRange;   // far - near
float dist(vec2 uv) { return texture2D(tDepth, uv).x * uRange; }
vec3 pos(vec2 uv) { return vec3((uv * 2.0 - 1.0) * uHalf, -dist(uv)); }
float hash(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float d0 = dist(vUv);
  if (d0 > uRange * 0.97) { gl_FragColor = vec4(1.0); return; }
  vec3 p = pos(vUv);
  vec3 r = pos(vUv + vec2(uTexel.x, 0.0)) - p, l = p - pos(vUv - vec2(uTexel.x, 0.0));
  vec3 u = pos(vUv + vec2(0.0, uTexel.y)) - p, d = p - pos(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float rot = hash(gl_FragCoord.xy) * 6.2831853;
  float occ = 0.0;
  const int S = 14;
  for (int i = 0; i < S; i++) {
    float t = (float(i) + 0.5) / float(S);
    float a = rot + float(i) * 2.39996;
    float rad = 0.95 * t;
    vec3 v = pos(vUv + vec2(cos(a), sin(a)) * rad / uHalf * 0.5) - p;
    float vv = dot(v, v);
    float fall = max(0.0, 1.0 - vv / 1.3);
    occ += fall * max(0.0, dot(v, n) - 0.025) / (vv + 0.03) * 0.34;
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - occ * 2.4 / float(S), 0.0, 1.0)), 1.0);
}`;

/** Separable blur. Radius comes from tilt-shift distance, or is constant for AO. */
const blurFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform vec2 uDir;
void main() {
  vec4 s = vec4(0.0); float w = 0.0;
  for (int i = -5; i <= 5; i++) {
    float f = float(i);
    float g = exp(-f * f / 11.0);
    s += texture2D(tColor, vUv + uDir * f) * g; w += g;
  }
  gl_FragColor = s / w;
}`;

const finalFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tBlur;
uniform sampler2D tAO;
uniform float uUseAO;
uniform float uFocus;
uniform float uTilt;
uniform float uTime;
uniform float uMood;    // 0 = daylight, 1 = inside the pocket
uniform vec2 uIris;     // centre
uniform float uIrisR;
uniform float uAspect;
vec3 aces(vec3 x) {
  return clamp((x * (2.35 * x + 0.05)) / (x * (2.18 * x + 0.62) + 0.13), 0.0, 1.0);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  vec3 b = texture2D(tBlur, vUv).rgb;
  if (uUseAO > 0.5) {
    float ao = texture2D(tAO, vUv).r;
    c *= mix(vec3(0.40, 0.26, 0.30), vec3(1.0), ao);
    b *= mix(vec3(0.40, 0.26, 0.30), vec3(1.0), ao);
  }
  float t = smoothstep(0.17, 0.56, abs(vUv.y - uFocus)) * uTilt;
  c = mix(c, b, t);
  c += max(b - 1.05, 0.0) * 0.35;
  c = aces(c);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 1.13);
  c = mix(c, c * vec3(1.03, 1.0, 0.95), 0.6);
  vec2 q = vUv - 0.5; q.x *= mix(1.0, uAspect, 0.35);
  float vig = smoothstep(0.35, 0.95, length(q));
  c *= 1.0 - vig * mix(0.34, 0.7, uMood);
  // linear -> sRGB
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (hash(vUv + fract(uTime)) - 0.5) * 0.014;
  if (uIrisR < 3.0) {
    vec2 e = vUv - uIris; e.x *= uAspect;
    float a = atan(e.y, e.x);
    float edge = uIrisR * (1.0 + 0.035 * sin(a * 18.0));
    float r = length(e);
    vec3 cloth = vec3(0.16, 0.10, 0.17) * (0.93 + 0.07 * sin((vUv.x * uAspect + vUv.y) * 700.0));
    float stitch = step(0.45, fract(a * 14.0 / 3.14159)) * step(abs(r - edge - 0.022), 0.0035);
    cloth = mix(cloth, vec3(0.97, 0.88, 0.72), stitch * step(0.03, uIrisR));
    c = mix(c, cloth, smoothstep(edge - 0.002, edge + 0.002, r));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export interface Mood {
  bg: THREE.Color;
  sky: THREE.Color;
  ground: THREE.Color;
  sun: THREE.Color;
  sunI: number;
  hemiI: number;
  env: number;
  dark: number;
}

export const DAY: Mood = {
  bg: new THREE.Color('#9fd0dc'),
  sky: new THREE.Color('#dcecff'),
  ground: new THREE.Color('#d8a577'),
  sun: new THREE.Color('#ffe2b8'),
  sunI: 3.0,
  hemiI: 0.95,
  env: 0.32,
  dark: 0,
};
export const POCKET: Mood = {
  bg: new THREE.Color('#121a30'),
  sky: new THREE.Color('#8fa8ff'),
  ground: new THREE.Color('#4a3560'),
  sun: new THREE.Color('#ffe0bd'),
  sunI: 2.2,
  hemiI: 0.6,
  env: 0.16,
  dark: 1,
};

/** Renderer, lights, isometric camera and the post chain. */
export class Stage {
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, VIEW_NEAR, VIEW_FAR);
  renderer: THREE.WebGLRenderer;
  sun = new THREE.DirectionalLight();
  hemi = new THREE.HemisphereLight();
  /** Point the camera looks at. */
  focus = new THREE.Vector3();
  yaw = Math.PI / 4;
  yawTarget = Math.PI / 4;
  /** Classic isometric elevation: atan(1/sqrt 2). */
  pitch = Math.atan(Math.SQRT1_2);
  viewHeight = 11.6;
  zoom = 1;
  shakeAmt = 0;
  iris = 0;
  irisTarget = 4;
  irisCentre = new THREE.Vector2(0.5, 0.5);
  quality: Quality = 'high';
  mood = DAY;
  private rt!: THREE.WebGLRenderTarget;
  private aoA!: THREE.WebGLRenderTarget;
  private aoB!: THREE.WebGLRenderTarget;
  private blA!: THREE.WebGLRenderTarget;
  private blB!: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private aoMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private finalMat: THREE.ShaderMaterial;
  private time = 0;
  private oddFrame = false;
  /** Auto quality: the stretch being timed, how many in a row ran slow, and a rest after a change. */
  private auto = { t: 0, n: 0, slow: 0, rest: 1 };
  private halfW = 1;
  private halfH = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.background = DAY.bg.clone();
    this.scene.fog = new THREE.Fog(DAY.bg.clone(), CAM_DIST + 13, CAM_DIST + 44);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 3.2;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    const mk = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: quadVert, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.aoMat = mk(aoFrag, { tDepth: { value: null }, uHalf: { value: new THREE.Vector2() }, uTexel: { value: new THREE.Vector2() }, uRange: { value: VIEW_FAR - VIEW_NEAR } });
    this.blurMat = mk(blurFrag, { tColor: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.finalMat = mk(finalFrag, {
      tColor: { value: null }, tBlur: { value: null }, tAO: { value: null }, uUseAO: { value: 1 }, uFocus: { value: 0.5 }, uTilt: { value: 1 },
      uTime: { value: 0 }, uMood: { value: 0 }, uIris: { value: this.irisCentre }, uIrisR: { value: 0 }, uAspect: { value: 1 },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finalMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.setQuality('high');
    this.setMood(DAY);
    addEventListener('resize', () => this.resize());
  }

  setMood(m: Mood) {
    this.mood = m;
    (this.scene.background as THREE.Color).copy(m.bg);
    (this.scene.fog as THREE.Fog).color.copy(m.bg);
    this.hemi.color.copy(m.sky);
    this.hemi.groundColor.copy(m.ground);
    this.hemi.intensity = m.hemiI;
    this.sun.color.copy(m.sun);
    this.sun.intensity = m.sunI;
    this.scene.environmentIntensity = m.env;
    this.finalMat.uniforms.uMood.value = m.dark;
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.auto = { t: 0, n: 0, slow: 0, rest: 0.5 };
    this.oddFrame = false; // the next frame draws the shadows, whatever happens below
    setSheen(!this.frugal);
    const size = this.frugal ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.resize();
  }

  private get frugal() {
    return this.quality === 'low' || this.quality === 'least';
  }

  /**
   * Auto quality. Call with the real length of every frame, in seconds. Steps down until
   * the game holds 60 frames a second: at once when far off, after three slow seconds
   * when it is close, so that one hiccup does not cost any looks.
   */
  autoQuality(raw: number) {
    const a = this.auto;
    if (raw > 0.5 || this.quality === 'least') return; // that long is a hidden tab, not a slow frame
    if (a.rest > 0) { a.rest -= raw; return; }
    a.t += raw;
    a.n++;
    if (a.t < 1) return;
    const mean = a.t / a.n;
    a.t = a.n = 0;
    a.slow = mean > AIM ? a.slow + 1 : 0;
    if (a.slow < (mean > 1 / 40 ? 1 : 3)) return;
    // Medium only differs from high on screens with small pixels.
    const small = devicePixelRatio > SHARPNESS.medium[0];
    this.setQuality(this.quality === 'low' ? 'least' : this.quality === 'high' && small ? 'medium' : 'low');
  }

  resize() {
    const w = Math.max(1, innerWidth);
    const h = Math.max(1, innerHeight);
    const [ratio, lines] = SHARPNESS[this.quality];
    const dpr = Math.min(devicePixelRatio || 1, ratio, lines / Math.min(w, h));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    for (const t of [this.rt, this.aoA, this.aoB, this.blA, this.blB]) t?.dispose();
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.frugal ? 2 : 4 });
    this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    const small = (k: number, type: THREE.TextureDataType = THREE.HalfFloatType) =>
      new THREE.WebGLRenderTarget(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)), { type, depthBuffer: false });
    this.aoA = small(0.5, THREE.UnsignedByteType);
    this.aoB = small(0.5, THREE.UnsignedByteType);
    this.blA = small(0.5);
    this.blB = small(0.5);
    this.updateProjection();
  }

  private updateProjection() {
    const aspect = innerWidth / innerHeight;
    // Keep enough of the path visible on portrait screens.
    const vh = (aspect < 1 ? this.viewHeight * Math.min(1.55, 1.12 / aspect) : this.viewHeight) * this.zoom;
    this.halfH = vh / 2;
    this.halfW = this.halfH * aspect;
    this.camera.left = -this.halfW;
    this.camera.right = this.halfW;
    this.camera.top = this.halfH;
    this.camera.bottom = -this.halfH;
    this.camera.updateProjectionMatrix();
    this.finalMat.uniforms.uAspect.value = aspect;
  }

  shake(a: number) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  /** Projects a world point to 0..1 screen space (y up). */
  toScreen(p: THREE.Vector3, out = new THREE.Vector2()) {
    const v = p.clone().project(this.camera);
    return out.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
  }

  updateCamera(dt: number) {
    this.time += dt;
    this.yaw = damp(this.yaw, this.yawTarget, 6, dt);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.6);
    this.updateProjection();
    const cp = Math.cos(this.pitch);
    const off = new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const sh = this.shakeAmt * this.shakeAmt;
    const sx = Math.sin(this.time * 71) * sh;
    const sy = Math.sin(this.time * 93 + 1) * sh;
    this.camera.position.copy(this.focus).addScaledVector(off, CAM_DIST);
    this.camera.position.x += sx;
    this.camera.position.y += sy;
    this.camera.lookAt(this.focus.x + sx, this.focus.y + sy, this.focus.z);
    this.camera.updateMatrixWorld();

    // Snap the shadow frustum to whole texels so edges do not crawl.
    const reach = Math.max(this.halfW, this.halfH) * 1.25 + 4;
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - reach) > 0.01) {
      sc.left = sc.bottom = -reach;
      sc.right = sc.top = reach;
      sc.near = 1;
      sc.far = 90;
      sc.updateProjectionMatrix();
    }
    const texel = ((reach * 2) / this.sun.shadow.mapSize.x) * 4;
    const f = this.sun.target.position;
    f.set(Math.round(this.focus.x / texel) * texel, Math.round(this.focus.y / texel) * texel, Math.round(this.focus.z / texel) * texel);
    // Light from the upper left, over the camera's shoulder, so front faces read.
    this.sun.position.set(f.x - 17, f.y + 36, f.z + 9);
    this.iris = damp(this.iris, this.irisTarget, this.irisTarget > this.iris ? 1.9 : 5.5, dt);
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render() {
    const r = this.renderer;
    r.info.reset();
    // Redrawing the shadows is a second trip through the scene. Every other frame will do.
    this.oddFrame = !this.oddFrame;
    r.shadowMap.autoUpdate = !this.frugal;
    r.shadowMap.needsUpdate = this.oddFrame;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);

    const useAO = !this.frugal;
    const b = this.blurMat.uniforms;
    if (useAO) {
      const a = this.aoMat.uniforms;
      a.tDepth.value = this.rt.depthTexture;
      a.uHalf.value.set(this.halfW, this.halfH);
      a.uTexel.value.set(1 / this.aoA.width, 1 / this.aoA.height);
      this.pass(this.aoMat, this.aoA);
      b.tColor.value = this.aoA.texture;
      b.uDir.value.set(0.8 / this.aoA.width, 0);
      this.pass(this.blurMat, this.aoB);
      b.tColor.value = this.aoB.texture;
      b.uDir.value.set(0, 0.8 / this.aoA.height);
      this.pass(this.blurMat, this.aoA);
    }
    const spread = clamp(this.blA.height / 540, 0.6, 2.2) * 1.25;
    b.tColor.value = this.rt.texture;
    b.uDir.value.set(spread / this.blA.width, 0);
    this.pass(this.blurMat, this.blB);
    b.tColor.value = this.blB.texture;
    b.uDir.value.set(0, spread / this.blA.height);
    this.pass(this.blurMat, this.blA);

    const f = this.finalMat.uniforms;
    f.tColor.value = this.rt.texture;
    f.tBlur.value = this.blA.texture;
    f.tAO.value = this.aoA.texture;
    f.uUseAO.value = useAO ? 1 : 0;
    f.uTime.value = this.time;
    // Keep the sharp band of the tilt-shift on the hero.
    f.uFocus.value += (clamp(this.irisCentre.y, 0.36, 0.64) - f.uFocus.value) * 0.06;
    f.uIrisR.value = this.iris;
    this.pass(this.finalMat, null);
  }
}
