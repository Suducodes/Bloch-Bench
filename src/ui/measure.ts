// Measurement tool: one collapsing shot (added to the program), or many fresh copies for statistics,
// or three-axis tomography that draws its estimate as a teal ghost needle.
import { type Store, AXES } from '../engine/store';
import { mulberry32, binomial } from '../physics/rng';
import { type Vec3, dot, norm } from '../physics/qubit';

export class Measure {
  counts = { plus: 0, minus: 0 };
  private rnd = mulberry32(1234);
  private el: HTMLElement;
  private bars: { pi: HTMLElement; pt: HTMLElement; mi: HTMLElement; mt: HTMLElement; po: HTMLElement; mo: HTMLElement };
  private note: HTMLElement;
  onTomo: (r: Vec3 | null) => void = () => {};
  onFlash: () => void = () => {};
  tomo: Vec3 | null = null;
  /** counts per axis, for the hidden-state experiment */
  seen: Record<'x' | 'y' | 'z', number> = { x: 0, y: 0, z: 0 };

  constructor(private st: Store) {
    this.el = document.getElementById('measure')!;
    this.el.innerHTML = `
      <h5><span>Measurement</span><span class="seg teal" id="m-axis"><button data-a="z">z</button><button data-a="x">x</button><button data-a="y">y</button></span></h5>
      <div class="m-bars">
        <span class="lab">+1</span><div class="m-bar"><i data-b="pi"></i><b data-b="pt"></b></div><output data-b="po"></output>
        <span class="lab">−1</span><div class="m-bar"><i data-b="mi"></i><b data-b="mt"></b></div><output data-b="mo"></output>
      </div>
      <div class="m-leg"><span>counted</span><span class="th">predicted P</span></div>
      <div class="m-acts" style="margin-top:8px">
        <button class="btn teal" data-m="shot" title="Measure this qubit: the state collapses">Shot</button>
        <button class="btn teal" data-m="100" title="Measure 100 fresh copies">×100</button>
        <button class="btn teal" data-m="1000" title="Measure 1000 fresh copies">×1000</button>
        <button class="btn teal" data-m="tomo" title="1000 copies on each of x, y, z">Tomo</button>
      </div>
      <p class="m-note" id="m-note"></p>`;
    const q = (k: string) => this.el.querySelector(`[data-b="${k}"]`) as HTMLElement;
    this.bars = { pi: q('pi'), pt: q('pt'), mi: q('mi'), mt: q('mt'), po: q('po'), mo: q('mo') };
    this.note = this.el.querySelector('#m-note')!;
    this.el.querySelector('#m-axis')!.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).dataset.a as 'x' | 'y' | 'z';
      if (a) { st.ui((s) => { s.measureAxis = a; }); this.reset(); this.onFlash(); }
    });
    this.el.querySelector('.m-acts')!.addEventListener('click', (e) => {
      const m = (e.target as HTMLElement).dataset.m;
      if (!m) return;
      if (m === 'shot') this.shot();
      else if (m === 'tomo') this.tomography();
      else this.copies(+m);
    });
    st.on((why) => { if (why === 'prog') this.reset(true); });
  }

  /** the vector a measurement sees: the ensemble mean when an ensemble is shown */
  private seenVector(): Vec3 {
    const s = this.st.state;
    return s.mean && this.st.s.ensOn ? s.mean : s.r;
  }
  pPlus(axis = this.st.s.measureAxis) { return (1 + dot(this.seenVector(), AXES[axis])) / 2; }

  reset(keepTomo = false) {
    this.counts = { plus: 0, minus: 0 };
    if (!keepTomo && this.tomo) { this.tomo = null; this.onTomo(null); }
    this.update();
  }

  shot() {
    const a = this.st.s.measureAxis;
    this.st.append({ kind: 'measure', label: `M${a}`, axis: AXES[a] });
    this.seen[a] += 1;
  }

  copies(n: number) {
    const a = this.st.s.measureAxis, p = this.pPlus();
    if (this.st.playing) this.st.pause();
    const k = binomial(n, p, this.rnd);
    this.counts.plus += k; this.counts.minus += n - k;
    this.seen[a] += n;
    this.onFlash();
    this.update(`${n} fresh copies along ${a}: <b>${k}</b> gave +1, <b>${n - k}</b> gave −1.`);
  }

  tomography() {
    const est: number[] = [];
    for (const a of ['x', 'y', 'z'] as const) {
      const p = this.pPlus(a), k = binomial(1000, p, this.rnd);
      est.push((2 * k) / 1000 - 1);
      this.seen[a] += 1000;
    }
    this.tomo = est as Vec3;
    this.onTomo(this.tomo);
    const r = this.seenVector(), err = norm([est[0] - r[0], est[1] - r[1], est[2] - r[2]]);
    this.update(`3000 copies: r̂ = (${est.map((v) => v.toFixed(2)).join(', ')}). ${this.st.s.hidden ? 'The teal ghost is your estimate.' : `The teal ghost is ${err.toFixed(3)} from the true vector; more copies shrink this as 1/√N.`}`);
  }

  update(msg?: string) {
    const p = this.pPlus(), n = this.counts.plus + this.counts.minus;
    const hidden = !!this.st.s.hidden;
    this.el.querySelectorAll<HTMLElement>('#m-axis button').forEach((b) => b.classList.toggle('on', b.dataset.a === this.st.s.measureAxis));
    const fp = n ? this.counts.plus / n : 0, fm = n ? this.counts.minus / n : 0;
    this.bars.pi.style.width = `${fp * 100}%`; this.bars.mi.style.width = `${fm * 100}%`;
    this.bars.pt.style.left = `calc(${p * 100}% - 1px)`; this.bars.mt.style.left = `calc(${(1 - p) * 100}% - 1px)`;
    this.bars.pt.style.display = this.bars.mt.style.display = hidden ? 'none' : '';
    this.bars.po.textContent = n ? `${this.counts.plus}` : hidden ? '?' : p.toFixed(3);
    this.bars.mo.textContent = n ? `${this.counts.minus}` : hidden ? '?' : (1 - p).toFixed(3);
    if (msg) this.note.innerHTML = msg;
    else if (!n) this.note.innerHTML = hidden ? 'Count fresh copies along each axis. The bars fill with what you counted.' : `Born rule along ${this.st.s.measureAxis}: P(+1) = (1 + r·n)/2 = <b>${p.toFixed(3)}</b>. Count copies to see it emerge.`;
  }
}
