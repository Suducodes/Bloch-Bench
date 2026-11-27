// Procedural textures: the bench mat, a cm ruler, the engraved dials and plates, brushed metal.
import * as THREE from 'three';

export const MONO = '"IBM Plex Mono", "IBM Plex Sans", ui-monospace, monospace';
export const SANS = '"IBM Plex Sans", system-ui, sans-serif';
export const DISPLAY = '"Saira Semi Condensed", "Arial Narrow", sans-serif';

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function noise(g: CanvasRenderingContext2D, w: number, h: number, n: number, a1: number, a2: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a1})` : `rgba(0,0,0,${a2})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random());
  }
}

/** Self-healing cutting mat: one tile = 5 cm with a 1 cm grid (world units are 10 cm). */
export function matTexture(): THREE.Texture {
  const t = canvasTex(800, 800, (g, W) => {
    g.fillStyle = '#26333c'; g.fillRect(0, 0, W, W);
    noise(g, W, W, 14000, 0.022, 0.05);
    const s = W / 5;
    g.strokeStyle = 'rgba(150,190,210,.09)'; g.lineWidth = 1.2;
    for (let i = 1; i < 5; i++) { const p = i * s; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, W); g.moveTo(0, p); g.lineTo(W, p); g.stroke(); }
    g.strokeStyle = 'rgba(150,190,210,.2)'; g.lineWidth = 2.4; g.strokeRect(0, 0, W, W);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Ruler in cm. len in world units (10 cm each). */
export function rulerTexture(lenCm: number): THREE.Texture {
  const ppc = 48;
  return canvasTex(lenCm * ppc, 2.2 * ppc, (g, W, H) => {
    g.fillStyle = 'rgba(226,180,87,.07)'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(236,230,214,.62)'; g.fillStyle = 'rgba(236,230,214,.72)'; g.lineWidth = 1.6;
    g.font = `500 ${0.5 * ppc}px ${MONO}`; g.textAlign = 'center';
    const n = lenCm * 10;
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * W + (i === 0 ? 1 : i === n ? -1 : 0);
      const l = i % 10 === 0 ? 0.75 : i % 5 === 0 ? 0.5 : 0.28;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, l * ppc); g.stroke();
      if (i % 50 === 0 && i > 0 && i < n) g.fillText(String(i / 10), x, 1.45 * ppc);
    }
    g.textAlign = 'left'; g.font = `500 ${0.42 * ppc}px ${MONO}`; g.fillText('cm', 0.2 * ppc, 1.45 * ppc);
  });
}

