// Checks the physics core against textbook results. Run: npm run test:physics
import {
  GATES, TEXTBOOK, rotation, mmul, mapply, blochOf, spinorFromAngles, rotateVec, globalPhase, unit,
  type M2, type Vec3, cabs, cmul, cconj, cadd, c, anglesOf, norm,
} from '../src/physics/qubit';
import { rabiP1, NO_NOISE, evolve, driveVector, GAUSS_AREA } from '../src/physics/bloch';
import { compile, unitaryOf, type Segment, type Setup } from '../src/physics/program';
import { mulberry32, binomial } from '../src/physics/rng';

let fails = 0, n = 0;
const ok = (name: string, cond: boolean, detail = '') => {
  n++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!cond) fails++;
};
const close = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;
const vclose = (a: Vec3, b: Vec3, tol = 1e-9) => norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]) <= tol;

/** |tr(A† B)|/2 = 1 iff A = e^{iγ} B for unitaries */
function samePhaseless(A: M2, B: M2) {
  const Ad = [cconj(A[0]), cconj(A[2]), cconj(A[1]), cconj(A[3])] as M2;
  const P = mmul(Ad, B);
  return cabs(cadd(P[0], P[3])) / 2;
}
const gate = (id: string): Segment => ({ kind: 'gate', gate: id, label: GATES[id].label, axis: GATES[id].axis, angle: GATES[id].angle });
const base: Setup = { noise: NO_NOISE, delta: 0, ensemble: 0, spread: 0, seed: 7 };
const rnd = mulberry32(42);
const randState = (): Vec3 => unit([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);

// 1. each rotation equals its textbook gate up to a global phase
for (const id of Object.keys(GATES)) {
  const g = GATES[id];
  const f = samePhaseless(rotation(g.axis, g.angle), TEXTBOOK[id]);
  ok(`gate ${id} = textbook matrix up to phase`, close(f, 1, 1e-12), `|tr(A†B)|/2 = ${f.toFixed(12)}`);
}

// 2. identities
{
  const HZH = unitaryOf([gate('H'), gate('Z'), gate('H')]);
  ok('H Z H = X (up to phase)', close(samePhaseless(HZH, TEXTBOOK.X), 1, 1e-12));
  ok('S² = Z', close(samePhaseless(unitaryOf([gate('S'), gate('S')]), TEXTBOOK.Z), 1, 1e-12));
  ok('T² = S', close(samePhaseless(unitaryOf([gate('T'), gate('T')]), TEXTBOOK.S), 1, 1e-12));
  const XY = unitaryOf([gate('SX'), { kind: 'gate', gate: 'Ry', label: 'Ry', axis: [0, 1, 0], angle: Math.PI / 2 }]);
  const YX = unitaryOf([{ kind: 'gate', gate: 'Ry', label: 'Ry', axis: [0, 1, 0], angle: Math.PI / 2 }, gate('SX')]);
  const r1 = blochOf(mapply(XY, spinorFromAngles(0, 0))), r2 = blochOf(mapply(YX, spinorFromAngles(0, 0)));
  ok('Rx(90°) then Ry(90°) ≠ reverse order', !vclose(r1, r2, 1e-3), `${r1.map((v) => v.toFixed(2))} vs ${r2.map((v) => v.toFixed(2))}`);
}

// 3. 2π rotation: r unchanged, state picks up −1
{
  const R = rotation([0, 0, 1], 2 * Math.PI);
  ok('R_z(2π) = −I', close(R[0].re, -1, 1e-12) && close(R[3].re, -1, 1e-12) && cabs(R[1]) < 1e-12);
  const T = compile({ start: [1, 0, 0], segs: [{ kind: 'gate', gate: 'Rz', label: 'Rz', axis: [0, 0, 1], angle: 2 * Math.PI }] }, base);
  const s = T.at(T.duration);
  ok('2π turn: needle home', vclose(s.r, [1, 0, 0], 1e-9));
  ok('2π turn: global phase reads π (state × −1)', close(Math.abs(globalPhase(s.psi!)), Math.PI, 1e-9), `γ = ${globalPhase(s.psi!).toFixed(6)}`);
}

// 4. r from amplitudes equals r from rotating the vector
{
  let worst = 0;
  for (let i = 0; i < 300; i++) {
    const r0 = randState(), ax = randState(), a = (rnd() * 2 - 1) * 7;
    const { theta, phi } = anglesOf(r0);
    const viaSpinor = blochOf(mapply(rotation(ax, a), spinorFromAngles(theta, phi)));
    const viaVec = rotateVec(r0, ax, a);
    worst = Math.max(worst, norm([viaSpinor[0] - viaVec[0], viaSpinor[1] - viaVec[1], viaSpinor[2] - viaVec[2]]));
  }
  ok('SU(2) and SO(3) pictures agree (300 random cases)', worst < 1e-12, `max error ${worst.toExponential(2)}`);
  // right-hand rule: +90° about z takes x to y
  ok('R_z(+90°) takes +x to +y (right-hand rule)', vclose(rotateVec([1, 0, 0], [0, 0, 1], Math.PI / 2), [0, 1, 0], 1e-12));
  // spinor convention: |+i⟩ = (|0⟩ + i|1⟩)/√2 sits on +y
  ok('|0⟩+i|1⟩ sits on +y', vclose(blochOf([c(Math.SQRT1_2), c(0, Math.SQRT1_2)]), [0, 1, 0], 1e-12));
}

// 5. Rabi formula vs the Bloch solver (detuned square pulse)
{
  const W = 2 * Math.PI * 25e6, d = 2 * Math.PI * 9e6;
  let worst = 0;
  for (const t of [3e-9, 11e-9, 20e-9, 47e-9, 133e-9]) {
    const T = compile({ start: [0, 0, 1], segs: [{ kind: 'drive', label: 'd', omega: W, chi: 0, dur: t, shape: 'square' }] }, { ...base, delta: d });
    const P1 = (1 - T.at(T.duration).r[2]) / 2;
    worst = Math.max(worst, Math.abs(P1 - rabiP1(W, d, t)));
  }
  ok('Rabi: P1 = Ω²/(Ω²+δ²)·sin²(√(Ω²+δ²)t/2)', worst < 1e-9, `max error ${worst.toExponential(2)}`);
  // 20 ns at 25 MHz is a π pulse
  const T = compile({ start: [0, 0, 1], segs: [{ kind: 'drive', label: 'π', omega: W, chi: 0, dur: 20e-9, shape: 'square' }] }, base);
  ok('20 ns at Ω/2π = 25 MHz is a π pulse', close(T.at(T.duration).r[2], -1, 1e-9));
  // a drive with χ = 0 rotates about +x: |0⟩ → −y after a π/2 pulse
  const Th = compile({ start: [0, 0, 1], segs: [{ kind: 'drive', label: 'π/2', omega: W, chi: 0, dur: 10e-9, shape: 'square' }] }, base);
  ok('χ = 0 drive turns |0⟩ about +x toward −y', vclose(Th.at(Th.duration).r, [0, -1, 0], 1e-9));
  // Gaussian pulse with peak / GAUSS_AREA gives the same π rotation
  const Tg = compile({ start: [0, 0, 1], segs: [{ kind: 'drive', label: 'π', omega: W / GAUSS_AREA, chi: 0, dur: 20e-9, shape: 'gauss' }] }, base);
  ok('Gaussian π pulse (peak scaled by area) ends at |1⟩', close(Tg.at(Tg.duration).r[2], -1, 1e-3), `z = ${Tg.at(Tg.duration).r[2].toFixed(5)}`);
}

// 6. Ramsey: fringe frequency = |δ|, sign of the drift follows the convention
{
  const W = 2 * Math.PI * 25e6, d = 2 * Math.PI * 2e6;
  const half: Segment = { kind: 'drive', label: 'π/2', omega: W, chi: 0, dur: 10e-9, shape: 'square' };
  const P = (tau: number) => {
    const T = compile({ start: [0, 0, 1], segs: [half, { kind: 'idle', label: 'wait', dur: tau }, half] }, { ...base, delta: d });
    return (1 - T.at(T.duration).r[2]) / 2;
  };
  // sample one period of 1/2 MHz = 500 ns: P1 must repeat
  const a = P(100e-9), b = P(600e-9);
  ok('Ramsey fringe period = 2π/|δ|', close(a, b, 2e-3), `P(100 ns) ${a.toFixed(4)} · P(600 ns) ${b.toFixed(4)}`);
  // during a wait with δ > 0 the vector precesses counter-clockwise (φ increases)
  const T = compile({ start: [1, 0, 0], segs: [{ kind: 'idle', label: 'wait', dur: 50e-9 }] }, { ...base, delta: d });
  const phi = anglesOf(T.at(T.duration).r).phi;
  ok('δ > 0: φ grows during a wait', close(phi, d * 50e-9, 1e-9), `φ = ${(phi * 180 / Math.PI).toFixed(2)}°`);
}

// 7. relaxation
{
  const noise = { T1: 30e-6, T2: 20e-6 };
  const t = 15e-6;
  const r = evolve([1, 0, 0], [0, 0, 0], noise, t);
  ok('free decay: x = e^(−t/T2)', close(r[0], Math.exp(-t / noise.T2), 1e-9), `x = ${r[0].toFixed(6)}`);
  const z = evolve([0, 0, -1], [0, 0, 0], noise, t)[2];
  ok('T1: z = 1 + (z0 − 1)e^(−t/T1)', close(z, 1 - 2 * Math.exp(-t / noise.T1), 1e-9), `z = ${z.toFixed(6)}`);
  let maxLen = 0;
  for (let i = 0; i < 200; i++) {
    const v = evolve(randState(), driveVector(rnd() * 3e8, rnd() * 6, (rnd() - 0.5) * 2e8), noise, rnd() * 4e-5);
    maxLen = Math.max(maxLen, norm(v));
  }
  ok('|r| ≤ 1 under drive + relaxation (200 random runs)', maxLen <= 1 + 1e-9, `max |r| = ${maxLen.toFixed(9)}`);
}

// 8. ensemble dephasing and echo
{
  const sigma = 2 * Math.PI * 1.5e6, ens = 2000;
  const W = 2 * Math.PI * 25e6;
  const setup: Setup = { noise: NO_NOISE, delta: 0, ensemble: ens, spread: sigma, seed: 3 };
  const half: Segment = { kind: 'gate', gate: 'SX', label: '√X', axis: [1, 0, 0], angle: Math.PI / 2 };
  const tau = 150e-9;
  const T = compile({ start: [0, 0, 1], segs: [half, { kind: 'idle', label: 'wait', dur: tau }] }, setup);
  const m = T.at(T.duration).mean!;
  const expect = Math.exp(-((sigma * tau) ** 2) / 2);
  ok('ensemble: |mean| = e^(−σ²t²/2)', close(norm(m), expect, 0.01), `${norm(m).toFixed(4)} vs ${expect.toFixed(4)}`);
  const echo = compile({ start: [0, 0, 1], segs: [half, { kind: 'idle', label: 'wait', dur: tau }, gate('X'), { kind: 'idle', label: 'wait', dur: tau }] }, setup);
  const me = echo.at(echo.duration).mean!;
  ok('spin echo refocuses the ensemble (no T2)', close(norm(me), 1, 1e-9), `|mean| = ${norm(me).toFixed(9)}`);
  const withT2 = compile(echo.prog, { ...setup, noise: { T1: 1e-3, T2: 2e-6 } });
  const m2 = norm(withT2.at(withT2.duration).mean!);
  ok('echo cannot undo T2: |mean| ≈ e^(−2τ/T2)', close(m2, Math.exp(-2 * tau / 2e-6), 0.01), `${m2.toFixed(4)}`);
  void W;
}

// 9. shot statistics
{
  const T = compile({ start: [Math.sin(1), 0, Math.cos(1)], segs: [] }, base);
  const p = T.pPlus(0, [0, 0, 1]);
  const N = 100000, k = binomial(N, p, mulberry32(9));
  const se = Math.sqrt(p * (1 - p) / N);
  ok('10⁵ seeded shots within 4 standard errors of P', Math.abs(k / N - p) < 4 * se, `p̂ = ${(k / N).toFixed(4)} · P = ${p.toFixed(4)}`);
  ok('P(+z) = cos²(θ/2)', close(p, Math.cos(0.5) ** 2, 1e-12));
  // measurement segments collapse onto ±n and are repeatable with the seed
  const seg: Segment = { kind: 'measure', label: 'Mz', axis: [0, 0, 1] };
  const A = compile({ start: [1, 0, 0], segs: [seg, seg, seg] }, base), B = compile({ start: [1, 0, 0], segs: [seg, seg, seg] }, base);
  ok('measurement collapses to ±z', Math.abs(Math.abs(A.at(A.duration).r[2]) - 1) < 1e-12);
  ok('repeat measurement gives the same answer', A.pieces[1].outcome === A.pieces[0].outcome && A.pieces[2].outcome === A.pieces[0].outcome);
  ok('same seed, same outcomes', A.pieces.map((p) => p.outcome).join() === B.pieces.map((p) => p.outcome).join());
}

// 10. trajectory is continuous across pieces
{
  const T = compile({ start: [0, 0, 1], segs: [gate('H'), gate('T'), gate('H'), { kind: 'drive', label: 'd', omega: 2e8, chi: 1, dur: 30e-9, shape: 'gauss' }] }, base);
  let jump = 0;
  for (let i = 1; i < T.trace.length; i++) {
    const a = T.trace[i - 1].r, b = T.trace[i].r;
    jump = Math.max(jump, norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]));
  }
  ok('trace has no jumps between pieces', jump < 0.05, `max step ${jump.toFixed(4)}`);
  const s = T.at(T.duration);
  ok('|ψ⟩ tracked through a shaped pulse stays normalised', close(cabs(s.psi![0]) ** 2 + cabs(s.psi![1]) ** 2, 1, 1e-9));
  void cmul;
}

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
