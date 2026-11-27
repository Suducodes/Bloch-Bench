// Bottom-left readout (ket or density matrix, angles, populations, phase dial), the live narration
// and the title meta line. All text is generated from the current state with its numbers.
import type { Store } from '../engine/store';
import { TWO_PI } from '../engine/store';
import { anglesOf, nameOf, norm, type Vec3, purity } from '../physics/qubit';
import { phaseAt, type State } from '../physics/program';
import { ketHTML, kets } from './ket';
import { fmtTime, sgn } from './format';

const D = (r: number) => (r * 180) / Math.PI;

export class Readout {
  private ket: HTMLElement; private grid: HTMLElement; private story: HTMLElement;
  private meta = document.getElementById('brand-meta')!;
  private o: Record<string, HTMLElement> = {};
  private hand!: SVGLineElement; private dot!: SVGCircleElement; private dialK!: HTMLElement;

  constructor(private st: Store) {
    this.ket = document.getElementById('ro-ket')!;
    this.grid = document.getElementById('ro-grid')!;
    this.story = document.getElementById('story')!;
    this.grid.innerHTML = `
      <div><span class="k">θ polar</span><output data-o="th"></output></div>
      <div><span class="k">φ azimuth</span><output data-o="ph"></output></div>
      <div class="dial" title="Global phase: invisible on the sphere">
        <svg viewBox="-30 -30 60 60"><circle r="24" fill="none" stroke="rgba(233,230,221,.16)"/>
          <path d="M-27 0H27M0-27V27" stroke="rgba(233,230,221,.08)"/>
          <text x="27" y="-4" font-size="7" fill="#6c7781" text-anchor="end" font-family="IBM Plex Mono">+1</text>
          <text x="-27" y="-4" font-size="7" fill="#6c7781" font-family="IBM Plex Mono">−1</text>
          <line x1="0" y1="0" x2="22" y2="0" stroke="#f3d38e" stroke-width="2" stroke-linecap="round"/>
          <circle r="2.6" fill="#f3d38e"/></svg>
        <span class="k" data-o="dial">e<sup>iγ</sup></span></div>
      <div><span class="k">P(0)</span><output data-o="p0" class="teal"></output></div>
      <div><span class="k">P(1)</span><output data-o="p1" class="teal"></output></div>
      <div><span class="k">|r| length</span><output data-o="len"></output></div>
      <div><span class="k">purity</span><output data-o="pur"></output></div>`;
    this.grid.querySelectorAll<HTMLElement>('[data-o]').forEach((e) => { this.o[e.dataset.o!] = e; });
    this.hand = this.grid.querySelector('line')!;
    this.dot = this.grid.querySelectorAll('circle')[1] as SVGCircleElement;
    this.dialK = this.o.dial;
  }

