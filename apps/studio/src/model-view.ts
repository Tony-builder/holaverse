/**
 * Khung DỰNG: một công trình phóng to giữa màn hình, xoay 4 hướng,
 * đặt trên mảnh đất thật quanh nó (loại đất, đường, nhà OSM bên cạnh mờ)
 * để thấy đúng tỉ lệ. Bấm chọn khối, kéo để dời khối.
 */
import type { WorldModel } from '../../world/src/world/model';
import type { Building } from '../../world/src/world/types';
import { KINDS } from '../../world/src/world/kinds';
import { GROUND, ROADS } from '../../world/src/theme/palette';
import { KX, KY, KZ } from '../../world/src/engine/iso';
import { drawLandmark, isoView, pickPart, type View } from '../../world/src/landmarks/render';
import { landmarkBBox, landmarkTop, toLocal, type Pt } from '../../world/src/landmarks/geometry';
import type { Landmark } from '../../world/src/landmarks/types';

const DIRS = ['Đông Nam', 'Tây Nam', 'Tây Bắc', 'Đông Bắc'];

export class ModelView {
  readonly ctx: CanvasRenderingContext2D;
  lm: Landmark | null = null;
  quarter = 0;
  zoom = 1;
  panX = 0;
  panY = 0;
  selected: string | null = null;
  /** Chân đế OSM của các toà được thay (để so). */
  ghosts: Building[] = [];
  onSelect?: (partId: string | null) => void;
  /** Kéo khối: gọi liên tục với công trình đã sửa, `done` khi thả tay. */
  onDrag?: (lm: Landmark, done: boolean) => void;
  private dpr = 1;
  private drag: { kind: 'pan' | 'part'; x: number; y: number; start?: Pt; orig?: Landmark; moved: number } | null = null;
  private raf = 0;

