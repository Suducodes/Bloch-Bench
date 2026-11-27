// The program strip: play/pause, the segments as chips (click to jump, × to remove), and a scrubber.
import type { Store } from '../engine/store';
import { fmtTime } from './format';

export class Sequence {
  private chips = document.getElementById('chips')!;
  private scrub = document.getElementById('scrub') as HTMLInputElement;
  private read = document.getElementById('t-read')!;
  private lastNow = -2;

  constructor(private st: Store) {
    this.chips.dataset.empty = 'No program yet: press a gate or add a pulse';
    document.getElementById('btn-play')!.addEventListener('click', () => (st.playing ? st.pause() : st.play()));
    document.getElementById('btn-clear')!.addEventListener('click', () => st.clear());
    this.scrub.addEventListener('input', () => st.seek((+this.scrub.value / 1000) * st.traj.duration));
    this.chips.addEventListener('click', (e) => {
      const el = e.target as HTMLElement, chip = el.closest<HTMLElement>('.pc');
      if (!chip) return;
      const i = +chip.dataset.i!;
      if (el.tagName === 'X') { st.removeAt(i); return; }
      const p = st.traj.pieces[i];
      st.seek(p.t0); st.play();
    });
    st.on((why) => { if (why === 'prog') this.rebuild(); this.update(); });
    this.rebuild();
  }

  rebuild() {
    const T = this.st.traj;
    this.chips.innerHTML = T.pieces.map((p, i) => {
      const s = p.seg;
      const extra = s.kind === 'measure' ? ` <span class="o">${p.outcome! > 0 ? '+1' : '−1'}</span>` : '';
      const lab = s.kind === 'idle' ? `τ ${fmtTime(s.dur)}` : s.label;
      return `<span class="pc k-${s.kind}" data-i="${i}" title="Jump here">${lab}${extra}<x title="Remove">×</x></span>`;
    }).join('');
    this.lastNow = -2;
  }

  update() {
    const st = this.st, T = st.traj;
    document.body.classList.toggle('playing', st.playing);
    this.scrub.disabled = T.duration <= 0;
    if (document.activeElement !== this.scrub) this.scrub.value = String(T.duration > 0 ? Math.round((st.t / T.duration) * 1000) : 0);
    const s = st.state;
    const idx = s.piece ? s.piece.index : -1;
    if (idx !== this.lastNow || st.t >= T.duration) {
      this.chips.querySelectorAll<HTMLElement>('.pc').forEach((c, i) => {
        c.classList.toggle('now', i === idx && st.t < T.duration + 1e-9 && T.pieces.length > 0);
        c.classList.toggle('done', i < idx);
      });
      const cur = this.chips.querySelector('.now') as HTMLElement | null;
      if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      this.lastNow = idx;
    }
    const n = T.pieces.length;
    const phys = T.physDuration > 0 ? ` · ${fmtTime(s.phys)} of ${fmtTime(T.physDuration)}` : '';
    this.read.textContent = n ? `step ${Math.min(n, idx + 1)}/${n}${phys}` : '—';
  }
}
