// Typeset kets. The bundled fonts have no ⟩ glyph, so the angle bracket is a small inline SVG that
// takes the text colour and scales with the font.
const ANG = '<svg class="ang" viewBox="0 0 6 20" aria-hidden="true"><path d="M1 1.5 5 10 1 18.5"/></svg>';
const BAR = '<span class="bar" aria-hidden="true"></span>';

export const ketHTML = (inner: string) => `<span class="ket" aria-label="ket ${inner}">${BAR}<span class="ki">${inner}</span>${ANG}</span>`;
export const braHTML = (inner: string) => `<span class="ket bra" aria-label="bra ${inner}"><svg class="ang" viewBox="0 0 6 20" aria-hidden="true"><path d="M5 1.5 1 10 5 18.5"/></svg><span class="ki">${inner}</span>${BAR}</span>`;

/** Replace |x⟩ written in plain strings with typeset kets. */
export function kets(s: string): string {
  return s.replace(/\|([^|⟩<>]{1,4})⟩/g, (_m, k) => ketHTML(k));
}
