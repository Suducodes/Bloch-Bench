// Instrument-style canvas plots. Each reads the store; dragging on a plot moves the time or a setting.
import type { Store } from '../engine/store';
import { TWO_PI } from '../engine/store';
import { rabiP1, gaussEnvelope, evolve, driveVector, NO_NOISE, type Noise } from '../physics/bloch';
import type { Vec3 } from '../physics/qubit';
import { ticks, fmtTime } from './format';

export const PAL = {
  grid: 'rgba(233,230,221,0.05)', axis: 'rgba(233,230,221,0.2)', text: '#7d8790',
  ivory: '#e8e2d2', gold: '#e9c47c', teal: '#5fd0c3', coral: '#e0907a', faint: '#4d5761',
};
const MONO = '500 10px "IBM Plex Mono", "IBM Plex Sans", ui-monospace, monospace';

abstract class Plot {
  canvas = document.createElement('canvas');
  ctx = this.canvas.getContext('2d')!;
  w = 0; h = 0; dpr = 1;
  pad = { l: 36, r: 12, t: 12, b: 24 };
  x0 = 0; x1 = 1; y0 = 0; y1 = 1;
  private dragging = false;

  constructor(public host: HTMLElement, public st: Store) {
    host.appendChild(this.canvas);
    new ResizeObserver(() => this.resize()).observe(host);
    this.canvas.addEventListener('pointerdown', (e) => { this.dragging = true; this.canvas.setPointerCapture(e.pointerId); this.pick(e); });
    this.canvas.addEventListener('pointermove', (e) => { if (this.dragging) this.pick(e); });
    const up = () => { if (this.dragging) { this.dragging = false; this.onRelease(); } };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
  }
  resize() {
    const r = this.host.getBoundingClientRect();
    if (r.width < 10) return;
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.canvas.style.width = `${this.w}px`; this.canvas.style.height = `${this.h}px`;
    this.draw();
  }
  get pw() { return this.w - this.pad.l - this.pad.r; }
  get ph() { return this.h - this.pad.t - this.pad.b; }
  X(v: number) { return this.pad.l + ((v - this.x0) / (this.x1 - this.x0)) * this.pw; }
  Y(v: number) { return this.pad.t + (1 - (v - this.y0) / (this.y1 - this.y0)) * this.ph; }
  invX(px: number) { return this.x0 + ((px - this.pad.l) / this.pw) * (this.x1 - this.x0); }
  pick(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.onPick(Math.max(this.x0, Math.min(this.x1, this.invX(e.clientX - r.left))));
  }
  onPick(_x: number) {}
  onRelease() {}
  begin(): boolean {
    if (!this.w || !this.host.offsetParent) return false;
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    c.font = MONO; c.textBaseline = 'middle';
    return true;
  }
  axes(xl: string, fx: (v: number) => string, fy: (v: number) => string, yt: number[], xt?: number[]) {
    const c = this.ctx;
    c.lineWidth = 1; c.strokeStyle = PAL.grid;
    const xs = xt ?? ticks(this.x0, this.x1, Math.max(3, Math.floor(this.pw / 64)));
    c.beginPath();
    for (const v of xs) { const x = Math.round(this.X(v)) + 0.5; c.moveTo(x, this.pad.t); c.lineTo(x, this.pad.t + this.ph); }
    for (const v of yt) { const y = Math.round(this.Y(v)) + 0.5; c.moveTo(this.pad.l, y); c.lineTo(this.pad.l + this.pw, y); }
    c.stroke();
    c.strokeStyle = PAL.axis; c.strokeRect(this.pad.l + 0.5, this.pad.t + 0.5, this.pw - 1, this.ph - 1);
    c.fillStyle = PAL.text; c.textAlign = 'center';
    for (const v of xs) c.fillText(fx(v), this.X(v), this.pad.t + this.ph + 10);
    c.textAlign = 'right';
    for (const v of yt) c.fillText(fy(v), this.pad.l - 5, this.Y(v));
    c.textAlign = 'right'; c.fillText(xl, this.pad.l + this.pw, this.h - 4);
  }
  clip() { const c = this.ctx; c.save(); c.beginPath(); c.rect(this.pad.l, this.pad.t, this.pw, this.ph); c.clip(); }
  path(xs: ArrayLike<number>, ys: ArrayLike<number>, color: string, width = 1.6, dash: number[] = []) {
    const c = this.ctx;
    c.beginPath();
    for (let i = 0; i < xs.length; i++) { const px = this.X(xs[i]), py = this.Y(ys[i]); if (i) c.lineTo(px, py); else c.moveTo(px, py); }
    c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = width; c.stroke(); c.setLineDash([]);
  }
  cursor(x: number, y?: number, color = PAL.gold) {
    const c = this.ctx;
    c.save();
    c.strokeStyle = 'rgba(226,180,87,0.7)'; c.setLineDash([3, 3]); c.lineWidth = 1;
    c.beginPath(); c.moveTo(this.X(x) + 0.5, this.pad.t); c.lineTo(this.X(x) + 0.5, this.pad.t + this.ph); c.stroke();
    if (y !== undefined) {
      c.setLineDash([]); c.fillStyle = color;
      c.beginPath(); c.arc(this.X(x), this.Y(y), 3.6, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#0d1216'; c.lineWidth = 1.5; c.stroke();
    }
    c.restore();
  }
  tag(text: string, x: number, y: number, color = PAL.text, align: CanvasTextAlign = 'left') {
    const c = this.ctx; c.fillStyle = color; c.textAlign = align; c.fillText(text, x, y);
  }
  abstract draw(): void;
}

// ---------------------------------------------------------------- program timeline: x, y, z and |r|
export class TimePlot extends Plot {
  pad = { l: 30, r: 26, t: 18, b: 20 };
  onPick(x: number) { this.st.seek(x); }
  draw() {
    if (!this.begin()) return;
    const T = this.st.traj, c = this.ctx;
    const D = Math.max(T.duration, 1e-6);
    this.x0 = 0; this.x1 = D; this.y0 = -1.08; this.y1 = 1.08;
    // piece boundaries instead of seconds: display time has no physical meaning for ideal gates
    const c2 = this.ctx;
    this.axes('', () => '', (v) => (v === 0 ? '0' : v > 0 ? '+1' : '−1'), [-1, 0, 1], []);
    c2.strokeStyle = 'rgba(233,230,221,0.07)'; c2.lineWidth = 1;
    c2.textAlign = 'center';
    for (const p of T.pieces) {
      const x = Math.round(this.X(p.t0)) + 0.5;
      c2.beginPath(); c2.moveTo(x, this.pad.t); c2.lineTo(x, this.pad.t + this.ph); c2.stroke();
      const mid = this.X((p.t0 + p.t1) / 2), wpx = this.X(p.t1) - this.X(p.t0);
      if (wpx > 18) {
        const now = this.st.t >= p.t0 && this.st.t <= p.t1;
        c2.fillStyle = p.seg.kind === 'drive' ? PAL.coral : p.seg.kind === 'measure' ? PAL.teal : now ? PAL.gold : PAL.text;
        c2.font = '600 10.5px "Saira Semi Condensed", sans-serif';
        c2.fillText(short(p.seg.label, wpx), mid, this.pad.t - 8);
      }
    }
    c2.font = MONO;
    if (!T.pieces.length) this.tag('add a gate or pulse to see the path', this.pad.l + this.pw / 2, this.pad.t + this.ph / 2 - 26, PAL.faint, 'center');
    const stride = Math.max(1, Math.ceil(T.trace.length / 500));
    const tr = T.trace.filter((_, i) => i % stride === 0 || i === T.trace.length - 1);
    const ts = tr.map((s) => s.t);
    this.clip();
    const comp = (k: 0 | 1 | 2) => tr.map((s) => s.r[k]);
    this.path(ts, comp(0), PAL.ivory, 1.2);
    this.path(ts, comp(1), PAL.ivory, 1.2, [3, 3]);
    this.path(ts, comp(2), PAL.gold, 1.8);
    const len = tr.map((s) => Math.hypot(...s.r));
    if (len.some((l) => l < 0.995)) this.path(ts, len, PAL.text, 1.1, [1, 3]);
    if (tr[0]?.m) this.path(ts, tr.map((s) => Math.hypot(...(s.m as Vec3))), PAL.teal, 1.6);
    c.restore();
    // end labels
    const last = tr[tr.length - 1]?.r ?? [0, 0, 1];
    const ends: [string, number, string][] = [['x', last[0], PAL.ivory], ['y', last[1], PAL.ivory], ['z', last[2], PAL.gold]];
    ends.sort((a, b) => b[1] - a[1]);
    let prev = -Infinity;
    for (const [k, v, col] of ends) { let y = this.Y(v); if (y - prev < 11) y = prev + 11; prev = y; this.tag(k, this.pad.l + this.pw + 6, y, col); }
    const s = this.st.state;
    this.cursor(this.st.t, s.r[2]);
  }
}
function short(s: string, w: number) { return w < 34 && s.length > 3 ? s.slice(0, 2) + '…' : s; }

// ---------------------------------------------------------------- Rabi: P1 vs pulse length
export class RabiPlot extends Plot {
  pad = { l: 34, r: 12, t: 10, b: 24 };
  onPick(x: number) { this.st.ui((s) => { s.durNs = Math.max(1, Math.round(x)); }); }
  draw() {
    if (!this.begin()) return;
    const s = this.st.s;
    const W = TWO_PI * 1e6 * s.omegaMHz, d = TWO_PI * 1e6 * (s.mystery ?? s.deltaMHz);
    const piNs = s.omegaMHz > 0 ? 1e3 / (2 * s.omegaMHz) : 100;
    this.x0 = 0; this.x1 = Math.min(400, Math.max(100, Math.ceil((piNs * 4.2) / 20) * 20));
    this.y0 = 0; this.y1 = 1;
    this.axes('pulse length (ns)', (v) => v.toFixed(0), (v) => v.toFixed(1), [0, 0.5, 1]);
    const N = 220, xs = new Float64Array(N + 1), ys = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const t = (this.x1 * i) / N; xs[i] = t;
      ys[i] = s.shape === 'square' ? rabiP1(W, d, t * 1e-9) : pulseP1(W, d, t * 1e-9, 'gauss', NO_NOISE);
    }
    this.clip();
    this.path(xs, ys, PAL.teal, 1.7);
    // π-pulse guide (square)
    if (s.shape === 'square' && s.omegaMHz > 0 && piNs < this.x1) {
      const c = this.ctx; c.strokeStyle = 'rgba(224,144,122,.45)'; c.setLineDash([2, 3]); c.beginPath();
      c.moveTo(this.X(piNs), this.pad.t); c.lineTo(this.X(piNs), this.pad.t + this.ph); c.stroke(); c.setLineDash([]);
      this.tag('π', this.X(piNs) + 4, this.pad.t + 8, PAL.coral);
    }
    this.ctx.restore();
    const cur = s.shape === 'square' ? rabiP1(W, d, s.durNs * 1e-9) : pulseP1(W, d, s.durNs * 1e-9, 'gauss', NO_NOISE);
    this.cursor(Math.min(s.durNs, this.x1), cur, PAL.teal);
    this.tag(`${s.durNs} ns → P(1) = ${cur.toFixed(3)}`, this.pad.l + 6, this.pad.t + this.ph - 9, PAL.text);
  }
}

