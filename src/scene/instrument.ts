// The instrument: a thin glass globe on an anodised base, a fixed brass equator ring engraved in φ,
// a brass meridian that turns to follow the state and is engraved in θ, a machined needle, and the
// teaching overlays (drop lines, angle arcs, rotation spindle, trace, ensemble, measurement axis).
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { type Vec3, anglesOf, norm, dot, unit, rotateVec, cross } from '../physics/qubit';
import { CENTER, R, toThree, toWorld } from './frame';
import { glassMaterial, graticuleMaterial } from './glass';
import { brushed, turned, equatorDial, meridianDial, nameplate, baseTop, knurl } from './textures';
import { ketHTML } from '../ui/ket';

const BRASS = '#c9a35f';
const brassMap = brushed('#f2f2f2', 0.09);
const M = {
  brass: new THREE.MeshStandardMaterial({ color: BRASS, map: brassMap, roughness: 0.34, metalness: 1 }),
  brassDark: new THREE.MeshStandardMaterial({ color: '#8f7442', map: brassMap, roughness: 0.5, metalness: 1 }),
  anod: new THREE.MeshStandardMaterial({ color: '#232a31', map: brushed('#e8e8e8', 0.06), roughness: 0.46, metalness: 0.65 }),
  alu: new THREE.MeshStandardMaterial({ color: '#c3c9cf', map: brushed('#f0f0f0', 0.1), roughness: 0.3, metalness: 1 }),
  steel: new THREE.MeshStandardMaterial({ color: '#c8cdd2', roughness: 0.22, metalness: 1 }),
  knurl: new THREE.MeshStandardMaterial({ color: '#b9bfc5', map: knurl(), roughness: 0.42, metalness: 1 }),
  rod: new THREE.MeshStandardMaterial({ color: '#efe0bb', roughness: 0.2, metalness: 0.95 }),
  bead: new THREE.MeshStandardMaterial({ color: '#f2c463', roughness: 0.18, metalness: 1, emissive: '#6a4510', emissiveIntensity: 0.55 }),
  pivot: new THREE.MeshStandardMaterial({ color: '#d9dde1', roughness: 0.12, metalness: 1 }),
  coral: new THREE.MeshStandardMaterial({ color: '#d9826b', roughness: 0.45, metalness: 0.25, emissive: '#5a2414', emissiveIntensity: 0.6, transparent: true }),
  teal: new THREE.MeshStandardMaterial({ color: '#5fd0c3', roughness: 0.35, metalness: 0.2, emissive: '#1c5a52', emissiveIntensity: 0.9, transparent: true }),
  ghost: new THREE.MeshStandardMaterial({ color: '#efe0bb', roughness: 0.3, metalness: 0.6, transparent: true, opacity: 0.38, depthWrite: false }),
};

export interface InstrumentView {
  r: Vec3;
  /** global rotation about z applied for the lab frame (radians) */
  labAngle: number;
  /** spindle: instantaneous axis (physics frame, unit), or null */
  axis: Vec3 | null;
  /** for a rigid rotation: the start vector and swept angle so far */
  sweep: { from: Vec3; angle: number } | null;
  ens?: Vec3[];
  mean?: Vec3;
  traceCount: number;
  measureAxis: Vec3 | null;
  measureOutcome: 1 | -1 | null;
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

function lab(v: Vec3, a: number): Vec3 { return a ? rotateVec(v, [0, 0, 1], a) : v; }

function lbl(html: string, cls: string, cx = 0, cy = 0.5): CSS2DObject {
  const el = document.createElement('div');
  el.className = cls;
  el.innerHTML = html;
  const o = new CSS2DObject(el);
  o.center.set(cx, cy);
  return o;
}

export class Instrument {
  root = new THREE.Group();
  meridian = new THREE.Group();
  private needle = new THREE.Group();
  private rod: THREE.Mesh;
  private bead: THREE.Mesh;
  private beadHalo: THREE.Mesh;
  private drop: THREE.Line; private foot: THREE.Line;
  private thetaArc: THREE.Line; private phiArc: THREE.Line;
  private spindle = new THREE.Group();
  private circle: THREE.Line;
  private sweepLine: Line2; private sweepGeo: LineGeometry;
  private wedge: THREE.Mesh;
  private cursor: THREE.Mesh;
  trace: Line2; private traceGeo: LineGeometry;
  meanTrace: Line2; private meanTraceGeo: LineGeometry;
  private ens: THREE.LineSegments; private ensTips: THREE.Points;
  private meanBead: THREE.Mesh; private meanRod: THREE.Mesh;
  private measure = new THREE.Group();
  private ghost = new THREE.Group(); private tomo = new THREE.Group();
  labels: CSS2DObject[] = [];
  angleLabels: CSS2DObject[] = [];
  tipLabel: CSS2DObject;
  private thetaLbl: CSS2DObject; private phiLbl: CSS2DObject;
  private mPlus: CSS2DObject; private mMinus: CSS2DObject;
  /** invisible pick sphere for dragging */
  pick: THREE.Mesh;
  private lastPhi = 0;
  private spindleA = 0; private measureA = 0;
  glassFront: THREE.Mesh; glassBack: THREE.Mesh;
  gratFront: THREE.Mesh; gratBack: THREE.Mesh;
  fade = 1;
  private lineMats: LineMaterial[] = [];

