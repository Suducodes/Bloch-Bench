// Everything the user does becomes a Program (a start state plus segments). compile() turns it into
// a Trajectory whose at(t) is the only source of state for the scene, plots, readouts and checks.

import {
  type Vec3, type M2, type Spinor, I2, mmul, mapply, rotation, rotateVec, unit, dot, norm,
  spinorFromBloch, blochOf, globalPhase,
} from './qubit';
import { type Noise, isCoherent, evolve, driveVector, gaussEnvelope } from './bloch';
import { mulberry32, gaussQuantiles } from './rng';

export type Segment =
  | { kind: 'gate'; gate: string; label: string; axis: Vec3; angle: number }
  | { kind: 'drive'; label: string; omega: number; chi: number; dur: number; shape: 'square' | 'gauss' }
  | { kind: 'idle'; label: string; dur: number }
  | { kind: 'measure'; label: string; axis: Vec3 };

export interface Program { start: Vec3; segs: Segment[]; }

export interface Setup {
  noise: Noise;
  /** δ = ω_drive − ω_qubit, rad/s: applies during drives and waits (one local oscillator). */
  delta: number;
  /** Ensemble size (0 = off) and its Gaussian detuning spread σ (rad/s) — the T2* picture. */
  ensemble: number;
  spread: number;
  seed: number;
}

export interface Sample {
  r: Vec3;
  /** Cumulative unitary on the segment's start spinor (null once noise or measurement breaks it). */
  psi: Spinor | null;
  phys: number;           // physical time since the program start, s
}
export interface Piece {
  seg: Segment;
  index: number;
  t0: number; t1: number;           // display seconds
  p0: number; p1: number;           // physical seconds
  start: Sample;
  end: Sample;
  /** rotation axis (unit, physics frame) when this piece is a rigid rotation, else null */
  axis: Vec3 | null;
  angle: number;                    // total rotation angle when rigid
  outcome?: 1 | -1; pPlus?: number; // measurement
  ens0?: Vec3[];
  slices?: { r: Vec3; psi: Spinor | null; ens?: Vec3[] }[]; // shaped pulses: state at slice starts
}
export interface State extends Sample {
  t: number;
  piece: Piece | null;
  u: number;               // progress within the piece, 0..1
  coherent: boolean;
  ens?: Vec3[];
  mean?: Vec3;
}

export const GATE_SECONDS_PER_PI = 1.25;
const MEASURE_SECONDS = 0.8;
const SLICES = 40;

export class Trajectory {
  pieces: Piece[] = [];
  duration = 0;
  physDuration = 0;
  /** display seconds per physical second for drives and waits */
  timeScale = 1;
  /** fine samples for the trace and plots: display time, r, phys */
  trace: { t: number; r: Vec3; p: number; m?: Vec3 }[] = [];
  detunings: number[] = [];

  constructor(public prog: Program, public setup: Setup) {}

