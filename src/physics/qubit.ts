// One qubit: complex numbers, SU(2) matrices, Bloch vectors and the fixed conventions.
//
//   |ψ⟩ = cos(θ/2)|0⟩ + e^{iφ} sin(θ/2)|1⟩      r = (sinθ cosφ, sinθ sinφ, cosθ)
//   R_n(α) = exp(−i α n·σ/2) turns r by +α about n (right-hand rule).
//   |0⟩ is the north pole and the ground state.
// Physics is z-up here; the scene converts to three.js y-up in exactly one place (scene/frame.ts).

export type Vec3 = [number, number, number];
export interface C { re: number; im: number; }
/** 2×2 complex matrix, row-major [a b; c d]. */
export type M2 = [C, C, C, C];
/** Spinor (α, β) = α|0⟩ + β|1⟩. */
export type Spinor = [C, C];

export const c = (re: number, im = 0): C => ({ re, im });
export const cadd = (a: C, b: C): C => ({ re: a.re + b.re, im: a.im + b.im });
export const cmul = (a: C, b: C): C => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
export const cconj = (a: C): C => ({ re: a.re, im: -a.im });
export const cabs = (a: C) => Math.hypot(a.re, a.im);
export const carg = (a: C) => Math.atan2(a.im, a.re);
export const cexp = (phi: number): C => ({ re: Math.cos(phi), im: Math.sin(phi) });
export const cscale = (a: C, k: number): C => ({ re: a.re * k, im: a.im * k });

export const I2: M2 = [c(1), c(0), c(0), c(1)];

export function mmul(A: M2, B: M2): M2 {
  return [
    cadd(cmul(A[0], B[0]), cmul(A[1], B[2])), cadd(cmul(A[0], B[1]), cmul(A[1], B[3])),
    cadd(cmul(A[2], B[0]), cmul(A[3], B[2])), cadd(cmul(A[2], B[1]), cmul(A[3], B[3])),
  ];
}
export function mapply(A: M2, s: Spinor): Spinor {
  return [cadd(cmul(A[0], s[0]), cmul(A[1], s[1])), cadd(cmul(A[2], s[0]), cmul(A[3], s[1]))];
}
export function mdagger(A: M2): M2 { return [cconj(A[0]), cconj(A[2]), cconj(A[1]), cconj(A[3])]; }

/** R_n(α) = cos(α/2) I − i sin(α/2) (n·σ). n must be a unit vector. */
export function rotation(n: Vec3, alpha: number): M2 {
  const co = Math.cos(alpha / 2), si = Math.sin(alpha / 2);
  const [x, y, z] = n;
  // n·σ = [z, x − iy; x + iy, −z];  −i·si·(n·σ)
  return [
    c(co, -si * z), { re: -si * y, im: -si * x },
    { re: si * y, im: -si * x }, c(co, si * z),
  ];
}

