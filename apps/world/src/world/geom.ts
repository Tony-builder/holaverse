/**
 * Hình học phẳng dùng chung cho pipeline OSM và app.
 * Đa giác và đường gấp khúc lưu dạng mảng phẳng [x0, y0, x1, y1, ...].
 */

export type Flat = number[];

/** Diện tích có dấu (công thức shoelace). Dương nếu điểm đi theo chiều kim đồng hồ trên màn hình (y hướng xuống). */
export function signedArea(p: Flat): number {
  let a = 0;
  const n = p.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    a += p[j] * p[i + 1] - p[i] * p[j + 1];
  }
  return a / 2;
}

export function area(p: Flat): number {
  return Math.abs(signedArea(p));
}

export function centroid(p: Flat): [number, number] {
  let cx = 0;
  let cy = 0;
  let a = 0;
  const n = p.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const f = p[j] * p[i + 1] - p[i] * p[j + 1];
    cx += (p[j] + p[i]) * f;
    cy += (p[j + 1] + p[i + 1]) * f;
    a += f;
  }
  if (Math.abs(a) < 1e-9) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i += 2) {
      sx += p[i];
      sy += p[i + 1];
    }
    return [sx / (n / 2), sy / (n / 2)];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export interface BBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function bbox(p: Flat): BBox {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i];
    const y = p[i + 1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

export function pointInPolygon(x: number, y: number, p: Flat): boolean {
  let inside = false;
  const n = p.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = p[i];
    const yi = p[i + 1];
    const xj = p[j];
    const yj = p[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Khoảng cách từ điểm tới đoạn thẳng. */
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx - px;
  const qy = ay + t * dy - py;
  return Math.sqrt(qx * qx + qy * qy);
}

export function distToPolyline(px: number, py: number, p: Flat): number {
  let d = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    d = Math.min(d, distToSegment(px, py, p[i], p[i + 1], p[i + 2], p[i + 3]));
  }
  return d;
}

/** Rút gọn đường gấp khúc (Douglas–Peucker) với sai số `tol` mét. */
export function simplify(p: Flat, tol: number): Flat {
  const n = p.length / 2;
  if (n <= 2) return p.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let maxD = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(p[i * 2], p[i * 2 + 1], p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > tol) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  const out: Flat = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
  return out;
}

/** Rút gọn một vòng khép kín, giữ ít nhất 3 đỉnh. Điểm cuối trùng điểm đầu bị bỏ. */
export function simplifyRing(p: Flat, tol: number): Flat {
  let ring = p;
  const n = ring.length;
  if (n >= 4 && ring[0] === ring[n - 2] && ring[1] === ring[n - 1]) ring = ring.slice(0, n - 2);
  if (ring.length <= 6) return ring.slice();
  // Tách vòng ở điểm xa điểm đầu nhất để Douglas–Peucker giữ hình đúng.
  let far = 0;
  let farD = -1;
  for (let i = 2; i < ring.length; i += 2) {
    const d = (ring[i] - ring[0]) ** 2 + (ring[i + 1] - ring[1]) ** 2;
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = simplify(ring.slice(0, far + 2), tol);
  const b = simplify(ring.slice(far).concat(ring.slice(0, 2)), tol);
  const out = a.concat(b.slice(2, b.length - 2));
  return out.length >= 6 ? out : ring.slice(0, 6);
}

/** Độ dài đường gấp khúc. */
export function length(p: Flat): number {
  let l = 0;
  for (let i = 0; i + 3 < p.length; i += 2) l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
  return l;
}

/** Làm tròn toạ độ về 0,1 m để file JSON gọn. */
export function round1(p: Flat): Flat {
  return p.map((v) => Math.round(v * 10) / 10);
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a.x0 <= b.x1 && a.x1 >= b.x0 && a.y0 <= b.y1 && a.y1 >= b.y0;
}
