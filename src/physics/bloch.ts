// Bloch equations with relaxation, solved exactly for each constant-parameter piece.
//
//   Rotating frame:  H/ħ = ½ [Ω cosχ σx + Ω sinχ σy + δ σz],   δ = ω_drive − ω_qubit
//   dr/dt = Ω⃗ × r − (x/T2, y/T2, (z − 1)/T1),   Ω⃗ = (Ω cosχ, Ω sinχ, δ)
//
// Written as d/dt [r; 1] = A [r; 1] (a 4×4 affine matrix) and solved with exp(A t)
// by scaling and squaring. No frame-by-frame integration, so frame rate never changes a result.

import { type Vec3 } from './qubit';

export interface Noise { T1: number; T2: number; } // seconds; Infinity = none
export const NO_NOISE: Noise = { T1: Infinity, T2: Infinity };
export const isCoherent = (n: Noise) => !Number.isFinite(n.T1) && !Number.isFinite(n.T2);

export type M4 = Float64Array; // 16, row-major

function m4mul(A: M4, B: M4, out = new Float64Array(16)): M4 {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += A[i * 4 + k] * B[k * 4 + j];
    out[i * 4 + j] = s;
  }
  return out;
}

/** Generator A for rotation vector w = Ω⃗ (rad/s) and noise. */
export function generator(w: Vec3, noise: Noise): M4 {
  const [a, b, cc] = w;
  const g2 = Number.isFinite(noise.T2) ? 1 / noise.T2 : 0;
  const g1 = Number.isFinite(noise.T1) ? 1 / noise.T1 : 0;
  // Ω⃗ × r  =  [[0, −c, b], [c, 0, −a], [−b, a, 0]] r
  return Float64Array.from([
    -g2, -cc, b, 0,
    cc, -g2, -a, 0,
    -b, a, -g1, g1,
    0, 0, 0, 0,
  ]);
}

/** exp(A t) by scaling and squaring with a 14-term Taylor series. */
export function expm(A: M4, t: number): M4 {
  let nrm = 0;
  for (let i = 0; i < 16; i++) nrm = Math.max(nrm, Math.abs(A[i] * t));
  const s = Math.max(0, Math.ceil(Math.log2(nrm * 4 + 1e-300)) + 1);
  const k = t / 2 ** s;
  const X = A.map((v) => v * k) as M4;
  let term: M4 = Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  let sum: M4 = Float64Array.from(term);
  for (let n = 1; n <= 14; n++) {
    term = m4mul(term, X).map((v) => v / n) as M4;
    for (let i = 0; i < 16; i++) sum[i] += term[i];
  }
  for (let i = 0; i < s; i++) sum = m4mul(sum, sum);
  return sum;
}

export function applyAffine(P: M4, r: Vec3): Vec3 {
  return [
    P[0] * r[0] + P[1] * r[1] + P[2] * r[2] + P[3],
    P[4] * r[0] + P[5] * r[1] + P[6] * r[2] + P[7],
    P[8] * r[0] + P[9] * r[1] + P[10] * r[2] + P[11],
  ];
}

/** Evolve r for time t under constant w and noise. */
export function evolve(r: Vec3, w: Vec3, noise: Noise, t: number): Vec3 {
  if (t <= 0) return r;
  return applyAffine(expm(generator(w, noise), t), r);
}

/** Rotating-frame rotation vector of a drive. */
export const driveVector = (omega: number, chi: number, delta: number): Vec3 =>
  [omega * Math.cos(chi), omega * Math.sin(chi), delta];

/** Analytic Rabi formula: P1 after a square pulse from |0⟩. */
export function rabiP1(omega: number, delta: number, t: number): number {
  const W = Math.hypot(omega, delta);
  if (W === 0) return 0;
  return (omega * omega) / (W * W) * Math.sin((W * t) / 2) ** 2;
}

/** Gaussian pulse envelope (peak 1). Its area relative to a square pulse is GAUSS_AREA. */
export function gaussEnvelope(u: number): number {
  // u ∈ [0, 1] across the pulse; σ = duration / 6, truncated at ±3σ and shifted to zero at the ends.
  const x = (u - 0.5) * 6, e = Math.exp(-0.5 * x * x), e0 = Math.exp(-4.5);
  return (e - e0) / (1 - e0);
}
/** Mean of gaussEnvelope over [0,1]: the area factor relative to a square pulse. */
export const GAUSS_AREA = (() => { let s = 0; const N = 4000; for (let i = 0; i < N; i++) s += gaussEnvelope((i + 0.5) / N); return s / N; })();
