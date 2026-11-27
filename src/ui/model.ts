// The Model sheet: conventions, equations, solvers, default numbers and honest limits.
import { ketHTML as k } from './ket';

export function buildModel(root: HTMLElement, close: () => void) {
  root.innerHTML = `
    <button class="x" aria-label="Close">✕</button>
    <div class="brand-row"><span>What is being computed</span></div>
    <h3>The model behind every number</h3>
    <p class="blurb">Every action becomes a program: gates, pulses, waits and measurements. One solver turns it into a trajectory, and the needle, trace, plots, readouts and experiment checks all read that same trajectory. Thirty-eight automated tests check it against textbook results.</p>
    <div class="cols">
      <div>
        <h4>Conventions</h4>
        <span class="eq">${k('ψ')} = cos(θ/2) ${k('0')} + e<sup>iφ</sup> sin(θ/2) ${k('1')}<br>r = (sinθ cosφ, sinθ sinφ, cosθ)</span>
        <p>${k('0')} is the north pole and the ground state. Opposite points on the sphere are orthogonal states.</p>
        <span class="eq">R<sub>n</sub>(α) = exp(−iα n·σ/2)</span>
        <p>turns r by +α about n, by the right-hand rule. Every one-qubit gate is one such rotation, up to a global phase. That phase is invisible on the sphere, so the phase dial tracks it separately: a full 2π turn brings the needle home while the dial reads −1.</p>
      </div>
      <div>
        <h4>Drive and decay</h4>
        <span class="eq">H/ħ = ½[Ω cosχ σx + Ω sinχ σy + δ σz]<br>δ = ω<sub>drive</sub> − ω<sub>qubit</sub></span>
        <p>This is the rotating frame. With relaxation, the Bloch equations are</p>
        <span class="eq">dr/dt = Ω⃗ × r − (x/T2, y/T2, (z−1)/T1)<br>Ω⃗ = (Ω cosχ, Ω sinχ, δ),  T2 ≤ 2·T1</span>
        <p>The lab view adds the fast spin about z at ω<sub>q</sub>/2π = 5 GHz, slowed so you can follow it (the real rate is about 100 turns per π pulse). Gaussian pulses are σ = length/6, cut into 40 exact slices.</p>
      </div>
      <div>
        <h4>Measurement and solvers</h4>
        <span class="eq">P(±1 along n) = (1 ± r·n)/2</span>
        <p>A shot collapses the state to ±n and is added to the program. Copies and tomography sample fresh, identical states from a seeded generator, so a replay gives the same counts.</p>
        <p>Each constant piece is solved exactly: SU(2) rotations when there is no noise (so the global phase is known), and the matrix exponential of the 4×4 Bloch generator with noise. Frame rate never changes a result. The ensemble uses Gaussian quantiles of δ, which gives T2* = √2/σ.</p>
      </div>
    </div>
    <p class="limits"><b>Teaching model.</b> One qubit only: two entangled qubits cannot be drawn as two Bloch spheres. Ideal gates are instantaneous and shown at a constant turning rate. For a superconducting qubit, x, y and z are directions in an abstract state space, not in the room (for a spin-½ particle they are real directions). Relaxation is Markovian at zero temperature (z relaxes to +1). Default numbers are typical of a transmon: π pulse 20 ns at Ω/2π = 25 MHz, T1 = 40 µs, T2 = 25 µs.</p>`;
  root.querySelector('.x')!.addEventListener('click', close);
}