  constructor(readonly canvas: HTMLCanvasElement, readonly world: WorldModel) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.style.touchAction = 'none';
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  get direction(): string {
    return DIRS[((this.quarter % 4) + 4) % 4];
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(this.canvas.clientWidth * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.canvas.clientHeight * this.dpr));
    this.redraw();
  }

  show(lm: Landmark | null, fit = false) {
    const changedId = this.lm?.id !== lm?.id;
    this.lm = lm;
    if (fit || changedId) this.fit();
    this.redraw();
  }

  /** Chọn zoom để công trình vừa khung. */
  fit() {
    if (!this.lm) return;
    const bb = landmarkBBox(this.lm);
    const span = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) + 24;
    const top = landmarkTop(this.lm);
    const w = this.canvas.clientWidth || 800;
    const h = this.canvas.clientHeight || 600;
    this.zoom = Math.max(0.3, Math.min(6, Math.min(w / (span * KX * 2 * 1.05), h / (span * KY * 2 + top * KZ) / 1.05)));
    this.panX = 0;
    this.panY = 0;
  }

  rotate(d: number) {
    this.quarter = (((this.quarter + d) % 4) + 4) % 4;
    this.redraw();
  }

  view(): View {
    const lm = this.lm!;
    const bb = landmarkBBox(lm);
    const cx = (bb.x0 + bb.x1) / 2;
    const cy = (bb.y0 + bb.y1) / 2;
    const top = landmarkTop(lm);
    return isoView(cx, cy, this.quarter, this.zoom * this.dpr, (this.canvas.width / 2 + this.panX * this.dpr), (this.canvas.height / 2 + (top * KZ * this.zoom * 0.45 + this.panY) * this.dpr));
  }

  /** Điểm mặt đất (toạ độ bản đồ) dưới con trỏ. */
  groundAt(sx: number, sy: number): Pt {
    const lm = this.lm!;
    const bb = landmarkBBox(lm);
    const cx = (bb.x0 + bb.x1) / 2;
    const cy = (bb.y0 + bb.y1) / 2;
    const top = landmarkTop(lm);
    const s = this.zoom;
    const ox = this.canvas.clientWidth / 2 + this.panX;
    const oy = this.canvas.clientHeight / 2 + top * KZ * this.zoom * 0.45 + this.panY;
    const a = (sx - ox) / (KX * s);
    const b = (sy - oy) / (KY * s);
    const vx = (a + b) / 2;
    const vy = (b - a) / 2;
    // Đảo phép xoay của isoView.
    const q = ((this.quarter % 4) + 4) % 4;
    const [dx, dy] = q === 1 ? [vy, -vx] : q === 2 ? [-vx, -vy] : q === 3 ? [-vy, vx] : [vx, vy];
    return [cx + dx, cy + dy];
  }

  redraw() {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.draw());
  }

  draw() {
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, '#bfe7ff');
    g.addColorStop(1, '#e9f6ff');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const lm = this.lm;
    if (!lm) {
      ctx.fillStyle = '#2b2118';
      ctx.font = `700 ${16 * this.dpr}px Nunito, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Chọn một công trình ở danh sách bên trái', canvas.width / 2, canvas.height / 2);
      return;
    }
    const V = this.view();
    this.drawPlate(V, lm);
    drawLandmark(ctx, lm, V, { selected: this.selected });
    this.drawCompass(V);
  }

  private drawPlate(V: View, lm: Landmark) {
    const ctx = this.ctx;
    const w = this.world;
    const bb = landmarkBBox(lm);
    for (const gb of this.ghosts) {
      for (let i = 0; i < gb.p.length; i += 2) {
        bb.x0 = Math.min(bb.x0, gb.p[i]);
        bb.x1 = Math.max(bb.x1, gb.p[i]);
        bb.y0 = Math.min(bb.y0, gb.p[i + 1]);
        bb.y1 = Math.max(bb.y1, gb.p[i + 1]);
      }
    }
    const cell = w.cell;
    const pad = 18;
    const c0 = Math.floor((bb.x0 - pad) / cell);
    const c1 = Math.ceil((bb.x1 + pad) / cell);
    const r0 = Math.floor((bb.y0 - pad) / cell);
    const r1 = Math.ceil((bb.y1 + pad) / cell);
    const S = (x: number, y: number, z = 0) => {
      const [vx, vy] = V.view(x, y);
      return V.screen(vx, vy, z);
    };
    // Bệ đất (thành đất nâu như mảnh đảo game).
    const corners = [S(c0 * cell, r0 * cell), S(c1 * cell, r0 * cell), S(c1 * cell, r1 * cell), S(c0 * cell, r1 * cell)];
    const depth = 3.5 * KZ * V.scale / KX;
    const order = corners.map((p, i) => ({ p, i })).sort((a, b) => b.p[1] - a.p[1]);
    const bottom = order[0].i;
    for (const side of [-1, 1]) {
      const a = corners[bottom];
      const b = corners[(bottom + side + 4) % 4];
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(b[0], b[1] + depth);
      ctx.lineTo(a[0], a[1] + depth);
      ctx.closePath();
      ctx.fillStyle = side < 0 ? '#a7764a' : '#8a5f3a';
      ctx.fill();
    }
    // Ô đất theo đúng loại đất ở chỗ đó.
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const k = KINDS[w.kindAtCell(c, r)]?.key ?? 'grass';
        const st = GROUND[k] ?? GROUND.grass;
        const p = [S(c * cell, r * cell), S((c + 1) * cell, r * cell), S((c + 1) * cell, (r + 1) * cell), S(c * cell, (r + 1) * cell)];
        ctx.beginPath();
        ctx.moveTo(p[0][0], p[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(p[i][0], p[i][1]);
        ctx.closePath();
        ctx.fillStyle = (c + r) % 2 && st.alt ? st.alt : st.base;
        ctx.fill();
      }
    }
    // Mọi thứ trên mặt đất cắt theo mép bệ.
    ctx.save();
    ctx.beginPath();
    corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.clip();
    // Đường trong khu vực.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const rd of w.roadIndex.query({ x0: c0 * cell, y0: r0 * cell, x1: c1 * cell, y1: r1 * cell })) {
      const st = rd.u ? ROADS.unpaved : ROADS[rd.c] ?? ROADS.residential;
      for (const [color, extra] of [[st.edge, 1.2], [st.fill, 0]] as [string, number][]) {
        ctx.beginPath();
        for (let i = 0; i < rd.p.length; i += 2) {
          const [x, y] = S(rd.p[i], rd.p[i + 1]);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1, (rd.w + extra) * V.scale * 0.9);
        ctx.stroke();
      }
    }
    // Lưới ô 5 m mờ.
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = c0; c <= c1; c++) {
      const a = S(c * cell, r0 * cell);
      const b = S(c * cell, r1 * cell);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    for (let r = r0; r <= r1; r++) {
      const a = S(c0 * cell, r * cell);
      const b = S(c1 * cell, r * cell);
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();
    // Nhà OSM bên cạnh: khối mờ cho biết tỉ lệ.
    const ghostIds = new Set(this.ghosts.map((g) => g.id));
    for (const b of w.buildingIndex.query({ x0: c0 * cell, y0: r0 * cell, x1: c1 * cell, y1: r1 * cell })) {
      if (ghostIds.has(b.id)) continue;
      ctx.beginPath();
      for (let i = 0; i < b.p.length; i += 2) {
        const [x, y] = S(b.p[i], b.p[i + 1]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(80,90,100,0.22)';
      ctx.fill();
    }
    // Chân đế OSM của toà đang thay: viền đỏ đứt.
    ctx.setLineDash([8 * this.dpr, 6 * this.dpr]);
    ctx.strokeStyle = 'rgba(217,72,59,0.9)';
    ctx.lineWidth = 2 * this.dpr;
    for (const gb of this.ghosts) {
      ctx.beginPath();
      for (let i = 0; i < gb.p.length; i += 2) {
        const [x, y] = S(gb.p[i], gb.p[i + 1]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawCompass(V: View) {
    const ctx = this.ctx;
    const d = this.dpr;
    const cx = this.canvas.width - 46 * d;
    const cy = 50 * d;
    const lm = this.lm!;
    const [ax, ay] = V.view(lm.origin.x, lm.origin.y);
    const [bx, by] = V.view(lm.origin.x, lm.origin.y - 10);
    const p0 = V.screen(ax, ay, 0);
    const p1 = V.screen(bx, by, 0);
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
    const ux = (p1[0] - p0[0]) / len;
    const uy = (p1[1] - p0[1]) / len;
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * d, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,248,230,0.92)';
    ctx.fill();
    ctx.strokeStyle = '#2b2118';
    ctx.lineWidth = 2.5 * d;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + ux * 18 * d, cy + uy * 18 * d);
    ctx.lineTo(cx - uy * 7 * d, cy + ux * 7 * d);
    ctx.lineTo(cx + uy * 7 * d, cy - ux * 7 * d);
    ctx.closePath();
    ctx.fillStyle = '#d9483b';
    ctx.fill();
    ctx.fillStyle = '#2b2118';
    ctx.font = `800 ${11 * d}px "Baloo 2", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('B', cx - ux * 14 * d, cy - uy * 14 * d);
  }

  // ---------- Chuột ----------
  private pos(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent) {
    if (!this.lm) return;
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.pos(e);
    const hit = e.button === 0 ? pickPart(this.lm, this.view(), p.x * this.dpr, p.y * this.dpr) : null;
    if (hit && hit === this.selected) {
      this.drag = { kind: 'part', x: p.x, y: p.y, start: this.groundAt(p.x, p.y), orig: structuredClone(this.lm), moved: 0 };
      return;
    }
    this.drag = { kind: 'pan', x: p.x, y: p.y, moved: 0 };
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || !this.lm) return;
    const p = this.pos(e);
    d.moved += Math.abs(p.x - d.x) + Math.abs(p.y - d.y);
    if (d.kind === 'pan') {
      this.panX += p.x - d.x;
      this.panY += p.y - d.y;
      d.x = p.x;
      d.y = p.y;
      this.redraw();
      return;
    }
    const orig = d.orig!;
    const [wx, wy] = this.groundAt(p.x, p.y);
    const [l0x, l0y] = toLocal(orig, d.start![0], d.start![1]);
    const [l1x, l1y] = toLocal(orig, wx, wy);
    const next = structuredClone(orig);
    const part = next.parts.find((q) => q.id === this.selected);
    const o = orig.parts.find((q) => q.id === this.selected);
    if (!part || !o) return;
    part.x = Math.round((o.x + l1x - l0x) * 2) / 2;
    part.y = Math.round((o.y + l1y - l0y) * 2) / 2;
    this.lm = next;
    this.onDrag?.(next, false);
    this.redraw();
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    if (!d || !this.lm) return;
    const p = this.pos(e);
    if (d.moved < 5) {
      const hit = pickPart(this.lm, this.view(), p.x * this.dpr, p.y * this.dpr);
      this.selected = hit;
      this.onSelect?.(hit);
      this.redraw();
      return;
    }
    if (d.kind === 'part') this.onDrag?.(this.lm, true);
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const f = Math.exp(-e.deltaY * 0.0015);
    const nz = Math.max(0.2, Math.min(8, this.zoom * f));
    const p = this.pos(e as unknown as PointerEvent);
    const cx = this.canvas.clientWidth / 2 + this.panX;
    const cy = this.canvas.clientHeight / 2 + this.panY;
    // Giữ điểm dưới con trỏ đứng yên (gần đúng).
    this.panX = p.x - ((p.x - cx) * nz) / this.zoom - this.canvas.clientWidth / 2;
    this.panY = p.y - ((p.y - cy) * nz) / this.zoom - this.canvas.clientHeight / 2;
    this.zoom = nz;
    this.redraw();
  }
}
