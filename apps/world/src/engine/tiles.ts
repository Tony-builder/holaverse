/**
 * Quản lý các mảnh nền đã vẽ sẵn: chọn mảnh cần cho khung nhìn, vẽ dần
 * trong giới hạn thời gian mỗi khung hình, giữ bộ đệm LRU, và vẽ mảnh
 * mức thấp hơn tạm thời khi mảnh nét chưa xong.
 */
import type { WorldModel, Change } from '../world/model';
import type { Camera } from './camera';
import { LEVELS } from './levels';
import { bakeChunk, bakeOverview, chunkRect, PAD, overviewRGB, type ChunkRect } from './ground';

interface Entry {
  ch: ChunkRect;
  cvs: HTMLCanvasElement;
  used: number;
  px: number;
}

export class GroundTiles {
  private cache = new Map<string, Entry>();
  private pixels = 0;
  overview: HTMLCanvasElement;
  private overviewDirty = false;
  private frame = 0;
  /** Giới hạn bộ nhớ ảnh (số px). */
  budget: number;
  /** Số mảnh còn chờ vẽ ở khung hình trước (để biết đã nét hết chưa). */
  pending = 0;

  constructor(private world: WorldModel) {
    this.overview = bakeOverview(world);
    const mobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
    this.budget = mobile ? 14e6 : 36e6;
    world.onChange((c) => this.invalidate(c));
  }

  private key(l: number, cx: number, cy: number) {
    return `${l}:${cx}:${cy}`;
  }

  invalidate(changes: Change[]) {
    for (const c of changes) {
      const rect = c.rect;
      const full = rect.x1 - rect.x0 >= this.world.width && rect.y1 - rect.y0 >= this.world.height;
      for (const [k, e] of this.cache) {
        const ch = e.ch;
        const m = 12; // nới cho bóng đổ và viền bo
        if (full || (ch.x0 - m <= rect.x1 && ch.x0 + ch.size + m >= rect.x0 && ch.y0 - m <= rect.y1 && ch.y0 + ch.size + m >= rect.y0)) {
          this.pixels -= e.px;
          this.cache.delete(k);
        }
      }
      if (c.kind === 'terrain' && !full) this.patchOverview(rect);
      else if (c.kind !== 'places') this.scheduleOverview();
    }
  }

  private overviewTimer = 0;
  /** Vẽ lại ảnh toàn cảnh sau khi ngừng sửa một lúc (vẽ cả bản đồ tốn ~50 ms). */
  private scheduleOverview() {
    clearTimeout(this.overviewTimer);
    this.overviewTimer = window.setTimeout(() => {
      this.overviewDirty = true;
      this.onOverview?.();
    }, 350);
  }
  onOverview?: () => void;

