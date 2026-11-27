// Seven experiments that check themselves against the trajectory.
import { type Store, type Mode, TWO_PI } from '../engine/store';
import { NAMED, norm, unit, dot, nameOf, type Vec3 } from '../physics/qubit';
import type { Segment } from '../physics/program';
import { mulberry32 } from '../physics/rng';
import type { Controls } from './controls';
import type { Measure } from './measure';
import { kets } from './ket';

interface Task {
  id: string; mode: Mode; title: string; body: string; tip: string; learn: string;
  enter?: () => void; leave?: () => void;
  check?: () => boolean;
  ask?: 'number' | 'state';
  answer?: (v: string) => boolean;
}

const near = (a: Vec3, b: Vec3, tol = 0.02) => norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]) < tol;
const gatesOnly = (segs: Segment[]) => segs.every((s) => s.kind === 'gate');
const sig = (segs: Segment[]) => segs.map((s) => s.label).join(' ');

export class Experiments {
  done = new Set<string>();
  active: string | null = null;
  private list = document.getElementById('task-list')!;
  private panel = document.getElementById('tasks')!;
  tasks: Task[];
  onMode: (m: Mode) => void = () => {};

  constructor(private st: Store, private ctl: Controls, private meas: Measure) {
    const rnd = mulberry32(Date.now() & 0xffff);
    const end = () => st.traj.at(st.traj.duration);
    const atEnd = () => !st.playing && st.t >= st.traj.duration - 1e-9 && st.traj.pieces.length > 0;
    this.tasks = [
      {
        id: 'plusi', mode: 'gates', title: 'Reach |+i⟩ from |0⟩ in two gates',
        body: 'Start at the north pole and land exactly on +y using only two gates from the keypad.',
        tip: 'One gate takes you to the equator; the second turns you around z.',
        learn: 'H then S works, and so do others: the sphere only cares where you end up, not the path.',
        enter: () => st.setStart([0, 0, 1]),
        check: () => atEnd() && near(st.s.start, [0, 0, 1]) && st.s.segs.length === 2 && gatesOnly(st.s.segs) && near(end().r, [0, 1, 0]),
      },
      {
        id: 'hzh', mode: 'gates', title: 'Show that H Z H = X',
        body: 'From |0⟩, press X and Pin the result. Then return to |0⟩ and run H, Z, H.',
        tip: 'Watch the coral spindle: Z turns about +z, but H moves that axis to +x.',
        learn: 'Both end at |1⟩: the same rotation. The phase dial differs by 180°: as rotations they differ by −1, a global phase the sphere cannot show.',
        enter: () => st.setStart([0, 0, 1]),
        check: () => {
          const p = this.ctl.pinned; if (!p || !atEnd()) return false;
          const a = sig(p.segs), b = sig(st.s.segs);
          return ((a === 'X' && b === 'H Z H') || (a === 'H Z H' && b === 'X')) && near(p.start, st.s.start) && near(p.end, end().r);
        },
      },
      {
        id: 'order', mode: 'gates', title: 'Show that order matters',
        body: 'From |0⟩, apply Rx(90°) then Ry(90°) and Pin. Return to |0⟩ and apply them the other way round.',
        tip: 'Set α to 90° and use the Rx(α) and Ry(α) keys.',
        learn: 'Different end points: rotations about different axes do not commute, so neither do the gates.',
        enter: () => { st.setStart([0, 0, 1]); st.ui((s) => { s.alphaDeg = 90; }); this.ctl.refresh(); },
        check: () => {
          const p = this.ctl.pinned; if (!p || !atEnd()) return false;
          const A = p.segs, B = st.s.segs;
          if (A.length !== 2 || B.length !== 2 || !gatesOnly(A) || !gatesOnly(B)) return false;
          if (A[0].label !== B[1].label || A[1].label !== B[0].label || A[0].label === A[1].label) return false;
          const a0 = (A[0] as { axis: Vec3 }).axis, a1 = (A[1] as { axis: Vec3 }).axis;
          return Math.abs(dot(unit(a0), unit(a1))) < 0.99 && near(p.start, st.s.start) && !near(p.end, end().r, 0.2);
        },
      },
      {
        id: 'pi', mode: 'pulses', title: 'Calibrate a π pulse',
        body: 'Set the Rabi rate Ω/2π to 10 MHz. From |0⟩, find the pulse length that lands on |1⟩ (P(1) > 0.995), then Add pulse.',
        tip: 'Drag on the Rabi plot to choose the length; the first peak is the π pulse.',
        learn: 't<sub>π</sub> = 1/(2·Ω/2π) = 50 ns. Half of it is a π/2 pulse. Real labs calibrate exactly this way.',
        enter: () => { st.setStart([0, 0, 1]); st.ui((s) => { s.deltaMHz = 0; s.shape = 'square'; }, true); this.ctl.refresh(); },
        check: () => {
          if (!atEnd() || st.s.segs.length !== 1) return false;
          const s0 = st.s.segs[0];
          return s0.kind === 'drive' && Math.abs(s0.omega / TWO_PI / 1e6 - 10) < 0.3 && near(st.s.start, [0, 0, 1]) && (1 - end().r[2]) / 2 > 0.995;
        },
      },
      {
        id: 'ramsey', mode: 'pulses', title: 'Measure a hidden detuning',
        body: 'The drive is now off resonance by an unknown δ. Load the Ramsey preset and read the fringe period on the Ramsey plot. What is δ/2π?',
        tip: 'Period T of the fringes → |δ|/2π = 1/T. Drag on the plot to read times.',
        learn: 'Ramsey fringes oscillate at |δ|: this is how labs find a qubit frequency to kHz precision.',
        enter: () => { st.ui((s) => { s.mystery = Math.round((0.8 + rnd() * 2.7) * 20) / 20; }, true); this.ctl.refresh(); },
        leave: () => { st.ui((s) => { s.mystery = null; }, true); this.ctl.refresh(); },
        ask: 'number',
        answer: (v) => Math.abs(Math.abs(parseFloat(v)) - (st.s.mystery ?? NaN)) <= 0.1,
      },
      {
        id: 'echo', mode: 'noise', title: 'Bring the signal back with a spin echo',
        body: 'Turn on the ensemble. Apply π/2, wait, π, then wait the same time again. The faint needles fan out, then fold back together.',
        tip: 'The Spin echo preset does it; or build it with the π/2, π and Wait keys.',
        learn: 'The π pulse swaps fast and slow spins, so the spread undoes itself. T2 decay is not undone: that is why T2 > T2*.',
        enter: () => { st.ui((s) => { s.ensOn = true; }, true); this.ctl.build('noise'); },
        check: () => {
          if (!atEnd() || !st.s.ensOn) return false;
          const tr = st.traj.trace;
          const minM = Math.min(...tr.map((x) => (x.m ? norm(x.m) : 1)));
          const idles = st.s.segs.filter((x) => x.kind === 'idle');
          return idles.length >= 2 && minM < 0.5 && norm(end().mean ?? [0, 0, 0]) > 0.8;
        },
      },
      {
        id: 'hidden', mode: 'gates', title: 'Identify a hidden state',
        body: 'A state is prepared and hidden. Measure fresh copies along z, x and y, then name it.',
        tip: 'Use ×1000 in the Measurement panel on each axis. 50/50 along an axis means the state is on that axis’s equator.',
        learn: 'One axis is not enough: |+⟩ and |+i⟩ both give 50/50 along z. Tomography needs all three.',
        enter: () => {
          const n = NAMED[Math.floor(rnd() * NAMED.length)];
          this.meas.seen = { x: 0, y: 0, z: 0 };
          st.ui((s) => { s.hidden = n.r; s.segs = []; }, true);
        },
        leave: () => { st.ui((s) => { s.hidden = null; }, true); },
        ask: 'state',
        answer: (v) => { const h = st.s.hidden; return !!h && nameOf(h) === v; },
      },
    ];
    this.render();
    document.getElementById('btn-tasks')!.addEventListener('click', () => this.toggle());
    document.getElementById('tasks-close')!.addEventListener('click', () => this.toggle(false));
    st.on(() => this.check());
  }