export const norm = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);
export const unit = (v: Vec3): Vec3 => { const l = norm(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Rodrigues: rotate v by angle α about unit axis n (right-hand). */
export function rotateVec(v: Vec3, n: Vec3, alpha: number): Vec3 {
  const co = Math.cos(alpha), si = Math.sin(alpha), k = dot(n, v) * (1 - co), x = cross(n, v);
  return [v[0] * co + x[0] * si + n[0] * k, v[1] * co + x[1] * si + n[1] * k, v[2] * co + x[2] * si + n[2] * k];
}

export function spinorFromAngles(theta: number, phi: number): Spinor {
  return [c(Math.cos(theta / 2)), cscale(cexp(phi), Math.sin(theta / 2))];
}
/** Bloch vector ⟨σ⟩ of a spinor. */
export function blochOf(s: Spinor): Vec3 {
  const [a, b] = s;
  const ab = cmul(cconj(a), b); // a* b
  const pa = a.re * a.re + a.im * a.im, pb = b.re * b.re + b.im * b.im;
  return [2 * ab.re, 2 * ab.im, pa - pb];
}
export function anglesOf(r: Vec3): { theta: number; phi: number } {
  const l = norm(r);
  if (l < 1e-12) return { theta: 0, phi: 0 };
  const theta = Math.acos(Math.max(-1, Math.min(1, r[2] / l)));
  let phi = Math.atan2(r[1], r[0]);
  if (phi < 0) phi += 2 * Math.PI;
  if (Math.sin(theta) < 1e-9) phi = 0;
  return { theta, phi };
}
/**
 * Global phase γ of a spinor relative to its canonical form (real, non-negative |0⟩ amplitude):
 * s = e^{iγ}(cos(θ/2)|0⟩ + e^{iφ} sin(θ/2)|1⟩).
 */
export function globalPhase(s: Spinor): number {
  const [a, b] = s;
  if (cabs(a) > 1e-6) return carg(a);
  return carg(b) - anglesOf(blochOf(s)).phi;
}
/** Canonical spinor for a Bloch direction plus a global phase. */
export function spinorFromBloch(r: Vec3, gamma = 0): Spinor {
  const { theta, phi } = anglesOf(r);
  const s = spinorFromAngles(theta, phi);
  const g = cexp(gamma);
  return [cmul(g, s[0]), cmul(g, s[1])];
}

/** Density matrix ρ = (I + r·σ)/2 as [ρ00, ρ01, ρ10, ρ11]. */
export function rho(r: Vec3): M2 {
  return [c((1 + r[2]) / 2), c(r[0] / 2, -r[1] / 2), c(r[0] / 2, r[1] / 2), c((1 - r[2]) / 2)];
}
export const purity = (r: Vec3) => (1 + dot(r, r)) / 2;

// ---------------------------------------------------------------- gate library
export interface GateDef { id: string; label: string; axis: Vec3; angle: number; note: string; }
const S2 = Math.SQRT1_2;
export const GATES: Record<string, GateDef> = {
  X: { id: 'X', label: 'X', axis: [1, 0, 0], angle: Math.PI, note: 'bit flip · 180° about x' },
  Y: { id: 'Y', label: 'Y', axis: [0, 1, 0], angle: Math.PI, note: '180° about y' },
  Z: { id: 'Z', label: 'Z', axis: [0, 0, 1], angle: Math.PI, note: 'phase flip · 180° about z' },
  H: { id: 'H', label: 'H', axis: [S2, 0, S2], angle: Math.PI, note: 'Hadamard · 180° about (x+z)/√2' },
  S: { id: 'S', label: 'S', axis: [0, 0, 1], angle: Math.PI / 2, note: '90° about z' },
  Sdg: { id: 'Sdg', label: 'S†', axis: [0, 0, 1], angle: -Math.PI / 2, note: '−90° about z' },
  T: { id: 'T', label: 'T', axis: [0, 0, 1], angle: Math.PI / 4, note: '45° about z' },
  Tdg: { id: 'Tdg', label: 'T†', axis: [0, 0, 1], angle: -Math.PI / 4, note: '−45° about z' },
  SX: { id: 'SX', label: '√X', axis: [1, 0, 0], angle: Math.PI / 2, note: '90° about x' },
};

/**
 * Textbook matrices (not rotations) — used by the tests to prove each rotation equals its gate
 * up to a global phase.
 */
export const TEXTBOOK: Record<string, M2> = {
  X: [c(0), c(1), c(1), c(0)],
  Y: [c(0), c(0, -1), c(0, 1), c(0)],
  Z: [c(1), c(0), c(0), c(-1)],
  H: [c(S2), c(S2), c(S2), c(-S2)],
  S: [c(1), c(0), c(0), c(0, 1)],
  Sdg: [c(1), c(0), c(0), c(0, -1)],
  T: [c(1), c(0), c(0), cexp(Math.PI / 4)],
  Tdg: [c(1), c(0), c(0), cexp(-Math.PI / 4)],
  SX: [c(0.5, 0.5), c(0.5, -0.5), c(0.5, -0.5), c(0.5, 0.5)],
};

export const NAMED: { id: string; label: string; r: Vec3 }[] = [
  { id: '0', label: '0', r: [0, 0, 1] },
  { id: '1', label: '1', r: [0, 0, -1] },
  { id: '+', label: '+', r: [1, 0, 0] },
  { id: '-', label: '−', r: [-1, 0, 0] },
  { id: '+i', label: '+i', r: [0, 1, 0] },
  { id: '-i', label: '−i', r: [0, -1, 0] },
];
export function nameOf(r: Vec3, tol = 0.02): string | null {
  if (Math.abs(norm(r) - 1) > tol) return null;
  for (const n of NAMED) if (norm([r[0] - n.r[0], r[1] - n.r[1], r[2] - n.r[2]]) < tol) return n.label;
  return null;
}
