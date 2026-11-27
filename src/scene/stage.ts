import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { matTexture, rulerTexture } from './textures';
import { CENTER } from './frame';

export interface Pose { pos: THREE.Vector3; target: THREE.Vector3; }

/** Hero shot: the textbook viewpoint (x toward the viewer's lower left, y right, z up), a little closer. */
export const HERO: Pose = { pos: new THREE.Vector3(3.95, 3.75, 7.75), target: new THREE.Vector3(0, 1.1, 0) };
/** Textbook figure: same direction, long lens, nearly flat. */
/** Narrow screens: the same shot, closer. */
export const HERO_NARROW: Pose = { pos: HERO.target.clone().add(HERO.pos.clone().sub(HERO.target).multiplyScalar(0.74)), target: HERO.target.clone().add(new THREE.Vector3(0, 0.12, 0)) };
export const hero = () => (innerWidth <= 980 ? HERO_NARROW : HERO);
export const FIGURE: Pose = { pos: new THREE.Vector3(3.6, 3.15, 8.6), target: new THREE.Vector3(0, CENTER.y, 0) };

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Product-photo lighting on a dark bench (the RP2040 bench recipe): soft hemisphere, one warm key
 * with soft shadows, a cool rim, a room environment for reflections. No bloom.
 */
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
  controls: OrbitControls;
  labels = new CSS2DRenderer();
  insetL = 296; insetR = 372;
  /** extra seconds to keep rendering after the last change (damping, fades) */
  private hot = 2;
  private tickers = new Set<(dt: number) => boolean | void>();
  private clock = new THREE.Clock();
  private tween: { from: Pose; to: Pose; t: number; dur: number; done?: () => void } | null = null;
  /** freeze the real clock (tests): frames advance only through advance() */
  manual = false;

  constructor(public host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.labels.domElement.className = 'labels-layer';
    host.appendChild(this.labels.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
    this.scene.environmentIntensity = 0.62;
    this.scene.background = new THREE.Color('#0d1216');
    this.scene.fog = new THREE.Fog('#0d1216', 14, 34);

    this.scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1a130c, 0.45));
    const key = new THREE.DirectionalLight(0xfff0dc, 1.6);
    key.position.set(3.2, 7.5, 3.6); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 2, far: 16 });
    key.shadow.bias = -0.0003; key.shadow.normalBias = 0.015; key.shadow.radius = 5;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffe2c2, 0.25); fill.position.set(-5, 2.5, 4); this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0x7fb2ff, 0.55); rim.position.set(-3.5, 3.2, -5); this.scene.add(rim);

    // the bench: cutting mat (5 cm tiles) and a 30 cm ruler
    const mt = matTexture(); mt.repeat.set(16, 16);
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ map: mt, roughness: 0.92, metalness: 0 }));
    mat.rotation.x = -Math.PI / 2; mat.receiveShadow = true;
    this.scene.add(mat);
    const ruler = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.22), new THREE.MeshStandardMaterial({ map: rulerTexture(30), transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    ruler.rotation.x = -Math.PI / 2; ruler.rotation.z = 0.32; ruler.position.set(0.7, 0.002, 1.95);
    this.scene.add(ruler);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.6; this.controls.maxDistance = 14;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.screenSpacePanning = true;
    this.controls.rotateSpeed = 0.7;
    this.controls.addEventListener('change', () => this.wake());
    this.jump(HERO);

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => { if (!this.manual) this.frame(Math.min(0.05, this.clock.getDelta())); else this.clock.getDelta(); });
    document.addEventListener('visibilitychange', () => this.wake());
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    const w = Math.max(10, r.width), h = Math.max(10, r.height);
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    // keep the instrument whole on narrow screens
    this.camera.fov = Math.max(30, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(15)) * 1.45 / this.camera.aspect)));
    // centre the instrument in the space between the floating panels
    if (w > 980) this.camera.setViewOffset(w, h, (this.insetR - this.insetL) / 2, 0, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.wake();
  }

  wake(seconds = 1.2) { this.hot = Math.max(this.hot, seconds); }
  onTick(fn: (dt: number) => boolean | void) { this.tickers.add(fn); }

  fly(to: Pose, dur = 1.4, done?: () => void) {
    if (reduce) { this.jump(to); done?.(); return; }
    this.tween = { from: { pos: this.camera.position.clone(), target: this.controls.target.clone() }, to, t: 0, dur, done };
    this.wake();
  }
  jump(to: Pose) { this.camera.position.copy(to.pos); this.controls.target.copy(to.target); this.controls.update(); this.wake(); }
  get flying() { return !!this.tween; }

  /** Deterministic stepping for screenshots and tests. */
  advance(seconds: number, step = 1 / 60) {
    const n = Math.max(1, Math.round(seconds / step));
    for (let i = 0; i < n; i++) this.frame(step, i === n - 1 ? 'force' : 'skip');
  }

  frame(dt: number, mode: 'auto' | 'force' | 'skip' = 'auto') {
    let busy = false;
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const e = tw.t < 0.5 ? 4 * tw.t ** 3 : 1 - Math.pow(-2 * tw.t + 2, 3) / 2;
      this.camera.position.lerpVectors(tw.from.pos, tw.to.pos, e);
      this.controls.target.lerpVectors(tw.from.target, tw.to.target, e);
      busy = true;
      if (tw.t >= 1) { this.tween = null; tw.done?.(); }
    }
    this.controls.update();
    for (const f of this.tickers) if (f(dt)) busy = true;
    if (busy) this.hot = Math.max(this.hot, 0.3);
    if (mode === 'skip') return;
    if (this.hot <= 0 && mode !== 'force') return;
    this.hot -= dt;
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}