  toggle(open = !this.panel.classList.contains('open')) {
    this.panel.classList.toggle('open', open);
    document.getElementById('btn-tasks')!.classList.toggle('on', open);
    if (!open) this.activate(null);
  }

  activate(id: string | null) {
    const prev = this.tasks.find((t) => t.id === this.active);
    if (prev && prev.id !== id) prev.leave?.();
    this.active = this.active === id ? null : id;
    const t = this.tasks.find((x) => x.id === this.active);
    if (t) { this.onMode(t.mode); t.enter?.(); }
    this.render();
  }

  private render() {
    this.list.innerHTML = this.tasks.map((t, i) => `
      <li class="task ${this.done.has(t.id) ? 'done' : ''} ${this.active === t.id ? 'active' : ''}" data-id="${t.id}">
        <button class="task-h"><span class="tk-mode">${i + 1} · ${t.mode}</span><span class="tk-title">${kets(t.title)}</span><span class="tk-check"></span></button>
        <div class="task-b"><p>${kets(t.body)}</p>
          ${t.ask === 'number' ? '<div class="ask"><label>δ/2π =</label><input inputmode="decimal" placeholder="MHz"><button class="btn teal">Check</button></div>' : ''}
          ${t.ask === 'state' ? `<div class="ask chips">${NAMED.map((n) => `<button class="chip" data-v="${n.label}">${kets(`|${n.label}⟩`)}</button>`).join('')}</div>` : ''}
          <p class="tip">${kets(t.tip)}</p><p class="learn">${kets(t.learn)}</p></div>
      </li>`).join('');
    this.list.querySelectorAll<HTMLElement>('.task').forEach((li) => {
      const id = li.dataset.id!, t = this.tasks.find((x) => x.id === id)!;
      li.querySelector('.task-h')!.addEventListener('click', () => this.activate(id));
      const inp = li.querySelector('input');
      li.querySelector('.ask .btn')?.addEventListener('click', () => {
        if (t.answer!(inp!.value)) this.complete(t); else { inp!.classList.add('bad'); setTimeout(() => inp!.classList.remove('bad'), 900); }
      });
      li.querySelectorAll<HTMLElement>('.ask.chips .chip').forEach((b) => b.addEventListener('click', () => {
        const seen = this.meas.seen;
        if (t.answer!(b.dataset.v!)) {
          if (seen.x + seen.y + seen.z === 0) { toast('Lucky guess', 'Right, but measure first: try again with counts.'); return; }
          this.complete(t);
        } else { b.style.borderColor = 'var(--coral)'; setTimeout(() => { b.style.borderColor = ''; }, 900); }
      }));
    });
    document.getElementById('task-count')!.textContent = `${this.done.size}/${this.tasks.length}`;
  }

  private complete(t: Task) {
    if (this.done.has(t.id)) return;
    this.done.add(t.id);
    toast(t.title, t.learn);
    if (t.leave && t.ask) { t.leave(); }
    this.render();
  }

  check() {
    const t = this.tasks.find((x) => x.id === this.active);
    if (t?.check && !this.done.has(t.id) && t.check()) this.complete(t);
  }
}

export function toast(title: string, body: string) {
  const el = document.getElementById('toast')!;
  el.innerHTML = `<b>${kets(title)}</b><span>${kets(body)}</span>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
