import * as THREE from 'three';
import { Stage, hero, FIGURE } from './scene/stage';
import { Instrument, type InstrumentView } from './scene/instrument';
import { Figure } from './scene/figure';
import { CENTER, toPhys } from './scene/frame';
import { Store, type Mode, AXES } from './engine/store';
import { Controls } from './ui/controls';
import { Readout } from './ui/readout';
import { TimePlot, RabiPlot, RamseyPlot } from './ui/plots';
import { Measure } from './ui/measure';
import { Sequence } from './ui/sequence';
import { Experiments } from './ui/experiments';
import { buildModel } from './ui/model';
import { kets } from './ui/ket';
import { type Vec3, rotateVec, unit } from './physics/qubit';
import { isCoherent } from './physics/bloch';

/** lab view: the carrier is slowed to this many turns per second of screen time */
const LAB_TURNS = 2.5;
const MODE_NAME: Record<Mode, string> = { gates: 'Gates', pulses: 'Pulses', noise: 'Noise' };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export class App {
  stage = new Stage(document.getElementById('stage')!);
  inst = new Instrument();
  figure = new Figure(document.body);
  st = new Store();
  ctl = new Controls(document.getElementById('controls')!, this.st);
  readout = new Readout(this.st);
  meas = new Measure(this.st);
  seq = new Sequence(this.st);
  exps = new Experiments(this.st, this.ctl, this.meas);
  plots: { time: TimePlot; rabi: RabiPlot; ramsey: RamseyPlot };
  private flashAxisUntil = 0;
  private clock = 0;
  private dirty = { time: true, ui: true };
  private intro: { t: number; done: boolean } | null = null;
  private figAnim: { t: number; dir: 1 | -1 } | null = null;
  private dragging = false;
  private ray = new THREE.Raycaster();
  /** demos: stop all clocks but keep rendering */
  frozen = false;

  constructor() {
    this.stage.scene.add(this.inst.root);
    this.plots = {
      time: new TimePlot(document.getElementById('p-time')!, this.st),
      rabi: new RabiPlot(document.getElementById('p-rabi')!, this.st),
      ramsey: new RamseyPlot(document.getElementById('p-ramsey')!, this.st),
    };
    this.ctl.onPin = (p) => this.inst.setGhost('pin', p ? p.end : null);
    this.meas.onTomo = (r) => this.inst.setGhost('tomo', r);
    this.meas.onFlash = () => { this.flashAxisUntil = this.clock + 2.4; this.stage.wake(2.6); };
    this.exps.onMode = (m) => this.setMode(m);
    this.st.on((why) => {
      if (why === 'prog') { this.rebuildTrace(); this.dirty.ui = true; }
      if (why === 'ui') this.dirty.ui = true;
      this.dirty.time = true;
      this.stage.wake();
    });
    document.querySelector('.hint')!.innerHTML = kets(document.querySelector('.hint')!.innerHTML);

    // mode switch
    document.querySelectorAll<HTMLElement>('.tabs button').forEach((b) => b.addEventListener('click', () => this.setMode(b.dataset.mode as Mode)));
    // toolbar
    const tgl = (id: string, key: 'labels' | 'angles' | 'trace') => {
      const b = document.getElementById(id)!;
      b.addEventListener('click', () => { this.st.ui((s) => { s.view[key] = !s.view[key]; }); b.classList.toggle('on', this.st.s.view[key]); });
    };
    tgl('btn-labels', 'labels'); tgl('btn-angles', 'angles'); tgl('btn-trace', 'trace');
    document.getElementById('btn-reset')!.addEventListener('click', () => this.stage.fly(hero(), 1.1));
    document.getElementById('btn-figure')!.addEventListener('click', () => this.toggleFigure());
    const model = document.getElementById('model')!;
    const closeModel = () => { model.classList.remove('open'); document.getElementById('btn-model')!.classList.remove('on'); };
    buildModel(document.getElementById('model-in')!, closeModel);
    document.getElementById('btn-model')!.addEventListener('click', () => { model.classList.add('open'); document.getElementById('btn-model')!.classList.add('on'); });
    model.addEventListener('click', (e) => { if (e.target === model) closeModel(); });
    document.getElementById('skip')!.addEventListener('click', () => this.skip());

    this.bindDrag();
    this.bindKeys();
    this.setMode('gates', false);
    this.rebuildTrace();
    this.stage.onTick((dt) => this.tick(dt));

    // open straight on the instrument; the textbook figure stays one click away (Figure, F)
    this.figure.paper = 0; this.figure.ink = 0;
    this.stage.jump(hero());
    const deep = location.hash.slice(1);
    if (['gates', 'pulses', 'noise'].includes(deep)) this.setMode(deep as Mode);
  }

  // ------------------------------------------------------------------ modes
  setMode(m: Mode, recompile = true) {
    if (this.st.s.mode === m && recompile) return;
    this.st.s.mode = m;
    document.body.dataset.mode = m;
    document.querySelectorAll<HTMLElement>('.tabs button').forEach((b) => { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    document.getElementById('mode-name')!.textContent = MODE_NAME[m];
    if (m !== 'pulses') this.st.s.frame = 'rot';
    this.ctl.build(m);
    document.getElementById('ctl-tag')!.textContent = m === 'gates' ? 'drag the needle' : m === 'pulses' ? 'rotating frame' : 'open system';
    if (recompile) this.st.recompile('keep');
    this.updateBrand();
    requestAnimationFrame(() => { this.plots.rabi.resize(); this.plots.ramsey.resize(); this.plots.time.resize(); });
  }

  private updateBrand() {
    const s = this.st.s, el = document.getElementById('brand-tag')!;
    el.textContent = s.mode === 'gates' ? 'ideal gates' : s.mode === 'pulses' ? `qubit 5.000 GHz · ${s.frame === 'lab' ? 'lab frame' : 'rotating frame'}` : s.noiseOn ? `T1 ${s.T1us.toPrecision(3)} µs · T2 ${Math.min(s.T2us, 2 * s.T1us).toPrecision(3)} µs` : 'no decay';
  }

  // ------------------------------------------------------------------ opening and figure view
  skip() {
    if (this.intro && !this.intro.done) {
      this.intro.done = true;
      this.figure.paper = 0; this.figure.ink = 0;
      this.stage.jump(hero());
    }
    if (document.body.classList.contains('figure') && !this.intro) this.toggleFigure();
    this.intro = null;
    document.body.classList.remove('intro');
    this.stage.wake(1);
  }

  private runIntro(dt: number) {
    const I = this.intro!;
    I.t += dt;
    const t = I.t, HOLD = 1.7, FLY = 2.9;
    const sm = (a: number, b: number) => { const x = Math.max(0, Math.min(1, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
    if (t >= HOLD && !this.stage.flying && t < HOLD + 0.1) this.stage.fly(hero(), FLY);
    this.figure.gold = sm(HOLD, HOLD + 1.0);
    this.figure.paper = 1 - sm(HOLD + 0.1, HOLD + 1.9);
    this.figure.ink = 1 - sm(HOLD + 1.7, HOLD + FLY + 0.4);
    if (t > HOLD + FLY * 0.72) document.body.classList.remove('intro');
    if (t > HOLD + FLY + 0.5) { this.intro = null; this.figure.paper = this.figure.ink = 0; }
  }

  toggleFigure() {
    const on = !document.body.classList.contains('figure');
    document.body.classList.toggle('figure', on);
    document.getElementById('skip')!.innerHTML = on ? 'Back to the instrument <kbd>F</kbd>' : 'Skip <kbd>Esc</kbd>';
    this.figAnim = { t: 0, dir: on ? 1 : -1 };
    this.stage.fly(on ? FIGURE : hero(), reduce ? 0 : 1.6);
  }

  private runFigure(dt: number) {
    const A = this.figAnim!;
    A.t = Math.min(1, A.t + dt / 1.6);
    const sm = (a: number, b: number) => { const x = Math.max(0, Math.min(1, (A.t - a) / (b - a))); return x * x * (3 - 2 * x); };
    if (A.dir === 1) { this.figure.ink = sm(0, 0.5); this.figure.gold = 1 - sm(0.45, 0.95); this.figure.paper = sm(0.35, 0.95); }
    else { this.figure.gold = sm(0, 0.35); this.figure.paper = 1 - sm(0.05, 0.6); this.figure.ink = 1 - sm(0.55, 1); }
    if (A.t >= 1) this.figAnim = null;
  }

  // ------------------------------------------------------------------ dragging the needle
  private tipScreen(): THREE.Vector2 {
    const s = this.st.state, r = this.viewR(s.r, s.phys);
    const w = new THREE.Vector3(r[1], r[2], r[0]).multiplyScalar(0.985).add(CENTER).project(this.stage.camera);
    const rect = this.stage.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2((w.x + 1) / 2 * rect.width + rect.left, (1 - w.y) / 2 * rect.height + rect.top);
  }
  private bindDrag() {
    const host = this.stage.host, canvas = this.stage.renderer.domElement;
    const near = (e: PointerEvent) => !this.st.s.hidden && this.tipScreen().distanceTo(new THREE.Vector2(e.clientX, e.clientY)) < 22;
    const dirFrom = (e: PointerEvent): Vec3 | null => {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      this.ray.setFromCamera(ndc, this.stage.camera);
      const hit = this.ray.intersectObject(this.inst.pick, false)[0];
      let p: THREE.Vector3;
      if (hit) p = hit.point.clone().sub(CENTER);
      else {
        // off the globe: use the closest point on the ray, pushed out to the sphere
        const o = this.ray.ray.origin.clone().sub(CENTER), d = this.ray.ray.direction;
        p = o.clone().addScaledVector(d, -o.dot(d));
      }
      return unit(toPhys(p));
    };
    host.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !near(e) || document.body.classList.contains('figure')) return;
      e.stopPropagation(); e.preventDefault();
      this.dragging = true; this.stage.controls.enabled = false;
      host.classList.add('dragging');
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      this.st.pause();
    }, { capture: true });
    canvas.addEventListener('pointermove', (e) => {
      if (this.dragging) {
        const d = dirFrom(e);
        if (d) { this.st.s.segs = []; this.st.setStart(d, true); }
        return;
      }
      const on = near(e);
      host.classList.toggle('hover-tip', on); this.inst.setHover(on); this.stage.wake(0.2);
    });
    const end = () => {
      if (!this.dragging) return;
      this.dragging = false; this.stage.controls.enabled = true; host.classList.remove('dragging');
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  private bindKeys() {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return;
      if (e.key === 'Escape') {
        if (this.intro || document.body.classList.contains('figure')) this.skip();
        document.getElementById('model')!.classList.remove('open');
        return;
      }
      if (this.intro) { if (e.key === ' ' || e.key === 'Enter') this.skip(); return; }
      if (e.key === ' ') { e.preventDefault(); this.st.playing ? this.st.pause() : this.st.play(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const T = this.st.traj, t = this.st.t;
        const b = [0, ...T.pieces.map((p) => p.t1)];
        const next = e.key === 'ArrowRight' ? b.find((x) => x > t + 1e-6) ?? T.duration : [...b].reverse().find((x) => x < t - 1e-6) ?? 0;
        this.st.seek(next); e.preventDefault();
      }
      else if (e.key === 'f' || e.key === 'F') this.toggleFigure();
      else if (e.key === '1') this.setMode('gates');
      else if (e.key === '2') this.setMode('pulses');
      else if (e.key === '3') this.setMode('noise');
    });
  }

  // ------------------------------------------------------------------ per frame
  private labAngle(phys: number): number {
    const s = this.st.s;
    if (s.mode !== 'pulses' || s.frame !== 'lab') return 0;
    return -LAB_TURNS * 2 * Math.PI * phys * this.st.traj.timeScale;
  }
  private viewR(r: Vec3, phys: number): Vec3 { const a = this.labAngle(phys); return a ? rotateVec(r, [0, 0, 1], a) : r; }

  rebuildTrace() {
    const T = this.st.traj;
    const pts = T.trace.map((x) => this.viewR(x.r, x.p));
    const mean = T.trace[0]?.m ? T.trace.map((x) => (x.m ? this.viewR(x.m, x.p) : undefined)) : null;
    this.inst.setTrace(pts, mean);
  }

  private lastFrame = '';
  tick(dt: number): boolean {
    if (this.frozen) dt = 0;
    this.clock += dt;
    let busy = false;
    if (this.intro) { this.runIntro(dt); busy = true; }
    if (this.figAnim) { this.runFigure(dt); busy = true; }
    if (this.st.tick(dt)) busy = true;

    const st = this.st, s = st.state, T = st.traj;
    // frame changes rebuild the trace
    const fk = `${st.s.mode}${st.s.frame}`;
    if (fk !== this.lastFrame) { this.lastFrame = fk; this.rebuildTrace(); this.updateBrand(); }

    const pc = s.piece;
    let axis: Vec3 | null = null, sweep: InstrumentView['sweep'] = null;
    if (pc && T.pieces.length) {
      const w = T.omegaAt(pc, s.u);
      axis = w && Math.hypot(...w) > 0 ? unit(w) : null;
      const coherent = isCoherent(st.setup().noise);
      if (pc.seg.kind === 'gate') sweep = { from: pc.start.r, angle: Math.abs(pc.seg.angle) * s.u };
      else if (pc.axis && coherent) sweep = { from: pc.start.r, angle: pc.angle * s.u };
      else if (pc.seg.kind === 'idle' && coherent && axis) sweep = { from: pc.start.r, angle: Math.abs(st.setup().delta) * (pc.p1 - pc.p0) * s.u };
    }
    let mAxis: Vec3 | null = null, mOut: 1 | -1 | null = null;
    if (pc?.seg.kind === 'measure') { mAxis = pc.seg.axis; if (s.u >= 0.62) mOut = pc.outcome!; axis = null; }
    else if (this.clock < this.flashAxisUntil) mAxis = AXES[st.s.measureAxis];

    let traceCount = 0;
    if (T.trace.length) { const f = T.duration > 0 ? st.t / T.duration : 1; traceCount = Math.min(T.trace.length, Math.round(f * (T.trace.length - 1)) + 1); }
    if (!T.pieces.length) traceCount = 0;

    const a = this.labAngle(s.phys);
    const r = this.stage.renderer.domElement;
    this.inst.setResolution(r.clientWidth, r.clientHeight);
    if (this.inst.update({
      r: s.r, labAngle: a, axis, sweep, ens: s.ens, mean: s.mean, traceCount, measureAxis: mAxis, measureOutcome: mOut,
    }, { ...st.s.view, ensemble: st.s.mode === 'noise' && st.s.ensOn, hidden: !!st.s.hidden }, dt)) busy = true;

    if (this.figure.visible || this.intro || this.figAnim) this.figure.update(this.stage.camera, s.r, window.innerWidth, window.innerHeight);
    else this.figure.el.style.display = 'none';

    if (this.dirty.time) {
      this.readout.update(); this.seq.update(); this.meas.update(); this.plots.time.draw();
      this.dirty.time = false;
    }
    if (this.dirty.ui) {
      this.plots.rabi.draw(); this.plots.ramsey.draw(); this.updateBrand();
      this.dirty.ui = false;
    }
    return busy || st.playing || this.stage.flying;
  }
}
