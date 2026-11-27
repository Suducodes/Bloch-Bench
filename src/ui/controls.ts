// Left panel: one set of controls per mode. Each control edits the store; nothing here draws.
import { type Store, type Mode, TWO_PI } from '../engine/store';
import { NAMED, GATES, type Vec3 } from '../physics/qubit';
import type { Segment } from '../physics/program';
import { GAUSS_AREA } from '../physics/bloch';
import { ketHTML } from './ket';
import { fmtTime } from './format';

interface SliderSpec { id: string; label: string; sub?: string; lo: number; hi: number; log?: boolean; cls?: string; get: () => number; set: (v: number) => void; fmt: (v: number) => string; snap?: (v: number) => number; }

export class Controls {
  private sliders: { spec: SliderSpec; el: HTMLInputElement; out: HTMLElement }[] = [];
  private derived?: HTMLElement;
  private pinNote?: HTMLElement;
  pinned: { segs: Segment[]; start: Vec3; end: Vec3; psi: unknown } | null = null;
  onPin: (p: Controls['pinned']) => void = () => {};

  constructor(private root: HTMLElement, private st: Store) {
    st.on((why) => { if (why !== 'time') this.refresh(); });
  }

  build(mode: Mode) {
    this.sliders = [];
    this.root.innerHTML = '';
    if (mode === 'gates') this.buildGates();
    if (mode === 'pulses') this.buildPulses();
    if (mode === 'noise') this.buildNoise();
    this.refresh();
  }

  private grp(title: string, extra = ''): HTMLElement {
    const g = document.createElement('section');
    g.className = 'grp';
    g.innerHTML = `<h4><span>${title}</span>${extra}</h4>`;
    this.root.appendChild(g);
    return g;
  }

  private slider(parent: HTMLElement, spec: SliderSpec) {
    const row = document.createElement('div');
    row.className = `ctl ${spec.cls ?? ''}`;
    row.innerHTML = `<label for="${spec.id}"><span>${spec.label}${spec.sub ? `<small>${spec.sub}</small>` : ''}</span><output></output></label><input id="${spec.id}" type="range" min="0" max="1000" step="1">`;
    parent.appendChild(row);
    const el = row.querySelector('input')!, out = row.querySelector('output')!;
    el.addEventListener('input', () => {
      const u = +el.value / 1000;
      let v = spec.log ? Math.exp(Math.log(spec.lo) + u * (Math.log(spec.hi) - Math.log(spec.lo))) : spec.lo + u * (spec.hi - spec.lo);
      if (spec.snap) v = spec.snap(v);
      spec.set(v);
      out.textContent = spec.fmt(spec.get());
    });
    this.sliders.push({ spec, el, out });
  }

