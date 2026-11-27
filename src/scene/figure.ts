// The textbook figure, drawn by projecting the instrument's own geometry through the live camera.
// Because the lines come from the same 3D points, they stay locked to the brass and glass while the
// camera moves and the paper fades: the flat figure turns into the object.
import * as THREE from 'three';
import type { Vec3 } from '../physics/qubit';
import { anglesOf } from '../physics/qubit';
import { CENTER, R, toWorld } from './frame';
import { ketHTML } from '../ui/ket';

const NS = 'http://www.w3.org/2000/svg';

export class Figure {
  el: HTMLElement;
  private svg: SVGSVGElement;
  private paths: Record<string, SVGPathElement> = {};
  private tags: Record<string, HTMLElement> = {};
  private caption: HTMLElement;
  paper = 1; ink = 1; gold = 0;

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'figure';
    this.el.innerHTML = `<svg></svg><div class="fig-tags"></div>
      <div class="fig-cap"><b>The Bloch sphere,</b><span>a geometrical representation of the pure state space of a qubit</span></div>`;
    host.appendChild(this.el);
    this.svg = this.el.querySelector('svg')!;
    this.caption = this.el.querySelector('.fig-cap')!;
    const defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = `<marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="currentColor"/></marker>`;
    this.svg.appendChild(defs);
    for (const k of ['sil', 'eq', 'x', 'y', 'z', 'psi', 'drop', 'foot', 'th', 'ph', 'n', 's']) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('class', `f-${k}`);
      this.svg.appendChild(p);
      this.paths[k] = p;
    }
    for (const k of ['x', 'y', 'z']) this.paths[k].setAttribute('marker-end', 'url(#arr)');
    const tagHost = this.el.querySelector('.fig-tags')!;
    const tag = (k: string, html: string) => { const d = document.createElement('span'); d.innerHTML = html; tagHost.appendChild(d); this.tags[k] = d; };
    tag('x', 'x'); tag('y', 'y'); tag('z', 'z'); tag('0', ketHTML('0')); tag('1', ketHTML('1')); tag('psi', ketHTML('ψ')); tag('th', 'θ'); tag('ph', 'φ');
  }

  get visible() { return this.paper > 0.001 || this.ink > 0.001; }

  update(cam: THREE.PerspectiveCamera, r: Vec3, w: number, h: number) {
    this.el.style.setProperty('--paper', this.paper.toFixed(3));
    this.el.style.setProperty('--ink', this.ink.toFixed(3));
    this.el.style.setProperty('--gold', this.gold.toFixed(3));
    this.el.style.display = this.visible ? '' : 'none';
    if (!this.visible) return;
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const P = (v: THREE.Vector3): [number, number] => { const p = v.clone().project(cam); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
    const W = (v: Vec3, k = 1) => P(toWorld(v, k));
    const d = (pts: [number, number][], close = false) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('') + (close ? 'Z' : '');

    // exact silhouette of the sphere under perspective
    const camPos = cam.position, off = camPos.clone().sub(CENTER), dist = off.length(), wv = off.clone().normalize();
    const ctr = CENTER.clone().add(wv.clone().multiplyScalar((R * R) / dist)), rho = R * Math.sqrt(1 - (R * R) / (dist * dist));
    const u = new THREE.Vector3(0, 1, 0).cross(wv).normalize(), v = wv.clone().cross(u).normalize();
    const sil: [number, number][] = [];
    for (let i = 0; i < 160; i++) { const a = (i / 160) * Math.PI * 2; sil.push(P(ctr.clone().addScaledVector(u, Math.cos(a) * rho).addScaledVector(v, Math.sin(a) * rho))); }
    this.paths.sil.setAttribute('d', d(sil, true));
    const eq: [number, number][] = [];
    for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; eq.push(W([Math.cos(a), Math.sin(a), 0])); }
    this.paths.eq.setAttribute('d', d(eq));
    const O = W([0, 0, 0]);
    const xe = W([1.42, 0, 0]), ye = W([0, 1.55, 0]), ze = W([0, 0, 1.38]);
    this.paths.x.setAttribute('d', d([O, xe])); this.paths.y.setAttribute('d', d([O, ye])); this.paths.z.setAttribute('d', d([O, ze]));
    const N = W([0, 0, 1]), S = W([0, 0, -1]);
    const ring = (c: [number, number], rr: number) => `M${c[0] - rr} ${c[1]}a${rr} ${rr} 0 1 0 ${2 * rr} 0a${rr} ${rr} 0 1 0 ${-2 * rr} 0`;
    this.paths.n.setAttribute('d', ring(N, 5.5)); this.paths.s.setAttribute('d', ring(S, 5.5));
    const tip = W(r, 0.985), foot = W([r[0], r[1], 0], 0.985);
    this.paths.psi.setAttribute('d', d([O, tip]));
    this.paths.drop.setAttribute('d', d([tip, foot]));
    this.paths.foot.setAttribute('d', d([O, foot]));
    const { theta, phi } = anglesOf(r);
    const th: [number, number][] = [], ph: [number, number][] = [];
    for (let i = 0; i <= 24; i++) {
      const a = (theta * i) / 24; th.push(W([Math.sin(a) * Math.cos(phi), Math.sin(a) * Math.sin(phi), Math.cos(a)], 0.3));
      const b = (phi * i) / 24; ph.push(W([Math.cos(b), Math.sin(b), 0], 0.3));
    }
    this.paths.th.setAttribute('d', d(th)); this.paths.ph.setAttribute('d', d(ph));

    const place = (k: string, p: [number, number], dx = 0, dy = 0) => { this.tags[k].style.transform = `translate(${(p[0] + dx).toFixed(1)}px, ${(p[1] + dy).toFixed(1)}px)`; };
    place('x', xe, -16, 6); place('y', ye, 4, 10); place('z', ze, 8, -6);
    place('0', N, -38, -22); place('1', S, -12, 14); place('psi', tip, 10, -16);
    place('th', W([Math.sin(theta / 2) * Math.cos(phi), Math.sin(theta / 2) * Math.sin(phi), Math.cos(theta / 2)], 0.44), -4, -10);
    place('ph', W([Math.cos(phi / 2), Math.sin(phi / 2), 0], 0.44), -4, -4);
    // caption sits to the right of the sphere, as in the textbook
    const right = Math.max(...sil.map((p) => p[0]), ye[0] + 24), mid = (Math.min(...sil.map((p) => p[1])) + Math.max(...sil.map((p) => p[1]))) / 2;
    const bottom = Math.max(...sil.map((p) => p[1])), left = Math.min(...sil.map((p) => p[0]));
    const fits = right + 56 + 300 < w;
    this.caption.style.transform = fits
      ? `translate(${(right + 56).toFixed(0)}px, ${(mid - 34).toFixed(0)}px)`
      : `translate(${Math.max(16, left).toFixed(0)}px, ${(bottom + 40).toFixed(0)}px)`;
  }
}