  at(t: number): State {
    const coherent = isCoherent(this.setup.noise);
    t = Math.max(0, Math.min(this.duration, t));
    const ps = this.pieces;
    if (!ps.length) {
      const r = unit(this.prog.start);
      const ens = this.setup.ensemble ? this.detunings.map(() => r) : undefined;
      return { t, r, psi: spinorFromBloch(r), phys: 0, piece: null, u: 0, coherent, ens, mean: ens ? r : undefined };
    }
    let lo = 0, hi = ps.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ps[m].t0 <= t) lo = m; else hi = m - 1; }
    const pc = ps[lo];
    const u = pc.t1 > pc.t0 ? Math.min(1, (t - pc.t0) / (pc.t1 - pc.t0)) : 1;
    const s = this.evalPiece(pc, u);
    let mean: Vec3 | undefined;
    if (s.ens) {
      mean = [0, 0, 0];
      for (const v of s.ens) { mean[0] += v[0]; mean[1] += v[1]; mean[2] += v[2]; }
      mean = [mean[0] / s.ens.length, mean[1] / s.ens.length, mean[2] / s.ens.length];
    }
    return { ...s, t, piece: pc, u, coherent, mean };
  }

  /** State inside a piece at progress u. */
  evalPiece(pc: Piece, u: number): Sample & { ens?: Vec3[] } {
    const st = this.setup, seg = pc.seg;
    const phys = pc.p0 + (pc.p1 - pc.p0) * u;
    if (seg.kind === 'gate') {
      const R = rotation(seg.axis, seg.angle * u);
      return {
        r: rotateVec(pc.start.r, seg.axis, seg.angle * u),
        psi: pc.start.psi ? mapply(R, pc.start.psi) : null,
        phys,
        ens: pc.ens0?.map((v) => rotateVec(v, seg.axis, seg.angle * u)),
      };
    }
    if (seg.kind === 'measure') {
      // shown as: axis appears (needle still), then a 0.25 s snap to ±n; physically instantaneous
      const snapAt = 0.62;
      if (u < snapAt) return { r: pc.start.r, psi: pc.start.psi, phys, ens: pc.ens0 };
      const k = Math.min(1, (u - snapAt) / 0.3), e = 1 - (1 - k) ** 3;
      const target: Vec3 = seg.axis.map((v) => v * pc.outcome!) as Vec3;
      const r = slerpish(pc.start.r, target, e);
      return { r, psi: k >= 1 ? pc.end.psi : null, phys, ens: pc.ens0?.map(() => r) };
    }
    if (seg.kind === 'idle') {
      const dt = (pc.p1 - pc.p0) * u;
      return {
        ...this.free(pc.start, [0, 0, st.delta], dt), phys,
        ens: pc.ens0?.map((v, k) => idleSpin(v, st.delta + this.detunings[k], st.noise, dt)),
      };
    }
    // drive
    const dur = pc.p1 - pc.p0;
    if (seg.shape === 'square') {
      const w = driveVector(seg.omega, seg.chi, st.delta), dt = dur * u;
      return {
        ...this.free(pc.start, w, dt), phys,
        ens: pc.ens0?.map((v, k) => evolve(v, driveVector(seg.omega, seg.chi, st.delta + this.detunings[k]), st.noise, dt)),
      };
    }
    const x = u * SLICES, i = Math.min(SLICES - 1, Math.floor(x)), f = x - i;
    const sl = pc.slices![i];
    const env = gaussEnvelope((i + 0.5) / SLICES), dt = (dur / SLICES) * f;
    const w = driveVector(seg.omega * env, seg.chi, st.delta);
    const base = this.free({ r: sl.r, psi: sl.psi, phys: 0 }, w, dt);
    return {
      ...base, phys,
      ens: sl.ens?.map((v, k) => evolve(v, driveVector(seg.omega * env, seg.chi, st.delta + this.detunings[k]), st.noise, dt)),
    };
  }

  /** Free evolution of the main spin under constant w for dt. */
  private free(s: Sample, w: Vec3, dt: number): { r: Vec3; psi: Spinor | null } {
    const noise = this.setup.noise;
    if (isCoherent(noise) && s.psi) {
      const W = norm(w);
      if (W === 0 || dt === 0) return { r: s.r, psi: s.psi };
      const n = unit(w);
      return { r: rotateVec(s.r, n, W * dt), psi: mapply(rotation(n, W * dt), s.psi) };
    }
    return { r: evolve(s.r, w, noise, dt), psi: null };
  }

  /** Instantaneous rotation vector (rad/s, or rad per piece for gates) — what the spindle shows. */
  omegaAt(pc: Piece, u: number): Vec3 | null {
    const seg = pc.seg, d = this.setup.delta;
    if (seg.kind === 'gate') return seg.axis.map((v) => v * Math.sign(seg.angle || 1)) as Vec3;
    if (seg.kind === 'measure') return null;
    if (seg.kind === 'idle') return d !== 0 ? [0, 0, d] : null;
    const env = seg.shape === 'gauss' ? gaussEnvelope(Math.min(0.999, u)) : 1;
    return driveVector(seg.omega * env, seg.chi, d);
  }

  /** P(+1) when measuring along unit axis n at time t. */
  pPlus(t: number, n: Vec3) { return (1 + dot(this.at(t).r, n)) / 2; }
}

function slerpish(a: Vec3, b: Vec3, e: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
}

/** z-precession commutes with relaxation, so a wait is exact in closed form. */
function idleSpin(v: Vec3, d: number, noise: Noise, t: number): Vec3 {
  const ca = Math.cos(d * t), sa = Math.sin(d * t);
  const e2 = Number.isFinite(noise.T2) ? Math.exp(-t / noise.T2) : 1;
  const e1 = Number.isFinite(noise.T1) ? Math.exp(-t / noise.T1) : 1;
  return [(v[0] * ca - v[1] * sa) * e2, (v[0] * sa + v[1] * ca) * e2, 1 + (v[2] - 1) * e1];
}