  /** Tô lại vài điểm ảnh của ảnh toàn cảnh khi đất đổi (nhanh, khi đang tô cọ). */
  private patchOverview(rect: { x0: number; y0: number; x1: number; y1: number }) {
    const w = this.world;
    const c0 = Math.max(0, Math.floor(rect.x0 / w.cell));
    const r0 = Math.max(0, Math.floor(rect.y0 / w.cell));
    const c1 = Math.min(w.cols, Math.ceil(rect.x1 / w.cell));
    const r1 = Math.min(w.rows, Math.ceil(rect.y1 / w.cell));
    if (c1 <= c0 || r1 <= r0) return;
    const ctx = this.overview.getContext('2d')!;
    const img = ctx.createImageData(c1 - c0, r1 - r0);
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        const k = w.terrain[r * w.cols + c];
        const [R, G, B] = overviewRGB(k);
        const i = ((r - r0) * (c1 - c0) + (c - c0)) * 4;
        img.data[i] = R;
        img.data[i + 1] = G;
        img.data[i + 2] = B;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, c0, r0);
  }

  /** Vẽ nền lên ctx theo camera. Trả về true nếu còn mảnh chưa vẽ xong. */
  draw(ctx: CanvasRenderingContext2D, cam: Camera, level: number, budgetMs = 9): boolean {
    this.frame++;
    if (this.overviewDirty) {
      this.overview = bakeOverview(this.world, this.overview);
      this.overviewDirty = false;
    }
    const [a, b, c, d, e, f] = cam.groundMatrix();
    const cell = this.world.cell;
    // Luôn vẽ ảnh toàn cảnh làm nền (rẻ) để không có lỗ.
    ctx.imageSmoothingEnabled = true;
    ctx.setTransform(a * cell, b * cell, c * cell, d * cell, e, f);
    ctx.drawImage(this.overview, 0, 0);
    if (level === 0) {
      this.pending = 0;
      return false;
    }

    const vr = cam.visibleRect(20);
    const t0 = performance.now();
    const needed = this.chunksFor(level, vr);
    // Vẽ mảnh gần tâm trước.
    const [mx, my] = [(vr.x0 + vr.x1) / 2, (vr.y0 + vr.y1) / 2];
    needed.sort((p, q) => Math.hypot(p.x0 + p.size / 2 - mx, p.y0 + p.size / 2 - my) - Math.hypot(q.x0 + q.size / 2 - mx, q.y0 + q.size / 2 - my));
    let missing = 0;
    let baked = 0;
    for (const ch of needed) {
      let ent = this.cache.get(this.key(ch.level, ch.cx, ch.cy));
      // Luôn vẽ ít nhất một mảnh mỗi khung để máy chậm vẫn tiến dần.
      if (!ent && (baked === 0 || performance.now() - t0 < budgetMs)) {
        ent = this.bake(ch);
        baked++;
      }
      if (ent) {
        ent.used = this.frame;
        this.blit(ctx, cam, ent);
      } else {
        missing++;
        this.drawFallback(ctx, cam, ch);
      }
    }
    this.pending = missing;
    this.evict();
    return missing > 0;
  }

  private chunksFor(level: number, vr: { x0: number; y0: number; x1: number; y1: number }): ChunkRect[] {
    const n = LEVELS[level].cells;
    const size = n * this.world.cell;
    const out: ChunkRect[] = [];
    const cx0 = Math.max(0, Math.floor(vr.x0 / size));
    const cy0 = Math.max(0, Math.floor(vr.y0 / size));
    const cx1 = Math.min(Math.ceil(this.world.cols / n) - 1, Math.floor(vr.x1 / size));
    const cy1 = Math.min(Math.ceil(this.world.rows / n) - 1, Math.floor(vr.y1 / size));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) out.push(chunkRect(this.world, level, cx, cy));
    return out;
  }

  private bake(ch: ChunkRect): Entry {
    const cvs = bakeChunk(this.world, ch);
    const px = cvs.width * cvs.height;
    const e: Entry = { ch, cvs, used: this.frame, px };
    this.cache.set(this.key(ch.level, ch.cx, ch.cy), e);
    this.pixels += px;
    return e;
  }

  private blit(ctx: CanvasRenderingContext2D, cam: Camera, e: Entry) {
    const [a, b, c, d, ee, f] = cam.groundMatrix();
    const r = LEVELS[e.ch.level].r;
    const ox = e.ch.x0 - PAD / r;
    const oy = e.ch.y0 - PAD / r;
    ctx.setTransform(a / r, b / r, c / r, d / r, a * ox + c * oy + ee, b * ox + d * oy + f);
    ctx.drawImage(e.cvs, 0, 0);
  }

  /** Mảnh chưa có: dùng mảnh mức thấp hơn đã có sẵn (ảnh toàn cảnh đã vẽ rồi). */
  private drawFallback(ctx: CanvasRenderingContext2D, cam: Camera, ch: ChunkRect) {
    for (let l = ch.level - 1; l >= 1; l--) {
      const n = LEVELS[l].cells;
      const size = n * this.world.cell;
      const cx = Math.floor((ch.x0 + 0.1) / size);
      const cy = Math.floor((ch.y0 + 0.1) / size);
      const e = this.cache.get(this.key(l, cx, cy));
      if (e) {
        e.used = this.frame;
        ctx.save();
        const [a, b, c, d, ee, f] = cam.groundMatrix();
        ctx.setTransform(a, b, c, d, ee, f);
        ctx.beginPath();
        ctx.rect(ch.x0, ch.y0, ch.size, ch.size);
        ctx.clip();
        this.blit(ctx, cam, e);
        ctx.restore();
        return;
      }
    }
  }

  private evict() {
    if (this.pixels <= this.budget) return;
    const list = [...this.cache.entries()].sort((p, q) => p[1].used - q[1].used);
    for (const [k, e] of list) {
      if (this.pixels <= this.budget * 0.8) break;
      if (e.used === this.frame) continue;
      this.cache.delete(k);
      this.pixels -= e.px;
    }
  }

  clear() {
    this.cache.clear();
    this.pixels = 0;
  }
}
