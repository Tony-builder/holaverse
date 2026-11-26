import type { BBox } from './geom';

/**
 * Chỉ mục không gian dạng lưới thùng: tìm nhanh đối tượng trong một vùng.
 * Mỗi đối tượng được bỏ vào mọi thùng mà hộp bao của nó chạm tới.
 */
export class BucketIndex<T> {
  private buckets = new Map<number, Set<string>>();
  private items = new Map<string, { item: T; box: BBox }>();
  constructor(private size = 100) {}

  private keys(b: BBox): number[] {
    const out: number[] = [];
    const s = this.size;
    const c0 = Math.floor(b.x0 / s);
    const c1 = Math.floor(b.x1 / s);
    const r0 = Math.floor(b.y0 / s);
    const r1 = Math.floor(b.y1 / s);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push((r + 1000) * 4096 + (c + 1000));
    return out;
  }

  insert(id: string, item: T, box: BBox) {
    this.remove(id);
    this.items.set(id, { item, box });
    for (const k of this.keys(box)) {
      let s = this.buckets.get(k);
      if (!s) this.buckets.set(k, (s = new Set()));
      s.add(id);
    }
  }

  remove(id: string) {
    const e = this.items.get(id);
    if (!e) return;
    for (const k of this.keys(e.box)) this.buckets.get(k)?.delete(id);
    this.items.delete(id);
  }

  clear() {
    this.buckets.clear();
    this.items.clear();
  }

  get(id: string): T | undefined {
    return this.items.get(id)?.item;
  }

  boxOf(id: string): BBox | undefined {
    return this.items.get(id)?.box;
  }

  /** Mọi đối tượng có hộp bao giao với `b`. */
  query(b: BBox, out: T[] = []): T[] {
    const seen = new Set<string>();
    for (const k of this.keys(b)) {
      const s = this.buckets.get(k);
      if (!s) continue;
      for (const id of s) {
        if (seen.has(id)) continue;
        seen.add(id);
        const e = this.items.get(id)!;
        if (e.box.x0 <= b.x1 && e.box.x1 >= b.x0 && e.box.y0 <= b.y1 && e.box.y1 >= b.y0) out.push(e.item);
      }
    }
    return out;
  }

  get size_(): number {
    return this.items.size;
  }

  values(): IterableIterator<{ item: T; box: BBox }> {
    return this.items.values();
  }
}