  update() {
    const st = this.st, s = st.state;
    const hidden = !!st.s.hidden;
    const r = s.mean && st.s.ensOn ? s.mean : s.r;
    const { theta, phi } = anglesOf(s.r);
    const L = norm(s.r);
    const P0 = (1 + r[2]) / 2;
    if (hidden) {
      this.ket.innerHTML = `<span class="lhs">${ketHTML('ψ')}</span> = <span style="color:var(--muted)">hidden — measure it</span>`;
      for (const k of ['th', 'ph', 'p0', 'p1', 'len', 'pur']) this.o[k].textContent = '?';
      this.setDial(null);
      this.story.innerHTML = 'A state has been prepared and hidden. Each measurement uses a fresh copy. Which axes do you need?';
      this.meta.textContent = 'θ ? · φ ? · hidden state';
      return;
    }
    // ket or density matrix
    const named = nameOf(s.r);
    if (L > 0.999) {
      const a = Math.cos(theta / 2), b = Math.sin(theta / 2);
      const phTxt = b > 1e-3 && a > 1e-3 ? `<span class="num">e<sup>i·${D(phi).toFixed(1)}°</sup></span> ` : '';
      const t0 = a > 5e-4 ? `<span class="num">${a.toFixed(3)}</span> ${ketHTML('0')}` : '';
      const t1 = b > 5e-4 ? `<span class="num">${b.toFixed(3)}</span> ${phTxt}${ketHTML('1')}` : '';
      this.ket.innerHTML = `<span class="lhs">${ketHTML('ψ')}</span> = ${[t0, t1].filter(Boolean).join(' + ')}${named ? `<span class="named">= ${ketHTML(named)}</span>` : ''}`;
    } else {
      const rr: Vec3 = s.r;
      const off = `${sgn(rr[0] / 2)} ${rr[1] <= 0 ? '+' : '−'} ${Math.abs(rr[1] / 2).toFixed(3)}i`;
      const offc = `${sgn(rr[0] / 2)} ${rr[1] >= 0 ? '+' : '−'} ${Math.abs(rr[1] / 2).toFixed(3)}i`;
      this.ket.innerHTML = `<span class="lhs">ρ</span> = <span style="color:var(--muted);font-size:12px">mixed: inside the globe</span>
        <div class="rho"><span>${((1 + rr[2]) / 2).toFixed(3)}</span><span>${off}</span><span>${offc}</span><span>${((1 - rr[2]) / 2).toFixed(3)}</span></div>`;
    }
    this.o.th.textContent = L > 1e-3 ? `${D(theta).toFixed(1)}°` : '—';
    this.o.ph.textContent = L > 1e-3 && Math.sin(theta) > 1e-3 ? `${D(phi).toFixed(1)}°` : '—';
    this.o.p0.textContent = P0.toFixed(3);
    this.o.p1.textContent = (1 - P0).toFixed(3);
    this.o.len.textContent = L.toFixed(3);
    this.o.pur.textContent = purity(s.r).toFixed(3);
    this.setDial(phaseAt(s));
    this.story.innerHTML = this.narrate(s);
    this.meta.textContent = `θ ${D(theta).toFixed(1)}° · φ ${D(phi).toFixed(1)}° · |r| ${L.toFixed(3)} · P(1) ${(1 - (1 + s.r[2]) / 2).toFixed(3)}`;
  }

  private setDial(g: number | null) {
    if (g === null) {
      this.hand.style.opacity = '0'; this.dot.style.opacity = '0';
      this.dialK.innerHTML = 'phase —';
      return;
    }
    this.hand.style.opacity = '1'; this.dot.style.opacity = '1';
    const x = Math.cos(g) * 22, y = -Math.sin(g) * 22;
    this.hand.setAttribute('x2', x.toFixed(2)); this.hand.setAttribute('y2', y.toFixed(2));
    this.dot.setAttribute('cx', x.toFixed(2)); this.dot.setAttribute('cy', y.toFixed(2));
    const deg = ((D(g) % 360) + 540) % 360 - 180;
    const txt = Math.abs(deg) < 0.5 ? '+1' : Math.abs(Math.abs(deg) - 180) < 0.5 ? '−1' : Math.abs(deg - 90) < 0.5 ? '+i' : Math.abs(deg + 90) < 0.5 ? '−i' : `${deg.toFixed(0)}°`;
    this.dialK.innerHTML = `e<sup>iγ</sup> ${txt}`;
  }

