// One store, one clock. Every input edits the program or the setup; compile() makes a trajectory;
// everything on screen reads trajectory.at(t).
import { type Vec3, anglesOf, spinorFromAngles, blochOf, GATES, unit } from '../physics/qubit';
import { compile, type Segment, type Setup, type Trajectory, type State } from '../physics/program';
import { NO_NOISE } from '../physics/bloch';

export type Mode = 'gates' | 'pulses' | 'noise';
export type Why = 'prog' | 'time' | 'ui';

export interface UIState {
  mode: Mode;
  start: Vec3;
  segs: Segment[];
  alphaDeg: number;
  // drive
  omegaMHz: number; chiDeg: number; durNs: number; shape: 'square' | 'gauss'; deltaMHz: number; waitNs: number;
  frame: 'rot' | 'lab';
  // noise
  noiseOn: boolean; T1us: number; T2us: number; waitUs: number;
  ensOn: boolean; ensN: number; spreadMHz: number;
  view: { labels: boolean; angles: boolean; trace: boolean };
  seed: number;
  /** hidden detuning (MHz) during the Ramsey experiment */
  mystery: number | null;
  /** hidden state during the identification experiment */
  hidden: Vec3 | null;
  measureAxis: 'z' | 'x' | 'y';
}

export const TWO_PI = 2 * Math.PI;
export const AXES: Record<'z' | 'x' | 'y', Vec3> = { z: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0] };

export function defaultState(): UIState {
  const th = (40 * Math.PI) / 180, ph = (58 * Math.PI) / 180;
  return {
    mode: 'gates',
    start: blochOf(spinorFromAngles(th, ph)),
    segs: [],
    alphaDeg: 90,
    omegaMHz: 25, chiDeg: 0, durNs: 20, shape: 'square', deltaMHz: 0, waitNs: 200,
    frame: 'rot',
    noiseOn: true, T1us: 40, T2us: 25, waitUs: 20,
    ensOn: false, ensN: 400, spreadMHz: 1.5,
    view: { labels: true, angles: true, trace: true },
    seed: 20261127,
    mystery: null,
    hidden: null,
    measureAxis: 'z',
  };
}

export class Store {
  s = defaultState();
  traj!: Trajectory;
  t = 0;
  playing = false;
  rate = 1;
  private ls = new Set<(why: Why) => void>();
  /** the last time the program was replaced, for narration of a fresh segment */
  freshFrom = 0;

  constructor() { this.recompile(); }

  on(fn: (why: Why) => void) { this.ls.add(fn); }
  emit(why: Why) { for (const f of this.ls) f(why); }

  setup(): Setup {
    const s = this.s;
    const delta = s.mode === 'gates' ? 0 : TWO_PI * 1e6 * (s.mystery ?? s.deltaMHz);
    const noise = s.mode === 'noise' && s.noiseOn ? { T1: s.T1us * 1e-6, T2: Math.min(s.T2us, 2 * s.T1us) * 1e-6 } : NO_NOISE;
    return { noise, delta, ensemble: s.mode === 'noise' && s.ensOn ? s.ensN : 0, spread: TWO_PI * 1e6 * s.spreadMHz, seed: s.seed };
  }

  recompile(t: 'keep' | 'start' | 'end' | number = 'keep') {
    const start = this.s.hidden ?? this.s.start;
    this.traj = compile({ start, segs: this.s.segs }, this.setup());
    const d = this.traj.duration;
    this.t = t === 'start' ? 0 : t === 'end' ? d : t === 'keep' ? Math.min(this.t, d) : Math.max(0, Math.min(d, t));
    this.emit('prog');
  }

  get state(): State { return this.traj.at(this.t); }

  /** Append segments and play them from where they begin. */
  append(...segs: Segment[]) {
    // keep long programs readable: fold everything before into the start state past 24 steps
    if (this.s.segs.length + segs.length > 24) this.rebase();
    const from = this.playing ? this.t : this.traj.duration;
    this.s.segs.push(...segs);
    this.recompile(from);
    this.freshFrom = from;
    this.playing = true;
    this.emit('time');
  }

  /** Fold the program into a new start state (the needle stays where it is). */
  rebase() {
    const r = this.traj.at(this.traj.duration).r;
    this.s.start = norm1(r) ? unit(r) : [0, 0, 1];
    this.s.segs = [];
    this.recompile('start');
  }

  setStart(r: Vec3, clear = true) {
    this.s.start = unit(r);
    if (clear) this.s.segs = [];
    this.playing = false;
    this.recompile('start');
  }

  clear() { this.rebase(); this.playing = false; this.emit('time'); }

  removeAt(i: number) {
    this.s.segs.splice(i, 1);
    this.playing = false;
    this.recompile('end');
  }

  replace(segs: Segment[], start?: Vec3) {
    if (start) this.s.start = unit(start);
    this.s.segs = segs;
    this.recompile('start');
    this.freshFrom = 0;
    this.play();
  }

  play() {
    if (this.t >= this.traj.duration - 1e-6) this.t = 0;
    this.playing = this.traj.duration > 0;
    this.emit('time');
  }
  pause() { this.playing = false; this.emit('time'); }
  seek(t: number) { this.t = Math.max(0, Math.min(this.traj.duration, t)); this.playing = false; this.emit('time'); }

  tick(dt: number): boolean {
    if (!this.playing) return false;
    this.t += dt * this.rate;
    if (this.t >= this.traj.duration) { this.t = this.traj.duration; this.playing = false; }
    this.emit('time');
    return true;
  }

  ui(fn: (s: UIState) => void, recompile = false) {
    fn(this.s);
    if (recompile) this.recompile('keep'); else this.emit('ui');
  }

  gate(id: string, alpha?: number, axis?: Vec3) {
    const g = GATES[id];
    if (g) return this.append({ kind: 'gate', gate: id, label: g.label, axis: g.axis, angle: g.angle });
    const a = ((alpha ?? this.s.alphaDeg) * Math.PI) / 180;
    const deg = Math.round((alpha ?? this.s.alphaDeg));
    this.append({ kind: 'gate', gate: id, label: `${id}(${deg}°)`, axis: axis!, angle: a });
  }

  /** current θ, φ in degrees */
  get angles() { const { theta, phi } = anglesOf(this.state.r); return { th: (theta * 180) / Math.PI, ph: (phi * 180) / Math.PI }; }
}

const norm1 = (r: Vec3) => Math.hypot(r[0], r[1], r[2]) > 1e-6;
