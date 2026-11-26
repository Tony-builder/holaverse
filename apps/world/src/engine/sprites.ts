/**
 * Bộ đệm sprite: vẽ một lần ra canvas nhỏ, dùng lại nhiều khung hình.
 * Mỗi sprite có điểm neo (ax, ay) = vị trí chân đối tượng trong canvas.
 */
import { makeCanvas } from './ground';

export interface Sprite {
  cvs: HTMLCanvasElement;
  ax: number;
  ay: number;
  /** Mức zoom×dpr lúc vẽ; khi vẽ ra màn hình thì co giãn theo tỉ lệ zoom hiện tại / mức này. */
  scale: number;
}

export class SpriteCache {
  private map = new Map<string, { s: Sprite; used: number }>();
  private frame = 0;
  constructor(private max = 1500) {}

  tick() {
    this.frame++;
    if (this.map.size > this.max) {
      const list = [...this.map.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < list.length - this.max * 0.8; i++) this.map.delete(list[i][0]);
    }
  }

  get(key: string, make: () => Sprite): Sprite {
    let e = this.map.get(key);
    if (!e) {
      e = { s: make(), used: this.frame };
      this.map.set(key, e);
    }
    e.used = this.frame;
    return e.s;
  }

  /** Xoá các sprite có khoá bắt đầu bằng `prefix` (khi đối tượng bị sửa). */
  drop(prefix: string) {
    for (const k of this.map.keys()) if (k.startsWith(prefix)) this.map.delete(k);
  }

  clear() {
    this.map.clear();
  }
}

/** Làm tròn zoom×dpr về bậc 2^(k/4) để dùng chung sprite giữa các mức zoom gần nhau. */
export function scaleBucket(s: number): number {
  return Math.pow(2, Math.round(Math.log2(s) * 4) / 4);
}

/** Vẽ một sprite mới kích thước w×h px (đã nhân scale), neo tại (ax, ay). */
export function renderSprite(w: number, h: number, ax: number, ay: number, scale: number, draw: (ctx: CanvasRenderingContext2D) => void): Sprite {
  const cvs = makeCanvas(w, h);
  const ctx = cvs.getContext('2d')!;
  ctx.translate(ax, ay);
  draw(ctx);
  return { cvs, ax, ay, scale };
}

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

export function mix(a: string, b: string, t: number): string {
  const na = parseInt(a.slice(1), 16);
  const nb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((na >> s) & 255) * (1 - t) + ((nb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