  private startStates(parent: HTMLElement) {
    const c = document.createElement('div'); c.className = 'chips';
    c.innerHTML = NAMED.map((n) => `<button class="chip" data-s="${n.id}">${ketHTML(n.label)}</button>`).join('');
    c.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest('button')?.dataset.s;
      const n = NAMED.find((x) => x.id === id);
      if (n) this.st.setStart(n.r);
    });
    parent.appendChild(c);
  }

  // ------------------------------------------------------------------ gates
  private buildGates() {
    const s = this.st;
    this.startStates(this.grp('Start state', '<small>resets the program</small>'));
    const g = this.grp('Gates', '<small>each one is a rotation</small>');
    const keys = document.createElement('div'); keys.className = 'keys'; keys.style.gridTemplateColumns = 'repeat(4, 1fr)';
    const list: [string, string][] = [['X', '180° x'], ['Y', '180° y'], ['Z', '180° z'], ['H', '180° x+z'], ['S', '90° z'], ['Sdg', '−90° z'], ['T', '45° z'], ['Tdg', '−45° z']];
    keys.innerHTML = list.map(([id, sub]) => `<button class="key" data-g="${id}" title="${GATES[id].note}">${GATES[id].label}<small>${sub}</small></button>`).join('');
    keys.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) { s.gate(b.dataset.g!); flash(b); } });
    g.appendChild(keys);

    const rg = this.grp('Any rotation', '<small>R<sub>n</sub>(α)</small>');
    this.slider(rg, { id: 's-alpha', label: 'Angle α', cls: 'coral', lo: -180, hi: 180, get: () => s.s.alphaDeg, set: (v) => { s.s.alphaDeg = v; }, fmt: (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)}°`, snap: (v) => Math.round(v / 5) * 5 });
    const rk = document.createElement('div'); rk.className = 'keys r3';
    rk.innerHTML = ['x', 'y', 'z'].map((a) => `<button class="key wide" data-a="${a}">R<sub style="font-size:.7em">${a}</sub>(α)</button>`).join('');
    rk.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      const a = b.dataset.a as 'x' | 'y' | 'z';
      const axis: Vec3 = a === 'x' ? [1, 0, 0] : a === 'y' ? [0, 1, 0] : [0, 0, 1];
      s.gate(`R${a}`, s.s.alphaDeg, axis); flash(b);
    });
    rg.appendChild(rk);

    const cg = this.grp('Compare');
    const row = document.createElement('div'); row.className = 'row2';
    row.innerHTML = `<button class="btn" id="pin">Pin result</button><button class="btn" id="unpin">Unpin</button>`;
    cg.appendChild(row);
    this.pinNote = document.createElement('p'); this.pinNote.className = 'note'; cg.appendChild(this.pinNote);
    row.querySelector('#pin')!.addEventListener('click', () => {
      const T = s.traj, end = T.at(T.duration);
      this.pinned = { segs: s.s.segs.slice(), start: s.s.start, end: end.r, psi: end.psi };
      this.onPin(this.pinned); this.refresh();
    });
    row.querySelector('#unpin')!.addEventListener('click', () => { this.pinned = null; this.onPin(null); this.refresh(); });
  }

  // ------------------------------------------------------------------ pulses
  private buildPulses() {
    const s = this.st;
    const dg = this.grp('Drive', '<small>one microwave pulse</small>');
    this.slider(dg, { id: 's-om', label: 'Rabi rate Ω/2π', sub: 'drive amplitude', cls: 'coral', lo: 0, hi: 50, get: () => s.s.omegaMHz, set: (v) => s.ui((x) => { x.omegaMHz = v; }), fmt: (v) => `${v.toFixed(1)} MHz`, snap: (v) => Math.round(v * 2) / 2 });
    this.slider(dg, { id: 's-chi', label: 'Drive phase χ', sub: 'sets the axis in the equator', cls: 'coral', lo: 0, hi: 360, get: () => s.s.chiDeg, set: (v) => s.ui((x) => { x.chiDeg = v; }), fmt: (v) => `${v.toFixed(0)}°`, snap: (v) => Math.round(v / 5) * 5 });
    this.slider(dg, { id: 's-dur', label: 'Pulse length', cls: 'coral', lo: 1, hi: 200, get: () => s.s.durNs, set: (v) => s.ui((x) => { x.durNs = v; }), fmt: (v) => `${v.toFixed(0)} ns`, snap: (v) => Math.round(v) });
    const shape = document.createElement('div'); shape.className = 'ctl';
    shape.innerHTML = `<label><span>Envelope</span><span class="seg" id="shape"><button data-v="square">Square</button><button data-v="gauss">Gaussian</button></span></label>`;
    shape.addEventListener('click', (e) => { const v = (e.target as HTMLElement).dataset.v as 'square' | 'gauss'; if (v) s.ui((x) => { x.shape = v; }); });
    dg.appendChild(shape);
    const add = document.createElement('div'); add.className = 'row2';
    add.innerHTML = `<button class="btn coral" id="add-pulse">Add pulse</button><button class="btn" id="add-wait">Add wait</button>`;
    dg.appendChild(add);
    add.querySelector('#add-pulse')!.addEventListener('click', () => s.append(this.pulseSeg()));
    add.querySelector('#add-wait')!.addEventListener('click', () => s.append({ kind: 'idle', label: `wait ${s.s.waitNs} ns`, dur: s.s.waitNs * 1e-9 }));

    const fg = this.grp('Qubit and frame');
    this.slider(fg, { id: 's-del', label: 'Detuning δ/2π', sub: 'ω_drive − ω_qubit', lo: -10, hi: 10, get: () => s.s.deltaMHz, set: (v) => s.ui((x) => { x.deltaMHz = v; }, true), fmt: (v) => (s.s.mystery !== null ? 'hidden' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} MHz`), snap: (v) => Math.round(v * 10) / 10 });
    this.slider(fg, { id: 's-wait', label: 'Wait', lo: 0, hi: 1000, get: () => s.s.waitNs, set: (v) => s.ui((x) => { x.waitNs = v; }), fmt: (v) => `${v.toFixed(0)} ns`, snap: (v) => Math.round(v / 5) * 5 });
    const fr = document.createElement('div'); fr.className = 'ctl';
    fr.innerHTML = `<label><span>View from<small>lab spins at ω_q</small></span><span class="seg" id="frame"><button data-v="rot">Rotating</button><button data-v="lab">Lab</button></span></label>`;
    fr.addEventListener('click', (e) => { const v = (e.target as HTMLElement).dataset.v as 'rot' | 'lab'; if (v) s.ui((x) => { x.frame = v; }); });
    fg.appendChild(fr);

    const pg = this.grp('Presets');
    const pc = document.createElement('div'); pc.className = 'chips';
    pc.innerHTML = [['pi', 'π pulse'], ['half', 'π/2 pulse'], ['rabi', 'Rabi 200 ns'], ['ramsey', 'Ramsey'], ['detuned', 'Detuned π']].map(([k, t]) => `<button class="chip" data-p="${k}">${t}</button>`).join('');
    pc.addEventListener('click', (e) => { const k = (e.target as HTMLElement).dataset.p; if (k) this.pulsePreset(k); });
    pg.appendChild(pc);
    const der = this.grp('Derived'); der.classList.add('derived');
    this.derived = document.createElement('dl'); der.appendChild(this.derived);
  }

  pulseSeg(): Segment {
    const s = this.st.s;
    const lab = s.shape === 'gauss' ? 'G' : '';
    return { kind: 'drive', label: `${lab}${s.durNs}ns${s.chiDeg ? ` ${s.chiDeg}°` : ''}`, omega: TWO_PI * 1e6 * s.omegaMHz, chi: (s.chiDeg * Math.PI) / 180, dur: s.durNs * 1e-9, shape: s.shape };
  }

  pulsePreset(k: string) {
    const s = this.st;
    const W = TWO_PI * 25e6;
    const half = (chi = 0): Segment => ({ kind: 'drive', label: 'π/2', omega: W, chi, dur: 10e-9, shape: 'square' });
    s.ui((x) => { x.omegaMHz = 25; x.shape = 'square'; x.chiDeg = 0; });
    if (k === 'pi') { s.ui((x) => { x.durNs = 20; x.deltaMHz = 0; }, true); s.replace([{ kind: 'drive', label: 'π 20ns', omega: W, chi: 0, dur: 20e-9, shape: 'square' }], [0, 0, 1]); }
    if (k === 'half') { s.ui((x) => { x.durNs = 10; x.deltaMHz = 0; }, true); s.replace([half()], [0, 0, 1]); }
    if (k === 'rabi') { s.ui((x) => { x.durNs = 200; x.deltaMHz = 0; s.s.omegaMHz = 10; }, true); s.replace([{ kind: 'drive', label: '200 ns', omega: TWO_PI * 10e6, chi: 0, dur: 200e-9, shape: 'square' }], [0, 0, 1]); }
    if (k === 'ramsey') { s.ui((x) => { x.waitNs = 300; if (!x.deltaMHz) x.deltaMHz = 2; }, true); s.replace([half(), { kind: 'idle', label: 'wait 300 ns', dur: 300e-9 }, half()], [0, 0, 1]); }
    if (k === 'detuned') { s.ui((x) => { x.durNs = 20; x.deltaMHz = 15; }, true); s.replace([{ kind: 'drive', label: 'π 20ns', omega: W, chi: 0, dur: 20e-9, shape: 'square' }], [0, 0, 1]); }
    this.refresh();
  }

  // ------------------------------------------------------------------ noise
  private buildNoise() {
    const s = this.st;
    const rg = this.grp('Relaxation');
    const tog = (parent: HTMLElement, id: string, label: string, get: () => boolean, set: (v: boolean) => void) => {
      const l = document.createElement('label'); l.className = 'toggle';
      l.innerHTML = `<span>${label}</span><input type="checkbox" id="${id}">`;
      const i = l.querySelector('input')!; i.checked = get();
      i.addEventListener('change', () => set(i.checked));
      parent.appendChild(l);
      return i;
    };
    tog(rg, 't-noise', 'T1 and T2 decay', () => s.s.noiseOn, (v) => s.ui((x) => { x.noiseOn = v; }, true));
    this.slider(rg, { id: 's-t1', label: 'T1', sub: 'energy relaxation: z → +1', lo: 1, hi: 200, log: true, get: () => s.s.T1us, set: (v) => s.ui((x) => { x.T1us = v; x.T2us = Math.min(x.T2us, 2 * v); }, true), fmt: (v) => `${v.toPrecision(3)} µs`, snap: (v) => +v.toPrecision(2) });
    this.slider(rg, { id: 's-t2', label: 'T2', sub: 'dephasing · never above 2·T1', lo: 0.5, hi: 400, log: true, get: () => s.s.T2us, set: (v) => s.ui((x) => { x.T2us = Math.min(v, 2 * x.T1us); }, true), fmt: (v) => `${v.toPrecision(3)} µs`, snap: (v) => +v.toPrecision(2) });

    const eg = this.grp('Ensemble', '<small>spread δ</small>');
    tog(eg, 't-ens', `Show ${s.s.ensN} spins`, () => s.s.ensOn, (v) => s.ui((x) => { x.ensOn = v; }, true));
    this.slider(eg, { id: 's-spread', label: 'Spread σ/2π', sub: 'gives T2* = √2/σ', lo: 0.1, hi: 5, log: true, get: () => s.s.spreadMHz, set: (v) => s.ui((x) => { x.spreadMHz = v; }, true), fmt: (v) => `${v.toFixed(2)} MHz`, snap: (v) => +v.toPrecision(2) });
    this.slider(eg, { id: 's-del2', label: 'Detuning δ/2π', lo: -5, hi: 5, get: () => s.s.deltaMHz, set: (v) => s.ui((x) => { x.deltaMHz = v; }, true), fmt: (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)} MHz`, snap: (v) => Math.round(v * 20) / 20 });

    const sg = this.grp('Sequence');
    this.slider(sg, { id: 's-waitu', label: 'Wait', lo: 0.01, hi: 300, log: true, get: () => s.s.waitUs, set: (v) => s.ui((x) => { x.waitUs = v; }), fmt: (v) => fmtTime(v * 1e-6), snap: (v) => +v.toPrecision(2) });
    const k = document.createElement('div'); k.className = 'keys r3';
    k.innerHTML = `<button class="key wide" data-k="half">π/2<small>about x</small></button><button class="key wide" data-k="pi">π<small>about x</small></button><button class="key wide" data-k="wait">Wait<small>τ</small></button>`;
    k.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      flash(b);
      if (b.dataset.k === 'half') s.append({ kind: 'gate', gate: 'SX', label: 'π/2', axis: [1, 0, 0], angle: Math.PI / 2 });
      if (b.dataset.k === 'pi') s.append({ kind: 'gate', gate: 'X', label: 'π', axis: [1, 0, 0], angle: Math.PI });
      if (b.dataset.k === 'wait') s.append({ kind: 'idle', label: `wait ${fmtTime(s.s.waitUs * 1e-6)}`, dur: s.s.waitUs * 1e-6 });
    });
    sg.appendChild(k);
    const pg = this.grp('Presets');
    const pc = document.createElement('div'); pc.className = 'chips';
    pc.innerHTML = [['t1', 'Free decay · T1'], ['t2', 'Dephasing · T2'], ['star', 'Ensemble · T2*'], ['echo', 'Spin echo']].map(([k2, t]) => `<button class="chip" data-p="${k2}">${t}</button>`).join('');
    pc.addEventListener('click', (e) => { const k2 = (e.target as HTMLElement).dataset.p; if (k2) this.noisePreset(k2); });
    pg.appendChild(pc);
    const der = this.grp('Derived'); der.classList.add('derived');
    this.derived = document.createElement('dl'); der.appendChild(this.derived);
  }

  noisePreset(k: string) {
    const s = this.st;
    const half: Segment = { kind: 'gate', gate: 'SX', label: 'π/2', axis: [1, 0, 0], angle: Math.PI / 2 };
    const pi: Segment = { kind: 'gate', gate: 'X', label: 'π', axis: [1, 0, 0], angle: Math.PI };
    const wait = (us: number): Segment => ({ kind: 'idle', label: `wait ${fmtTime(us * 1e-6)}`, dur: us * 1e-6 });
    if (k === 't1') { s.ui((x) => { x.noiseOn = true; x.ensOn = false; x.deltaMHz = 0; }, true); s.replace([wait(s.s.T1us * 3)], [0, 0, -1]); }
    if (k === 't2') { s.ui((x) => { x.noiseOn = true; x.ensOn = false; x.deltaMHz = 0.05; }, true); s.replace([half, wait(Math.min(s.s.T2us, 2 * s.s.T1us) * 2.5)], [0, 0, 1]); }
    if (k === 'star') { s.ui((x) => { x.noiseOn = true; x.ensOn = true; x.deltaMHz = 0; x.spreadMHz = 1.5; }, true); s.replace([half, wait(0.6)], [0, 0, 1]); }
    if (k === 'echo') { s.ui((x) => { x.noiseOn = true; x.ensOn = true; x.deltaMHz = 0; x.spreadMHz = 1.5; x.waitUs = 0.6; }, true); s.replace([half, wait(0.6), pi, wait(0.6)], [0, 0, 1]); }
    this.refresh();
  }

  // ------------------------------------------------------------------ refresh
  refresh() {
    const s = this.st.s;
    for (const { spec, el, out } of this.sliders) {
      const v = spec.get();
      const u = spec.log ? (Math.log(v) - Math.log(spec.lo)) / (Math.log(spec.hi) - Math.log(spec.lo)) : (v - spec.lo) / (spec.hi - spec.lo);
      if (document.activeElement !== el) el.value = String(Math.round(Math.max(0, Math.min(1, u)) * 1000));
      out.textContent = spec.fmt(v);
    }
    this.root.querySelectorAll<HTMLElement>('#shape button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.shape));
    this.root.querySelectorAll<HTMLElement>('#frame button').forEach((b) => b.classList.toggle('on', b.dataset.v === s.frame));
    const tn = this.root.querySelector('#t-noise') as HTMLInputElement | null; if (tn) tn.checked = s.noiseOn;
    const te = this.root.querySelector('#t-ens') as HTMLInputElement | null; if (te) te.checked = s.ensOn;
    const sl2 = this.root.querySelector('#s-t2') as HTMLInputElement | null;
    if (sl2) sl2.disabled = !s.noiseOn;
    if (this.derived && s.mode === 'pulses') {
      const W = s.omegaMHz, d = s.mystery ?? s.deltaMHz;
      const gen = Math.hypot(W, d);
      const area = s.shape === 'gauss' ? GAUSS_AREA : 1;
      const angle = 360 * W * 1e6 * s.durNs * 1e-9 * area;
      const tilt = gen > 0 ? (Math.atan2(d, W) * 180) / Math.PI : 0;
      const ts = this.st.traj.timeScale;
      this.derived.innerHTML = `
        <dt>π pulse (square)</dt><dd>${W > 0 ? (1e3 / (2 * W)).toFixed(1) + ' ns' : '—'}</dd>
        <dt>Rotation per pulse</dt><dd>${angle.toFixed(0)}°</dd>
        <dt>Generalised Rabi</dt><dd>${s.mystery !== null ? 'hidden' : gen.toFixed(2) + ' MHz'}</dd>
        <dt>Axis above equator</dt><dd>${s.mystery !== null ? 'hidden' : tilt.toFixed(1) + '°'}</dd>
        <dt>1 s on screen</dt><dd>${fmtTime(1 / ts)}</dd>`;
    }
    if (this.derived && s.mode === 'noise') {
      const st = this.st.setup();
      const T2 = st.noise.T2, sig = s.ensOn ? st.spread : 0;
      const t2s = sig ? 1 / (1 / T2 + sig / Math.SQRT2) : T2;
      const tphi = Number.isFinite(T2) ? 1 / (1 / T2 - 1 / (2 * st.noise.T1)) : Infinity;
      const ts = this.st.traj.timeScale;
      this.derived.innerHTML = `
        <dt>Pure dephasing Tφ</dt><dd>${s.noiseOn ? fmtTime(tphi) : '∞'}</dd>
        <dt>Spread alone · √2/σ</dt><dd>${sig ? fmtTime(Math.SQRT2 / sig) : '—'}</dd>
        <dt>T2* (rough)</dt><dd>${s.noiseOn || sig ? fmtTime(t2s) : '∞'}</dd>
        <dt>1 s on screen</dt><dd>${fmtTime(1 / ts)}</dd>`;
    }
    if (this.pinNote) {
      if (!this.pinned) this.pinNote.innerHTML = 'Pin the end of one sequence, then build another from the same start. The pinned result stays as an ivory ghost.';
      else {
        const T = this.st.traj, end = T.at(T.duration).r, p = this.pinned.end;
        const dd = Math.hypot(end[0] - p[0], end[1] - p[1], end[2] - p[2]);
        const label = this.pinned.segs.map((x) => x.label).join(' ') || 'nothing';
        this.pinNote.innerHTML = `Pinned: <b>${label}</b>. ${dd < 0.02 ? '<b style="color:var(--teal)">Now at the same point.</b>' : `Now ${((2 * Math.asin(Math.min(1, dd / 2)) * 180) / Math.PI).toFixed(0)}° apart on the sphere.`}`;
      }
    }
  }
}

function flash(b: HTMLElement) { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 160); }