export function compile(prog: Program, setup: Setup): Trajectory {
  const T = new Trajectory(prog, setup);
  const coherent = isCoherent(setup.noise);
  const rand = mulberry32(setup.seed);
  T.detunings = setup.ensemble > 0 ? gaussQuantiles(setup.ensemble, setup.spread, setup.seed) : [];

  // one time scale for every drive and wait in the program, so rates are comparable: physics is never eased
  const physTotal = prog.segs.reduce((a, s) => a + (s.kind === 'drive' || s.kind === 'idle' ? s.dur : 0), 0);
  T.timeScale = physTotal > 0 ? 1 / Math.max(20e-9, physTotal / 9) : 1 / 20e-9;

  const r0 = unit(prog.start);
  let cur: Sample = { r: r0, psi: spinorFromBloch(r0), phys: 0 };
  let ens: Vec3[] | undefined = setup.ensemble > 0 ? T.detunings.map(() => r0) : undefined;
  let t = 0;

  prog.segs.forEach((seg, index) => {
    let dispDur: number, physDur = 0;
    if (seg.kind === 'gate') dispDur = Math.max(0.4, (Math.abs(seg.angle) / Math.PI) * GATE_SECONDS_PER_PI);
    else if (seg.kind === 'measure') dispDur = MEASURE_SECONDS;
    else { physDur = seg.dur; dispDur = Math.max(0.15, seg.dur * T.timeScale); }

    const pc: Piece = {
      seg, index, t0: t, t1: t + dispDur, p0: cur.phys, p1: cur.phys + physDur,
      start: cur, end: cur, axis: null, angle: 0, ens0: ens,
    };
    if (seg.kind === 'gate') { pc.axis = unit(seg.axis); pc.angle = seg.angle; }
    if (seg.kind === 'drive' && seg.shape === 'square' && coherent) {
      const w = driveVector(seg.omega, seg.chi, setup.delta);
      pc.axis = unit(w); pc.angle = norm(w) * seg.dur;
    }
    if (seg.kind === 'drive' && seg.shape === 'gauss') {
      pc.slices = [];
      let s = { r: cur.r, psi: cur.psi, ens };
      const dts = seg.dur / SLICES;
      for (let i = 0; i < SLICES; i++) {
        pc.slices.push(s);
        const env = gaussEnvelope((i + 0.5) / SLICES);
        const w = driveVector(seg.omega * env, seg.chi, setup.delta);
        const W = norm(w);
        let r: Vec3, psi: Spinor | null;
        if (coherent && s.psi) {
          const n = unit(w);
          r = rotateVec(s.r, n, W * dts); psi = mapply(rotation(n, W * dts), s.psi);
        } else { r = evolve(s.r, w, setup.noise, dts); psi = null; }
        const e2 = s.ens?.map((v, k) => evolve(v, driveVector(seg.omega * env, seg.chi, setup.delta + T.detunings[k]), setup.noise, dts));
        s = { r, psi, ens: e2 };
      }
    }
    if (seg.kind === 'measure') {
      const n = unit(seg.axis);
      const p = (1 + dot(cur.r, n)) / 2;
      pc.pPlus = p;
      pc.outcome = rand() < p ? 1 : -1;
    }
    T.pieces.push(pc);
    const endS = T.evalPiece(pc, 1);
    let endSample: Sample = { r: endS.r, psi: endS.psi, phys: pc.p1 };
    if (seg.kind === 'measure') {
      const rr = unit(seg.axis).map((v) => v * pc.outcome!) as Vec3;
      endSample = { r: rr, psi: spinorFromBloch(rr), phys: pc.p1 };
      ens = ens?.map(() => rr);
    } else ens = endS.ens;
    pc.end = endSample;
    cur = endSample;
    t += dispDur;
  });
  T.duration = t;
  T.physDuration = cur.phys;

  // fine samples for trace and plots
  const n = Math.min(6000, Math.max(2, Math.ceil(t * 120)));
  for (let i = 0; i <= n; i++) {
    const tt = (t * i) / n, s = T.at(tt);
    T.trace.push({ t: tt, r: s.r, p: s.phys, m: s.mean });
  }
  return T;
}

/** Global phase of the state at t relative to its canonical form, or null when undefined. */
export function phaseAt(s: State): number | null {
  if (!s.psi) return null;
  return globalPhase(s.psi);
}

/** Total unitary of a gate list (for H Z H = X style comparisons). */
export function unitaryOf(segs: Segment[]): M2 {
  let U = I2;
  for (const s of segs) if (s.kind === 'gate') U = mmul(rotation(unit(s.axis), s.angle), U);
  return U;
}
export { blochOf };