  constructor() {
    this.buildBase();
    this.buildRings();
    this.buildGlobe();
    this.buildNeedle();
    this.buildOverlays();
    this.buildLabels();
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !((o as THREE.Mesh).material as THREE.Material).transparent) { o.castShadow = true; o.receiveShadow = true; } });
    this.pick = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), new THREE.MeshBasicMaterial({ visible: false }));
    this.pick.position.copy(CENTER);
    this.root.add(this.pick);
  }

  // ------------------------------------------------------------------ static body
  private buildBase() {
    const body = new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(0.975, 0), new THREE.Vector2(0.995, 0.006), new THREE.Vector2(1.0, 0.02),
      new THREE.Vector2(1.0, 0.118),
    ].map((p) => p), 128);
    this.root.add(new THREE.Mesh(body, M.anod));
    const chamfer = new THREE.LatheGeometry([
      new THREE.Vector2(1.0, 0.118), new THREE.Vector2(0.992, 0.128), new THREE.Vector2(0.95, 0.156), new THREE.Vector2(0.936, 0.16),
    ], 128);
    this.root.add(new THREE.Mesh(chamfer, M.alu));
    // engraved top: bright metal shows through the anodising
    const topMat = new THREE.MeshStandardMaterial({ color: '#5f6369', map: baseTop(), roughness: 0.55, metalness: 0.6, envMapIntensity: 0.7 });
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.936, 128), topMat);
    top.rotation.x = -Math.PI / 2; top.position.y = 0.1601;
    this.root.add(top);
    // a thin recessed groove ring
    const groove = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.004, 6, 128), M.alu);
    groove.rotation.x = Math.PI / 2; groove.position.y = 0.161; this.root.add(groove);

    // curved nameplate on the front
    const plateMat = new THREE.MeshStandardMaterial({ map: nameplate(), roughness: 0.36, metalness: 0.85, color: '#e6cf9a' });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.0025, 1.0025, 0.066, 48, 1, true, 0.47 - 0.19, 0.38), plateMat);
    plate.position.y = 0.064; this.root.add(plate);
    // four plate screws
    for (const a of [0.47 - 0.175, 0.47 + 0.175]) for (const y of [0.042, 0.086]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 12), M.steel);
      s.rotation.x = Math.PI / 2; s.position.set(Math.sin(a) * 1.004, y, Math.cos(a) * 1.004);
      s.lookAt(new THREE.Vector3(Math.sin(a) * 2, y, Math.cos(a) * 2)); s.rotateX(Math.PI / 2);
      this.root.add(s);
    }

    // centre stem with a knurled collar and a bearing cup for the meridian pivot
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.27, 32), M.steel);
    stem.position.y = 0.16 + 0.135; this.root.add(stem);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.03, 48), M.alu);
    boss.position.y = 0.175; this.root.add(boss);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.07, 48), M.knurl);
    (collar.material as THREE.MeshStandardMaterial).map!.repeat.set(6, 1);
    collar.position.y = 0.245; this.root.add(collar);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.044, 0.05, 48), M.brass);
    cup.position.y = CENTER.y - 1.095 - 0.03; this.root.add(cup);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.16, 16), M.steel);
    pin.position.y = CENTER.y - 1.0 - 0.05; this.root.add(pin);
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 10, 32), M.brass);
    seat.rotation.x = Math.PI / 2; seat.position.y = CENTER.y - 0.997; this.root.add(seat);

    // three legs carry the equator ring
    for (const deg of [60, 180, 300]) {
      const phi = (deg * Math.PI) / 180;
      const dir = toThree([Math.cos(phi), Math.sin(phi), 0]);
      const a = dir.clone().multiplyScalar(0.8).setY(0.16);
      const b = dir.clone().multiplyScalar(1.23).setY(CENTER.y - 0.03);
      const mid = dir.clone().multiplyScalar(1.24).setY(0.75);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      this.root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.017, 12, false), M.brass));
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.022, 24), M.brass);
      foot.position.copy(a).setY(0.171); this.root.add(foot);
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), M.brass);
      clamp.position.copy(b).setY(CENTER.y - 0.035); clamp.lookAt(CENTER.clone().setY(clamp.position.y)); this.root.add(clamp);
    }
  }

  private buildRings() {
    // equator ring: extruded annulus with the φ scale on top
    const S = 1.3, r0 = 1.115, r1 = 1.25, depth = 0.03;
    const sh = new THREE.Shape(); sh.absarc(0, 0, r1, 0, Math.PI * 2, false);
    const hole = new THREE.Path(); hole.absarc(0, 0, r0, 0, Math.PI * 2, true); sh.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 256 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, CENTER.y - depth / 2, 0);
    const dial = equatorDial(S, r0, r1); dial.repeat.set(1 / (2 * S), 1 / (2 * S)); dial.offset.set(0.5, 0.5);
    const engraved = new THREE.MeshStandardMaterial({ color: '#b48a46', map: dial, roughness: 0.42, metalness: 1, envMapIntensity: 0.62 });
    this.root.add(new THREE.Mesh(g, [engraved, M.brass]));

    // meridian half-ring (θ scale), rotates about the vertical axis
    const m0 = 1.035, m1 = 1.098, md = 0.022, MS = 1.2;
    const half = new THREE.Shape();
    half.moveTo(0, m1); half.absarc(0, 0, m1, Math.PI / 2, -Math.PI / 2, true);
    half.lineTo(0, -m0); half.absarc(0, 0, m0, -Math.PI / 2, Math.PI / 2, false); half.closePath();
    const mg = new THREE.ExtrudeGeometry(half, { depth: md, bevelEnabled: false, curveSegments: 160 });
    mg.translate(0, 0, -md / 2);
    this.meridian.add(new THREE.Mesh(mg, M.brass));
    const face = new THREE.ShapeGeometry(half, 160);
    const fFront = meridianDial(MS, m0, m1, false), fBack = meridianDial(MS, m0, m1, true);
    for (const t of [fFront, fBack]) { t.repeat.set(1 / MS, 1 / (2 * MS)); t.offset.set(0, 0.5); }
    const front = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ color: BRASS, map: fFront, roughness: 0.36, metalness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
    front.position.z = md / 2 + 0.0004;
    const back = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ color: BRASS, map: fBack, roughness: 0.36, metalness: 1, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: -1 }));
    back.position.z = -md / 2 - 0.0004;
    this.meridian.add(front, back);
    // pole bearings
    const north = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.05, 40), M.brass);
    north.position.set(0, 1.098 + 0.02, 0); this.meridian.add(north);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.042, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.brass);
    knob.position.set(0, 1.143, 0); this.meridian.add(knob);
    const npin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 12), M.steel);
    npin.position.set(0, 1.04, 0); this.meridian.add(npin);
    const south = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.04, 40), M.brass);
    south.position.set(0, -1.098 - 0.015, 0); this.meridian.add(south);
    // φ index: a small pointer reaching over the equator ring scale
    const idx = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 3), M.brassDark);
    idx.rotation.z = Math.PI / 2; idx.position.set(1.135, 0.03, 0); this.meridian.add(idx);
    const idxArm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.008, 0.012), M.brassDark);
    idxArm.position.set(1.12, 0.03, 0); this.meridian.add(idxArm);
    // θ cursor: rides the meridian at the needle's polar angle
    this.cursor = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.016, 0.034), M.bead);
    this.meridian.add(this.cursor);
    this.meridian.position.copy(CENTER);
    this.root.add(this.meridian);
  }

  private buildGlobe() {
    const sg = new THREE.SphereGeometry(R, 96, 64);
    this.glassBack = new THREE.Mesh(sg, glassMaterial(THREE.BackSide));
    this.glassFront = new THREE.Mesh(sg, glassMaterial(THREE.FrontSide));
    this.gratBack = new THREE.Mesh(new THREE.SphereGeometry(R * 1.001, 128, 96), graticuleMaterial(THREE.BackSide));
    this.gratFront = new THREE.Mesh(this.gratBack.geometry, graticuleMaterial(THREE.FrontSide));
    this.gratBack.renderOrder = 1; this.glassBack.renderOrder = 2; this.glassFront.renderOrder = 20; this.gratFront.renderOrder = 21;
    for (const m of [this.glassBack, this.glassFront, this.gratBack, this.gratFront]) { m.position.copy(CENTER); this.root.add(m); }

    // etched axes through the centre, with end ticks
    const pts: number[] = [];
    const axes: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (const a of axes) {
      const p = toWorld(a, 1), q = toWorld(a.map((v) => -v) as Vec3, 1);
      pts.push(p.x, p.y, p.z, q.x, q.y, q.z);
    }
    // outward stubs for x and y past the glass, like the textbook arrows
    for (const a of [[1, 0, 0], [0, 1, 0]] as Vec3[]) {
      const p = toWorld(a, 1.005), q = toWorld(a, 1.1);
      pts.push(p.x, p.y, p.z, q.x, q.y, q.z);
    }
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const axis = new THREE.LineSegments(ag, new THREE.LineBasicMaterial({ color: '#e8e2d2', transparent: true, opacity: 0.42, depthWrite: false }));
    axis.renderOrder = 4;
    this.root.add(axis);
    // pole studs |0⟩ |1⟩
    for (const s of [1, -1]) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 12), M.pivot);
      stud.position.copy(toWorld([0, 0, s], 1)); this.root.add(stud);
    }
  }

  private buildNeedle() {
    const pivot = new THREE.Mesh(new THREE.SphereGeometry(0.038, 32, 20), M.pivot);
    pivot.position.copy(CENTER); this.root.add(pivot);
    const rodG = new THREE.CylinderGeometry(0.0085, 0.016, 1, 20, 1); rodG.translate(0, 0.5, 0);
    this.rod = new THREE.Mesh(rodG, M.rod);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 24), M.brass); collar.position.y = 0.06;
    this.needle.add(this.rod, collar);
    this.needle.position.copy(CENTER);
    this.root.add(this.needle);
    this.bead = new THREE.Mesh(new THREE.SphereGeometry(0.036, 32, 20), M.bead);
    this.root.add(this.bead);
    this.beadHalo = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.004, 8, 48), new THREE.MeshBasicMaterial({ color: '#f3d38e', transparent: true, opacity: 0 }));
    this.root.add(this.beadHalo);
  }

  private dashed(color: string, opacity: number, dash = 0.03, gap = 0.025): THREE.Line {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: gap, transparent: true, opacity, depthWrite: false }));
    l.renderOrder = 6; l.frustumCulled = false;
    return l;
  }
  private polyline(n: number, mat: THREE.LineBasicMaterial | THREE.LineDashedMaterial, loop = false): THREE.Line {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const l = loop ? new THREE.LineLoop(g, mat) : new THREE.Line(g, mat);
    l.frustumCulled = false; l.renderOrder = 6;
    return l;
  }
  private fatLine(color: string, width: number, opacity = 1): [Line2, LineGeometry] {
    const g = new LineGeometry(); g.setPositions([0, 0, 0, 0, 0, 0]);
    const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false, worldUnits: false });
    this.lineMats.push(m);
    const l = new Line2(g, m); l.frustumCulled = false; l.renderOrder = 7;
    return [l, g];
  }

  private buildOverlays() {
    this.drop = this.dashed('#e8e2d2', 0.6, 0.022, 0.02);
    this.foot = this.dashed('#e8e2d2', 0.45, 0.022, 0.02);
    this.root.add(this.drop, this.foot);
    const arcMat = new THREE.LineBasicMaterial({ color: '#f3d38e', transparent: true, opacity: 0.85, depthWrite: false });
    this.thetaArc = this.polyline(33, arcMat); this.phiArc = this.polyline(33, arcMat);
    this.root.add(this.thetaArc, this.phiArc);

    // spindle: the rotation axis of the current gate or drive
    const rodG = new THREE.CylinderGeometry(0.0065, 0.0065, 2.7, 12);
    const rod = new THREE.Mesh(rodG, M.coral);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.085, 20), M.coral); tip.position.y = 1.39;
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.018, 20), M.coral); tail.position.y = -1.35;
    this.spindle.add(rod, tip, tail);
    this.spindle.position.copy(CENTER);
    this.root.add(this.spindle);
    this.circle = this.polyline(128, new THREE.LineDashedMaterial({ color: '#d9826b', dashSize: 0.025, gapSize: 0.02, transparent: true, opacity: 0.7, depthWrite: false }), true);
    [this.sweepLine, this.sweepGeo] = this.fatLine('#ec9f89', 2.6, 1);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(98 * 3), 3));
    const idx: number[] = []; for (let i = 1; i < 97; i++) idx.push(0, i, i + 1); wg.setIndex(idx);
    this.wedge = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: '#d9826b', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
    this.wedge.frustumCulled = false; this.wedge.renderOrder = 5;
    this.root.add(this.circle, this.sweepLine, this.wedge);

    [this.trace, this.traceGeo] = this.fatLine('#e9c47c', 2.2, 0.95);
    [this.meanTrace, this.meanTraceGeo] = this.fatLine('#5fd0c3', 2, 0.9);
    this.root.add(this.trace, this.meanTrace);

    // ensemble: faint needles plus tips
    const N = 2000;
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 6), 3));
    this.ens = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: '#e8e2d2', transparent: true, opacity: 0.13, depthWrite: false }));
    this.ens.frustumCulled = false; this.ens.renderOrder = 8;
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
    this.ensTips = new THREE.Points(tg, new THREE.PointsMaterial({ color: '#f1e7cf', size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false }));
    this.ensTips.frustumCulled = false; this.ensTips.renderOrder = 8;
    this.meanBead = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 16), M.teal);
    const mr = new THREE.CylinderGeometry(0.006, 0.006, 1, 10); mr.translate(0, 0.5, 0);
    this.meanRod = new THREE.Mesh(mr, M.teal); this.meanRod.position.copy(CENTER);
    this.root.add(this.ens, this.ensTips, this.meanBead, this.meanRod);

    // measurement axis
    const mrod = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 2.5, 12), M.teal);
    const plus = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 12), M.teal); plus.position.y = 1.25;
    const minus = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 8, 24), M.teal); minus.position.y = -1.25;
    this.measure.add(mrod, plus, minus);
    this.measure.position.copy(CENTER);
    this.root.add(this.measure);

    // ghost needles: a pinned result (ivory) and a tomography estimate (teal)
    const gRod = new THREE.CylinderGeometry(0.009, 0.013, 1, 14); gRod.translate(0, 0.5, 0);
    this.ghost.add(new THREE.Mesh(gRod, M.ghost));
    const gb = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 10, 32), M.ghost); gb.name = 'tip'; this.ghost.add(gb);
    const tm = M.teal.clone(); tm.opacity = 0.55; tm.depthWrite = false;
    this.tomo.add(new THREE.Mesh(gRod, tm));
    const tb = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 10, 32), tm); tb.name = 'tip'; this.tomo.add(tb);
    for (const g of [this.ghost, this.tomo]) { g.position.copy(CENTER); g.visible = false; this.root.add(g); }
  }

  private buildLabels() {
    const add = (o: CSS2DObject, pos: THREE.Vector3, list = this.labels) => { o.position.copy(pos); this.root.add(o); list.push(o); return o; };
    add(lbl(`<span class="lbl-dot"></span><span class="lbl-t">${ketHTML('0')}</span><span class="lbl-s">north · ground</span>`, 'lbl', 0, 1), toWorld([0, 0, 1], 1.2).add(new THREE.Vector3(-0.12, 0.04, 0)));
    add(lbl(`<span class="lbl-dot"></span><span class="lbl-t">${ketHTML('1')}</span><span class="lbl-s">south · excited</span>`, 'lbl', 0, 0), toWorld([0, 0, -1], 1.04).add(new THREE.Vector3(0.26, -0.06, 0.12)));
    add(lbl('x', 'ax-l'), toWorld([1, 0, 0], 1.17));
    add(lbl('y', 'ax-l'), toWorld([0, 1, 0], 1.17));
    add(lbl('z', 'ax-l'), toWorld([0, 0, 1], 1.22).add(new THREE.Vector3(0.09, 0, 0)));
    this.tipLabel = lbl(`<span class="lbl-t">${ketHTML('ψ')}</span>`, 'lbl tip-l', -0.15, 1.15);
    this.root.add(this.tipLabel); this.labels.push(this.tipLabel);
    this.thetaLbl = add(lbl('θ', 'ang-l'), new THREE.Vector3(), this.angleLabels);
    this.phiLbl = add(lbl('φ', 'ang-l'), new THREE.Vector3(), this.angleLabels);
    this.mPlus = lbl('+1', 'm-l'); this.mMinus = lbl('−1', 'm-l');
    this.measure.add(this.mPlus, this.mMinus);
    this.mPlus.position.y = 1.36; this.mMinus.position.y = -1.36;
  }

  // ------------------------------------------------------------------ dynamic
  setTrace(points: Vec3[], mean: (Vec3 | undefined)[] | null) {
    const arr: number[] = [];
    for (const p of points) { const w = toWorld(p, 0.985); arr.push(w.x, w.y, w.z); }
    if (arr.length < 6) arr.push(...arr.slice(0, 3), ...arr.slice(0, 3));
    this.traceGeo.dispose();
    this.traceGeo = new LineGeometry(); this.traceGeo.setPositions(arr);
    this.trace.geometry = this.traceGeo;
    this.trace.computeLineDistances();
    if (mean && mean[0]) {
      const ma: number[] = [];
      for (const p of mean) { const w = toWorld(p!, 1); ma.push(w.x, w.y, w.z); }
      if (ma.length < 6) ma.push(...ma.slice(0, 3));
      this.meanTraceGeo.dispose();
      this.meanTraceGeo = new LineGeometry(); this.meanTraceGeo.setPositions(ma);
      this.meanTrace.geometry = this.meanTraceGeo;
    }
    this.meanTrace.visible = !!(mean && mean[0]);
  }

  setResolution(w: number, h: number) { for (const m of this.lineMats) m.resolution.set(w, h); }

  setGhost(which: 'pin' | 'tomo', r: Vec3 | null) {
    const g = which === 'pin' ? this.ghost : this.tomo;
    g.visible = !!r && norm(r) > 1e-3;
    if (!r || !g.visible) return;
    const L = norm(r);
    tmpQ.setFromUnitVectors(UP, toThree(unit(r), tmpV));
    g.children[0].quaternion.copy(tmpQ); g.children[0].scale.set(1, L * 0.97, 1);
    const tip = g.getObjectByName('tip')!;
    tip.position.copy(toThree(r)).multiplyScalar(0.985);
    tip.lookAt(CENTER.clone().add(toThree(r).multiplyScalar(3)));
  }

  setHover(on: boolean) { (this.beadHalo.material as THREE.MeshBasicMaterial).opacity = on ? 0.9 : 0; }

  update(v: InstrumentView, opt: { labels: boolean; angles: boolean; trace: boolean; ensemble: boolean; hidden?: boolean }, dt: number): boolean {
    const busy = this.updateInner(v, opt, dt);
    const hid = !!opt.hidden;
    this.needle.visible = this.bead.visible = this.cursor.visible = !hid;
    if (hid) {
      this.tipLabel.visible = this.drop.visible = this.foot.visible = this.thetaArc.visible = this.phiArc.visible = false;
      this.thetaLbl.visible = this.phiLbl.visible = this.trace.visible = false;
    }
    return busy;
  }

  private updateInner(v: InstrumentView, opt: { labels: boolean; angles: boolean; trace: boolean; ensemble: boolean }, dt: number): boolean {
    let busy = false;
    const r = lab(v.r, v.labAngle);
    const L = norm(r);
    const { theta, phi } = anglesOf(r);
    // needle
    if (L > 1e-4) tmpQ.setFromUnitVectors(UP, toThree(unit(r), tmpV)); else tmpQ.identity();
    this.rod.quaternion.copy(tmpQ); this.rod.scale.set(1, Math.max(0.001, L * 0.965), 1);
    this.needle.children[1].quaternion.copy(tmpQ);
    this.needle.children[1].position.copy(new THREE.Vector3(0, 0.06, 0).applyQuaternion(tmpQ));
    this.needle.children[1].visible = L > 0.12;
    const tipW = toWorld(r, 0.985);
    this.bead.position.copy(tipW);
    this.beadHalo.position.copy(tipW); this.beadHalo.lookAt(CENTER.clone().add(toThree(r).multiplyScalar(4)));
    this.tipLabel.position.copy(toWorld(r, 1.0));
    this.tipLabel.visible = opt.labels;

    // meridian follows φ (keeps the last φ at the poles), cursor sits at θ
    if (Math.sin(theta) > 0.02 && L > 0.05) this.lastPhi = phi;
    let target = this.lastPhi - Math.PI / 2;
    const cur = this.meridian.rotation.y;
    // shortest way round
    target = cur + Math.atan2(Math.sin(target - cur), Math.cos(target - cur));
    this.meridian.rotation.y = target;
    const thC = L > 0.05 ? theta : Math.PI / 2;
    this.cursor.position.set(Math.sin(thC) * 1.066, Math.cos(thC) * 1.066, 0);
    this.cursor.rotation.z = -thC;

    // drop line and foot (the textbook dotted lines)
    const footP: Vec3 = [r[0], r[1], 0];
    const f = toWorld(footP, 0.985);
    setLine(this.drop, [tipW, f]); setLine(this.foot, [CENTER, f]);
    const showDrop = L > 0.05 && Math.abs(r[2]) < 0.985 * L;
    this.drop.visible = this.foot.visible = showDrop && opt.angles;

    // angle arcs
    const showAng = opt.angles && L > 0.05;
    this.thetaArc.visible = this.phiArc.visible = showAng;
    this.thetaLbl.visible = showAng && theta > 0.18;
    this.phiLbl.visible = showAng && Math.sin(theta) > 0.12 && phi > 0.18;
    if (showAng) {
      const ra = 0.3, pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 32; i++) { const th = (theta * i) / 32; pts.push(toWorld([Math.sin(th) * Math.cos(phi), Math.sin(th) * Math.sin(phi), Math.cos(th)], ra)); }
      setLine(this.thetaArc, pts);
      this.thetaLbl.position.copy(toWorld([Math.sin(theta / 2) * Math.cos(phi), Math.sin(theta / 2) * Math.sin(phi), Math.cos(theta / 2)], 0.4));
      const pp: THREE.Vector3[] = [];
      for (let i = 0; i <= 32; i++) { const p = (phi * i) / 32; pp.push(toWorld([Math.cos(p), Math.sin(p), 0], ra)); }
      setLine(this.phiArc, pp);
      this.phiLbl.position.copy(toWorld([Math.cos(phi / 2), Math.sin(phi / 2), 0], 0.42));
    }

    // spindle
    const wantSp = v.axis ? 1 : 0;
    this.spindleA += (wantSp - this.spindleA) * Math.min(1, dt * 7);
    if (Math.abs(wantSp - this.spindleA) > 0.003) busy = true;
    if (v.axis) {
      const ax = lab(unit(v.axis), v.labAngle);
      this.spindle.quaternion.setFromUnitVectors(UP, toThree(ax, tmpV));
      const showCircle = !v.labAngle && L > 0.02;
      const n = ax;
      const c0 = dot(r, n), ctr: Vec3 = [n[0] * c0, n[1] * c0, n[2] * c0];
      const rad = Math.sqrt(Math.max(0, L * L - c0 * c0));
      this.circle.visible = showCircle && rad > 0.02;
      if (this.circle.visible) {
        const e1 = unit([r[0] - ctr[0], r[1] - ctr[1], r[2] - ctr[2]]), e2 = cross(n, e1);
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < 128; i++) {
          const a = (i / 128) * Math.PI * 2;
          pts.push(toWorld([ctr[0] + rad * (e1[0] * Math.cos(a) + e2[0] * Math.sin(a)), ctr[1] + rad * (e1[1] * Math.cos(a) + e2[1] * Math.sin(a)), ctr[2] + rad * (e1[2] * Math.cos(a) + e2[2] * Math.sin(a))], 0.985));
        }
        setLine(this.circle, pts);
      }
      const sw = v.sweep && showCircle && Math.abs(v.sweep.angle) > 1e-3 ? v.sweep : null;
      this.sweepLine.visible = this.wedge.visible = !!sw;
      if (sw) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 96; i++) pts.push(toWorld(rotateVec(sw.from, n, (sw.angle * i) / 96), 0.985));
        this.sweepGeo.setPositions(pts.flatMap((p) => [p.x, p.y, p.z]));
        const wp = this.wedge.geometry.attributes.position as THREE.BufferAttribute;
        const cw = toWorld(ctr, 0.985);
        wp.setXYZ(0, cw.x, cw.y, cw.z);
        pts.forEach((p, i) => wp.setXYZ(i + 1, p.x, p.y, p.z));
        wp.needsUpdate = true;
      }
    } else { this.circle.visible = this.sweepLine.visible = this.wedge.visible = false; }
    this.spindle.visible = this.spindleA > 0.01;
    for (const m of this.spindle.children) (m as THREE.Mesh).scale.setScalar(1);
    M.coral.opacity = this.spindleA;
    (this.circle.material as THREE.LineDashedMaterial).opacity = 0.7 * this.spindleA;
    this.circle.computeLineDistances();

    // trace
    this.trace.visible = opt.trace && v.traceCount > 1;
    (this.trace.geometry as LineGeometry).instanceCount = Math.max(0, v.traceCount - 1);
    this.meanTrace.visible = opt.trace && opt.ensemble && !!v.mean && v.traceCount > 1;
    (this.meanTrace.geometry as LineGeometry).instanceCount = Math.max(0, v.traceCount - 1);

    // ensemble
    const showE = opt.ensemble && !!v.ens;
    this.ens.visible = this.ensTips.visible = this.meanBead.visible = this.meanRod.visible = showE;
    if (showE) {
      const lp = this.ens.geometry.attributes.position as THREE.BufferAttribute, tp = this.ensTips.geometry.attributes.position as THREE.BufferAttribute;
      const n = v.ens!.length;
      for (let i = 0; i < n; i++) {
        const w = toWorld(lab(v.ens![i], v.labAngle), 0.985);
        lp.setXYZ(2 * i, CENTER.x, CENTER.y, CENTER.z); lp.setXYZ(2 * i + 1, w.x, w.y, w.z);
        tp.setXYZ(i, w.x, w.y, w.z);
      }
      lp.needsUpdate = tp.needsUpdate = true;
      this.ens.geometry.setDrawRange(0, n * 2); this.ensTips.geometry.setDrawRange(0, n);
      const mn = lab(v.mean!, v.labAngle), ml = norm(mn);
      this.meanBead.position.copy(toWorld(mn, 0.985));
      this.meanRod.visible = ml > 0.02;
      if (ml > 0.02) { this.meanRod.quaternion.setFromUnitVectors(UP, toThree(unit(mn), tmpV)); this.meanRod.scale.set(1, ml * 0.96, 1); }
    }

    // measurement axis
    const wantM = v.measureAxis ? 1 : 0;
    this.measureA += (wantM - this.measureA) * Math.min(1, dt * 8);
    if (Math.abs(wantM - this.measureA) > 0.003) busy = true;
    this.measure.visible = this.measureA > 0.01;
    if (v.measureAxis) this.measure.quaternion.setFromUnitVectors(UP, toThree(unit(v.measureAxis), tmpV));
    M.teal.opacity = Math.max(0.15, this.measureA);
    this.mPlus.visible = this.mMinus.visible = this.measure.visible;
    this.mPlus.element.classList.toggle('hit', v.measureOutcome === 1);
    this.mMinus.element.classList.toggle('hit', v.measureOutcome === -1);

    for (const o of this.labels) if (o !== this.tipLabel) o.visible = opt.labels;
    return busy;
  }
}

function setLine(l: THREE.Line, pts: THREE.Vector3[]) {
  const a = l.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pts.length && i < a.count; i++) a.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
  a.needsUpdate = true;
  l.geometry.setDrawRange(0, pts.length);
  l.geometry.computeBoundingSphere();
  if ((l.material as THREE.LineDashedMaterial).isLineDashedMaterial) l.computeLineDistances();
}