/** P1 after one pulse from |0⟩ (sliced exactly for shaped pulses). */
export function pulseP1(W: number, d: number, dur: number, shape: 'square' | 'gauss', noise: Noise): number {
  let r: Vec3 = [0, 0, 1];
  if (shape === 'square') r = evolve(r, driveVector(W, 0, d), noise, dur);
  else { const n = 40; for (let i = 0; i < n; i++) r = evolve(r, driveVector(W * gaussEnvelope((i + 0.5) / n), 0, d), noise, dur / n); }
  return (1 - r[2]) / 2;
}

// ---------------------------------------------------------------- Ramsey: ideal π/2 – wait τ – π/2
export class RamseyPlot extends Plot {
  pad = { l: 34, r: 12, t: 10, b: 24 };
  unit: 'ns' | 'µs' = 'ns';
  onPick(x: number) {
    const ns = this.unit === 'µs' ? x * 1000 : x;
    this.st.ui((s) => { if (s.mode === 'noise') s.waitUs = Math.max(0.01, ns / 1000); else s.waitNs = Math.max(1, Math.round(ns)); });
  }
  /** P1 = ½(1 + D(τ) cos δτ), D = e^{−τ/T2} e^{−σ²τ²/2} */
  static p1(tau: number, d: number, T2: number, sigma: number) {
    const D = Math.exp(-tau / T2) * Math.exp(-((sigma * tau) ** 2) / 2);
    return 0.5 * (1 + D * Math.cos(d * tau));
  }
  draw() {
    if (!this.begin()) return;
    const s = this.st.s, st = this.st.setup();
    const d = st.delta, T2 = st.noise.T2, sigma = st.ensemble ? st.spread : 0;
    // span: a few fringes, or a few decay times in the noise lab
    let spanNs: number;
    if (s.mode === 'noise') spanNs = Math.min(400e3, 1e9 * Math.max(sigma ? 3.2 / sigma : 0, Number.isFinite(T2) ? 3 * T2 : 0, Math.abs(d) > 0 ? (4 * TWO_PI) / Math.abs(d) : 0, 2e-6));
    else spanNs = Math.abs(d) > 0 ? Math.min(4000, Math.max(200, 1e9 * (4 * TWO_PI) / Math.abs(d))) : 1000;
    this.unit = spanNs >= 4000 ? 'µs' : 'ns';
    const k = this.unit === 'µs' ? 1e-3 : 1;
    this.x0 = 0; this.x1 = spanNs * k; this.y0 = 0; this.y1 = 1;
    this.axes(`wait τ (${this.unit})`, (v) => (+v.toFixed(2)).toString(), (v) => v.toFixed(1), [0, 0.5, 1]);
    const N = 400, xs = new Float64Array(N + 1), ys = new Float64Array(N + 1), env = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const x = (this.x1 * i) / N, tau = (x / k) * 1e-9;
      xs[i] = x; ys[i] = RamseyPlot.p1(tau, d, T2, sigma);
      env[i] = 0.5 * (1 + Math.exp(-tau / T2) * Math.exp(-((sigma * tau) ** 2) / 2));
    }
    this.clip();
    if (Number.isFinite(T2) || sigma) { this.path(xs, env, PAL.faint, 1, [2, 3]); this.path(xs, env.map((v) => 1 - v), PAL.faint, 1, [2, 3]); }
    this.path(xs, ys, PAL.teal, 1.5);
    this.ctx.restore();
    const curNs = s.mode === 'noise' ? s.waitUs * 1000 : s.waitNs;
    const cx = Math.min(this.x1, curNs * k);
    this.cursor(cx, RamseyPlot.p1(curNs * 1e-9, d, T2, sigma), PAL.teal);
    const dTxt = s.mystery !== null ? 'δ hidden' : `δ/2π = ${(d / TWO_PI / 1e6).toFixed(2)} MHz`;
    this.tag(`${dTxt} · τ = ${fmtTime(curNs * 1e-9)}`, this.pad.l + 6, this.pad.t + 9, PAL.text);
  }
}