  private narrate(s: State): string {
    const st = this.st, pc = s.piece;
    const ens = s.mean && st.s.ensOn ? ` Ensemble mean <span class="t">|m| = ${norm(s.mean).toFixed(2)}</span>${norm(s.mean) < 0.4 ? ': the spins have fanned out' : ''}.` : '';
    if (!pc) {
      const { theta, phi } = anglesOf(s.r);
      return `The needle points at <b>θ = ${D(theta).toFixed(1)}°, φ = ${D(phi).toFixed(1)}°</b>. Drag the gold bead to move it, or ${st.s.mode === 'gates' ? 'press a gate' : st.s.mode === 'pulses' ? 'add a pulse' : 'build a sequence'}.`;
    }
    const seg = pc.seg, done = s.u >= 1;
    const from = nameOf(pc.start.r), to = nameOf(pc.end.r);
    const path = from && to && from !== to ? ` ${kets(`|${from}⟩`)} → ${kets(`|${to}⟩`)}.` : '';
    if (seg.kind === 'gate') {
      const ang = D(seg.angle * s.u);
      return `${done ? 'Turned' : 'Turning'} <b>${sgnDeg(ang)}</b> about <span class="c">${axisName(seg.axis)}</span>: gate ${seg.label} is a rotation.${path}`;
    }
    if (seg.kind === 'drive') {
      const d = st.setup().delta / TWO_PI / 1e6;
      const elapsed = (pc.p1 - pc.p0) * s.u;
      const dTxt = st.s.mystery !== null ? 'an unknown detuning' : `δ/2π = ${d.toFixed(1)} MHz`;
      const tilt = Math.abs(d) > 0.05 && st.s.mystery === null ? ' The axis tilts out of the equator, so the vector cannot reach the opposite pole.' : '';
      return `Driving ${seg.shape === 'gauss' ? 'a Gaussian pulse ' : ''}at <span class="c">Ω/2π = ${(seg.omega / TWO_PI / 1e6).toFixed(1)} MHz</span>, χ = ${D(seg.chi).toFixed(0)}°, ${dTxt}. <b>${fmtTime(elapsed)}</b> of ${fmtTime(pc.p1 - pc.p0)}.${tilt}${ens}`;
    }
    if (seg.kind === 'idle') {
      const elapsed = (pc.p1 - pc.p0) * s.u, dl = st.setup().delta;
      const prec = dl && st.s.mystery === null ? ` With δ/2π = ${(dl / TWO_PI / 1e6).toFixed(2)} MHz the vector precesses about z by <b>${sgnDeg(D(dl * elapsed) % 360)}</b>.` : dl ? ' It precesses about z at the hidden detuning.' : ' No detuning: in the rotating frame the vector stands still.';
      const decay = st.setup().noise.T1 < Infinity ? ` Length <b>|r| = ${norm(s.r).toFixed(3)}</b>.` : '';
      return `Waiting <b>${fmtTime(elapsed)}</b> of ${fmtTime(pc.p1 - pc.p0)}.${prec}${decay}${ens}`;
    }
    const n = axisName(seg.axis);
    if (s.u < 0.62) return `Measuring along <span class="t">${n}</span>: P(+1) = <b>${pc.pPlus!.toFixed(3)}</b>, P(−1) = <b>${(1 - pc.pPlus!).toFixed(3)}</b>. One outcome is drawn…`;
    return `Outcome <span class="t">${pc.outcome! > 0 ? '+1' : '−1'}</span>. The state is now ${kets(`|${nameOf(pc.end.r) ?? '?'}⟩`)}; θ and φ before the measurement are gone. Measuring again along ${n} gives the same answer.`;
  }
}

function sgnDeg(d: number) { return `${d < -0.05 ? '−' : ''}${Math.abs(d).toFixed(0)}°`; }
export function axisName(a: Vec3): string {
  const n = Math.hypot(...a), [x, y, z] = a.map((v) => v / n);
  const near = (v: number, t: number) => Math.abs(v - t) < 1e-6;
  if (near(x, 1)) return '+x'; if (near(x, -1)) return '−x';
  if (near(y, 1)) return '+y'; if (near(y, -1)) return '−y';
  if (near(z, 1)) return '+z'; if (near(z, -1)) return '−z';
  if (near(y, 0) && near(x, Math.SQRT1_2) && near(z, Math.SQRT1_2)) return '(x+z)/√2';
  const th = Math.acos(Math.max(-1, Math.min(1, z))), ph = Math.atan2(y, x);
  return `n(θ ${D(th).toFixed(0)}°, φ ${D(ph < 0 ? ph + TWO_PI : ph).toFixed(0)}°)`;
}
