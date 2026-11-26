/**
 * Sắp thứ tự vẽ (xa trước, gần sau) cho cây và nhà trong khung nhìn.
 *
 * Cây với cây: so theo x + y là đủ. Nhà thì to và dài nên phải so hộp bao:
 * A nằm sau B nếu A hoàn toàn ở phía tây (x) hoặc phía bắc (y) của B.
 * Chỉ so các cặp chồng nhau trên màn hình, rồi sắp topo có ưu tiên theo x + y.
 */

export interface DepthItem {
  /** Hộp bao mặt đất (mét). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Khung trên màn hình (px). */
  sx0: number;
  sy0: number;
  sx1: number;
  sy1: number;
  /** Là vật lớn (nhà) cần so kỹ. */
  big: boolean;
}

function behind(a: DepthItem, b: DepthItem): number {
  const aBack = a.x1 <= b.x0 || a.y1 <= b.y0;
  const bBack = b.x1 <= a.x0 || b.y1 <= a.y0;
  if (aBack && !bBack) return -1;
  if (bBack && !aBack) return 1;
  return a.x0 + a.x1 + a.y0 + a.y1 - (b.x0 + b.x1 + b.y0 + b.y1);
}

/** Trả về thứ tự chỉ số để vẽ. */
export function depthOrder(items: DepthItem[], bin = 128): number[] {
  const n = items.length;
  const key = new Float64Array(n);
  for (let i = 0; i < n; i++) key[i] = items[i].x0 + items[i].x1 + items[i].y0 + items[i].y1;
  const bigIdx: number[] = [];
  for (let i = 0; i < n; i++) if (items[i].big) bigIdx.push(i);
  if (!bigIdx.length) return [...key.keys()].sort((a, b) => key[a] - key[b]);

  // Lưới thùng trên màn hình để tìm cặp chồng nhau.
  const bins = new Map<number, number[]>();
  const binKeys = (it: DepthItem) => {
    const out: number[] = [];
    const c0 = Math.floor(it.sx0 / bin);
    const c1 = Math.floor(it.sx1 / bin);
    const r0 = Math.floor(it.sy0 / bin);
    const r1 = Math.floor(it.sy1 / bin);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push((r + 4096) * 8192 + c + 4096);
    return out;
  };
  for (let i = 0; i < n; i++) {
    for (const k of binKeys(items[i])) {
      let l = bins.get(k);
      if (!l) bins.set(k, (l = []));
      l.push(i);
    }
  }
  const out: number[][] = Array.from({ length: n }, () => []);
  const indeg = new Int32Array(n);
  const seen = new Set<number>();
  for (const bi of bigIdx) {
    const a = items[bi];
    for (const k of binKeys(a)) {
      for (const j of bins.get(k) ?? []) {
        if (j === bi) continue;
        const pk = bi < j ? bi * n + j : j * n + bi;
        if (seen.has(pk)) continue;
        seen.add(pk);
        const b = items[j];
        if (a.sx1 < b.sx0 || b.sx1 < a.sx0 || a.sy1 < b.sy0 || b.sy1 < a.sy0) continue;
        const c = behind(a, b);
        if (c < 0) {
          out[bi].push(j);
          indeg[j]++;
        } else {
          out[j].push(bi);
          indeg[bi]++;
        }
      }
    }
  }
  // Kahn có ưu tiên theo key (heap nhị phân).
  const heap: number[] = [];
  const push = (i: number) => {
    heap.push(i);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (key[heap[p]] <= key[heap[c]]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let p = 0;
      for (;;) {
        const l = p * 2 + 1;
        const r = l + 1;
        let m = p;
        if (l < heap.length && key[heap[l]] < key[heap[m]]) m = l;
        if (r < heap.length && key[heap[r]] < key[heap[m]]) m = r;
        if (m === p) break;
        [heap[p], heap[m]] = [heap[m], heap[p]];
        p = m;
      }
    }
    return top;
  };
  for (let i = 0; i < n; i++) if (!indeg[i]) push(i);
  const order: number[] = [];
  const done = new Uint8Array(n);
  while (order.length < n) {
    if (!heap.length) {
      // Vòng lặp (hiếm): lấy phần tử chưa vẽ có key nhỏ nhất.
      let best = -1;
      for (let i = 0; i < n; i++) if (!done[i] && (best < 0 || key[i] < key[best])) best = i;
      indeg[best] = 0;
      push(best);
    }
    const i = pop();
    if (done[i]) continue;
    done[i] = 1;
    order.push(i);
    for (const j of out[i]) if (--indeg[j] === 0 && !done[j]) push(j);
  }
  return order;
}