/** Brushed metal colour map (streaks along u). */
export function brushed(base: string, streak = 0.12, n = 900): THREE.Texture {
  const t = canvasTex(512, 512, (g, W, H) => {
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (let i = 0; i < n; i++) {
      const y = Math.random() * H;
      g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${Math.random() * streak})` : `rgba(40,30,10,${Math.random() * streak * 0.8})`;
      g.fillRect(0, y, W, 1 + Math.random() * 1.5);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Concentric (lathe-turned) brushing for flat round tops. Square canvas, planar UVs. */
export function turned(base: string, streak = 0.1): THREE.Texture {
  return canvasTex(1024, 1024, (g, W) => {
    g.fillStyle = base; g.fillRect(0, 0, W, W);
    const c = W / 2;
    for (let i = 0; i < 1400; i++) {
      const r = Math.random() * c * 1.42;
      g.strokeStyle = Math.random() > 0.5 ? `rgba(255,255,255,${Math.random() * streak})` : `rgba(0,0,0,${Math.random() * streak})`;
      g.lineWidth = 0.6 + Math.random();
      g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke();
    }
  });
}

/** Draw a ket |label⟩ with a real angle bracket (fonts here have no ⟩ glyph). */
export function drawKet(g: CanvasRenderingContext2D, label: string, x: number, y: number, size: number, align: 'left' | 'center' | 'right' = 'center') {
  g.save();
  g.font = `500 ${size}px ${SANS}`;
  g.textBaseline = 'alphabetic';
  const bar = size * 0.08, inner = g.measureText(label).width, gap = size * 0.12, br = size * 0.3;
  const w = bar + gap + inner + gap + br;
  let x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const top = y - size * 0.78, bot = y + size * 0.2;
  g.fillRect(x0, top, bar, bot - top);
  x0 += bar + gap;
  g.textAlign = 'left'; g.fillText(label, x0, y);
  x0 += inner + gap;
  g.lineWidth = bar; g.lineJoin = 'miter';
  g.beginPath(); g.moveTo(x0, top); g.lineTo(x0 + br, (top + bot) / 2); g.lineTo(x0, bot); g.stroke();
  g.restore();
}

/**
 * φ scale for the top of the equator ring. The canvas maps onto the extruded annulus with planar UVs
 * covering [−S, S]²; a physics angle φ sits at canvas (½ + r sinφ/2S, ½ + r cosφ/2S).
 */
export function equatorDial(S: number, r0: number, r1: number): THREE.Texture {
  return canvasTex(4096, 4096, (g, W) => {
    const k = W / (2 * S), cx = W / 2;
    const P = (r: number, phi: number): [number, number] => [cx + r * Math.sin(phi) * k, cx + r * Math.cos(phi) * k];
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, W);
    // fine turning marks
    for (let i = 0; i < 260; i++) {
      const rr = (r0 + Math.random() * (r1 - r0)) * k;
      g.strokeStyle = `rgba(0,0,0,${Math.random() * 0.05})`; g.lineWidth = 1 + Math.random();
      g.beginPath(); g.arc(cx, cx, rr, 0, Math.PI * 2); g.stroke();
    }
    const ink = 'rgba(28,20,8,.92)';
    g.strokeStyle = ink; g.fillStyle = ink;
    // guide rings
    g.lineWidth = 3; g.beginPath(); g.arc(cx, cx, (r0 + 0.012) * k, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(cx, cx, (r1 - 0.01) * k, 0, Math.PI * 2); g.stroke();
    for (let d = 0; d < 360; d++) {
      const phi = (d * Math.PI) / 180;
      const len = d % 10 === 0 ? 0.042 : d % 5 === 0 ? 0.03 : 0.018;
      const [x0, y0] = P(r0 + 0.012, phi), [x1, y1] = P(r0 + 0.012 + len, phi);
      g.lineWidth = d % 10 === 0 ? 4.5 : 2.6;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let d = 0; d < 360; d += 10) {
      const phi = (d * Math.PI) / 180;
      const major = d % 30 === 0;
      const [x, y] = P(r0 + 0.083, phi);
      g.save(); g.translate(x, y); g.rotate(-phi);
      g.font = `${major ? 600 : 500} ${major ? 44 : 30}px ${MONO}`;
      g.fillText(`${d}`, 0, 0);
      g.restore();
    }
    // axis letters on the ring
    const lab = (phi: number, s: string) => {
      const [x, y] = P(r1 - 0.032, phi);
      g.save(); g.translate(x, y); g.rotate(-phi);
      g.font = `600 46px ${MONO}`; g.fillText(s, 0, 0); g.restore();
    };
    lab(0, '+x'); lab(Math.PI / 2, '+y'); lab(Math.PI, '−x'); lab((3 * Math.PI) / 2, '−y');
    // tiny maker's text
    g.save(); const [mx, my] = P(r1 - 0.03, Math.PI * 0.75); g.translate(mx, my); g.rotate(-Math.PI * 0.75);
    g.font = `500 22px ${MONO}`; g.fillText('φ  DEG  ·  RIGHT-HAND ABOUT +z', 0, 0); g.restore();
  });
}

/**
 * θ scale for a meridian half-ring. Shape coords: sx outward (≥0), sy up; θ = 90° − atan2(sy, sx).
 * mirror = draw glyphs mirrored so the back face (seen from behind) reads correctly.
 */
export function meridianDial(S: number, r0: number, r1: number, mirror: boolean): THREE.Texture {
  return canvasTex(2048, 4096, (g, W, H) => {
    // canvas covers sx ∈ [0, S], sy ∈ [−S, S]
    const kx = W / S, ky = H / (2 * S);
    const P = (r: number, th: number): [number, number] => {
      const sx = r * Math.sin(th), sy = r * Math.cos(th);
      return [sx * kx, (S - sy) * ky];
    };
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    const ink = 'rgba(28,20,8,.92)';
    g.strokeStyle = ink; g.fillStyle = ink;
    for (let d = 0; d <= 180; d++) {
      const th = (d * Math.PI) / 180;
      const len = d % 10 === 0 ? 0.026 : d % 5 === 0 ? 0.018 : 0.011;
      const [x0, y0] = P(r0 + 0.006, th), [x1, y1] = P(r0 + 0.006 + len, th);
      g.lineWidth = d % 10 === 0 ? 4 : 2.4;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let d = 0; d <= 180; d += 30) {
      const th = (d * Math.PI) / 180;
      const [x, y] = P(r0 + 0.046, th);
      g.save(); g.translate(x, y); g.rotate(th - Math.PI / 2 + (d > 90 ? Math.PI : 0));
      if (mirror) g.scale(-1, 1);
      g.font = `600 40px ${MONO}`; g.fillText(`${d}`, 0, 0);
      g.restore();
    }
  });
}

/** Front nameplate: etched brass. */
export function nameplate(): THREE.Texture {
  return canvasTex(1400, 260, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#f1e6c8'); gr.addColorStop(0.5, '#e4d2a4'); gr.addColorStop(1, '#efe1bd');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; g.fillRect(0, Math.random() * H, W, 1); }
    const ink = '#2a1f0c';
    g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(14, 14, W - 28, H - 28);
    g.fillStyle = ink; g.textBaseline = 'alphabetic';
    g.font = `600 64px ${DISPLAY}`; g.textAlign = 'left';
    g.fillText('BLOCH SPHERE', 46, 104);
    g.font = `500 30px ${MONO}`;
    g.fillText('MODEL B-1 · ONE QUBIT · PURE STATES ON THE SURFACE', 48, 152);
    g.font = `500 30px ${SANS}`;
    g.fillText('|ψ', 48, 214);
    drawKetTail(g, 48 + g.measureText('|ψ').width + 4, 214, 30);
    g.fillText('= cos(θ/2)', 100, 214);
    drawKet(g, '0', 270, 214, 30, 'left');
    g.fillText('+ e', 318, 214);
    g.font = `500 20px ${SANS}`; g.fillText('iφ', 368, 198);
    g.font = `500 30px ${SANS}`; g.fillText('sin(θ/2)', 398, 214);
    drawKet(g, '1', 512, 214, 30, 'left');
    g.font = `500 26px ${MONO}`; g.textAlign = 'right';
    g.fillText('R(α) = exp(−iα n·σ/2)', W - 48, 214);
    g.fillText('S/N 0001', W - 48, 104);
  });
}
function drawKetTail(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const top = y - size * 0.78, bot = y + size * 0.2, br = size * 0.3;
  g.save(); g.strokeStyle = g.fillStyle as string; g.lineWidth = size * 0.08;
  g.beginPath(); g.moveTo(x, top); g.lineTo(x + br, (top + bot) / 2); g.lineTo(x, bot); g.stroke(); g.restore();
}

/** Engraved ring on the base top: conventions around the rim. */
export function baseTop(): THREE.Texture {
  return canvasTex(2048, 2048, (g, W) => {
    const c = W / 2;
    // dark anodised field; engraving cuts through to bright metal
    g.fillStyle = '#474747'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 1600; i++) {
      const r = Math.random() * c * 1.42;
      g.strokeStyle = Math.random() > 0.5 ? `rgba(255,255,255,${Math.random() * 0.06})` : `rgba(0,0,0,${Math.random() * 0.08})`;
      g.lineWidth = 0.6 + Math.random();
      g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke();
    }
    // engraved text runs around the rim
    const text = 'STATE 0 NORTH · GROUND   ·   STATE 1 SOUTH · EXCITED   ·   r = (sinθ cosφ, sinθ sinφ, cosθ)   ·   OPPOSITE POINTS ARE ORTHOGONAL   ·   ';
    g.fillStyle = 'rgba(255,255,255,.82)';
    g.font = `500 38px ${MONO}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const rad = c * 0.86;
    const chars = [...text];
    const step = (Math.PI * 2) / chars.length;
    chars.forEach((ch, i) => {
      const a = i * step - Math.PI / 2;
      g.save(); g.translate(c + Math.cos(a) * rad, c + Math.sin(a) * rad); g.rotate(a + Math.PI / 2);
      g.fillText(ch, 0, 0); g.restore();
    });
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3;
    g.beginPath(); g.arc(c, c, c * 0.8, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c, c, c * 0.92, 0, Math.PI * 2); g.stroke();
  });
}

/** Knurl pattern for collars (diamond). */
export function knurl(): THREE.Texture {
  const t = canvasTex(256, 256, (g, W) => {
    g.fillStyle = '#d6d8da'; g.fillRect(0, 0, W, W);
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2;
    for (let i = -W; i < 2 * W; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + W, W); g.stroke();
      g.beginPath(); g.moveTo(i, W); g.lineTo(i + W, 0); g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function discTexture(): THREE.Texture {
  return canvasTex(128, 128, (g, W) => {
    const r = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, W, W);
  }, false);
}
