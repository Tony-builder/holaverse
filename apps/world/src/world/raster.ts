import type { Flat } from './geom';

/**
 * Gọi `fn(index)` cho mọi ô có tâm nằm trong đa giác (nhiều vòng, lỗ theo
 * luật chẵn lẻ).
 */
export function forEachCellInRings(cols: number, rows: number, cell: number, rings: Flat[], fn: (idx: number) => void): void {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const r of rings) {
    for (let i = 1; i < r.length; i += 2) {
      if (r[i] < y0) y0 = r[i];
      if (r[i] > y1) y1 = r[i];
    }
  }
  const r0 = Math.max(0, Math.floor(y0 / cell - 0.5));
  const r1 = Math.min(rows - 1, Math.ceil(y1 / cell - 0.5));
  const xs: number[] = [];
  for (let row = r0; row <= r1; row++) {
    const y = (row + 0.5) * cell;
    xs.length = 0;
    for (const r of rings) {
      const n = r.length;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const yi = r[i + 1];
        const yj = r[j + 1];
        if (yi > y !== yj > y) xs.push(r[i] + ((y - yi) * (r[j] - r[i])) / (yj - yi));
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    const base = row * cols;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil(xs[k] / cell - 0.5));
      const c1 = Math.min(cols - 1, Math.floor(xs[k + 1] / cell - 0.5));
      for (let col = c0; col <= c1; col++) fn(base + col);
    }
  }
}

/** Tô đa giác lên lưới; trả về số ô đã tô. */
export function fillRings(
  grid: Uint8Array,
  cols: number,
  rows: number,
  cell: number,
  rings: Flat[],
  value: number,
  canWrite?: (old: number) => boolean,
): number {
  let count = 0;
  forEachCellInRings(cols, rows, cell, rings, (idx) => {
    if (canWrite && !canWrite(grid[idx])) return;
    grid[idx] = value;
    count++;
  });
  return count;
}

/** Gọi `fn(index)` cho mọi ô nằm trong dải rộng `width` mét quanh đường gấp khúc (mỗi ô một lần). */
export function forEachCellOnPolyline(
  cols: number,
  rows: number,
  cell: number,
  p: Flat,
  width: number,
  fn: (idx: number) => void,
): void {
  const half = width / 2;
  const seen = new Set<number>();
  const reach = half * half + (cell * cell) / 8;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i];
    const ay = p[i + 1];
    const bx = p[i + 2];
    const by = p[i + 3];
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - half) / cell));
    const c1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + half) / cell));
    const r0 = Math.max(0, Math.floor((Math.min(ay, by) - half) / cell));
    const r1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + half) / cell));
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy || 1;
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const px = (col + 0.5) * cell;
        const py = (row + 0.5) * cell;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        const qx = ax + t * dx - px;
        const qy = ay + t * dy - py;
        if (qx * qx + qy * qy <= reach) {
          const idx = row * cols + col;
          if (!seen.has(idx)) {
            seen.add(idx);
            fn(idx);
          }
        }
      }
    }
  }
}

/** Tô một dải quanh đường gấp khúc (ví dụ sông) bề rộng `width` mét. */
export function strokePolyline(grid: Uint8Array, cols: number, rows: number, cell: number, p: Flat, width: number, value: number): void {
  forEachCellOnPolyline(cols, rows, cell, p, width, (idx) => {
    grid[idx] = value;
  });
}
