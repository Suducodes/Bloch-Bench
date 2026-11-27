export function fmtTime(s: number): string {
  if (!Number.isFinite(s)) return '∞';
  const a = Math.abs(s);
  if (a === 0) return '0 ns';
  if (a < 1e-6) return `${+(s * 1e9).toPrecision(3)} ns`;
  if (a < 1e-3) return `${+(s * 1e6).toPrecision(3)} µs`;
  if (a < 1) return `${+(s * 1e3).toPrecision(3)} ms`;
  return `${+s.toPrecision(3)} s`;
}

export const deg = (rad: number, d = 1) => `${((rad * 180) / Math.PI).toFixed(d)}°`;

/** "nice" tick values covering [a, b] */
export function ticks(a: number, b: number, n = 5): number[] {
  const span = b - a;
  if (!(span > 0)) return [a];
  const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

/** signed number with a real minus sign */
export const sgn = (v: number, d = 3) => (v < -0.5 * 10 ** -d ? '−' : '') + Math.abs(v).toFixed(d);
