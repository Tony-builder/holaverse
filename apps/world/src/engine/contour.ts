/**
 * Dò viền vùng ô cùng loại trên lưới, trả về các vòng khép kín theo cạnh ô.
 * Dùng để vẽ mỗi loại đất thành một hình liền, bo góc mềm như game,
 * thay vì tô từng ô vuông (bị răng cưa và lộ đường nối).
 */

/** Vòng viền: mảng phẳng [x0, y0, x1, y1, ...] theo đơn vị ô, đã bỏ điểm thẳng hàng. */
export type Loop = number[];

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/**
 * @param mask   mask[r * w + c] = 1 nếu ô thuộc vùng
 * @param w, h   kích thước mặt nạ
 * Cạnh đi theo chiều kim đồng hồ (trục y hướng xuống), phần trong ở bên phải.
 */
export function traceLoops(mask: Uint8Array, w: number, h: number): Loop[] {
  const W1 = w + 1;
  // Mỗi đỉnh lưới có tối đa 2 cạnh đi ra; lưu hướng (0..3) + 1, 0 = không có.
  const out1 = new Uint8Array(W1 * (h + 1));
  const out2 = new Uint8Array(W1 * (h + 1));
  const add = (x: number, y: number, d: number) => {
    const k = y * W1 + x;
    if (!out1[k]) out1[k] = d + 1;
    else out2[k] = d + 1;
  };
  const at = (c: number, r: number) => (c >= 0 && r >= 0 && c < w && r < h ? mask[r * w + c] : 0);
  let edges = 0;
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (!mask[r * w + c]) continue;
      if (!at(c, r - 1)) { add(c, r, 0); edges++; } // cạnh trên: đi sang đông
      if (!at(c + 1, r)) { add(c + 1, r, 1); edges++; } // cạnh phải: đi xuống nam
      if (!at(c, r + 1)) { add(c + 1, r + 1, 2); edges++; } // cạnh dưới: đi sang tây
      if (!at(c - 1, r)) { add(c, r + 1, 3); edges++; } // cạnh trái: đi lên bắc
    }
  }
  const loops: Loop[] = [];
  const take = (k: number, prefer: number): number => {
    // Chọn cạnh ra; ở điểm yên ngựa ưu tiên rẽ phải để tách hai ô chéo nhau.
    const a = out1[k] - 1;
    const b = out2[k] - 1;
    let d: number;
    if (b < 0) d = a;
    else if (a < 0) d = b;
    else {
      const right = (prefer + 1) & 3;
      d = a === right ? a : b === right ? b : a;
    }
    if (d < 0) return -1;
    if (out1[k] - 1 === d) {
      out1[k] = out2[k];
      out2[k] = 0;
    } else out2[k] = 0;
    return d;
  };
  for (let k0 = 0; k0 < out1.length; k0++) {
    while (out1[k0]) {
      let x = k0 % W1;
      let y = (k0 - x) / W1;
      const d0 = take(k0, 0);
      let d = d0;
      const pts: number[] = [x, y];
      for (let guard = 0; guard <= edges; guard++) {
        x += DX[d];
        y += DY[d];
        const k = y * W1 + x;
        if (k === k0 && (!out1[k] || ((d + 1) & 3) === d0)) break;
        const nd = take(k, d);
        if (nd < 0) break;
        if (nd !== d) pts.push(x, y);
        d = nd;
      }
      loops.push(dedupe(pts));
    }
  }
  return loops.filter((l) => l.length >= 6);
}

/** Bỏ điểm trùng và điểm thẳng hàng. */
function dedupe(p: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 2) {
    const n = out.length;
    if (n >= 2 && out[n - 2] === p[i] && out[n - 1] === p[i + 1]) continue;
    out.push(p[i], p[i + 1]);
  }
  // Bỏ điểm cuối trùng điểm đầu.
  while (out.length >= 4 && out[0] === out[out.length - 2] && out[1] === out[out.length - 1]) out.length -= 2;
  // Bỏ điểm thẳng hàng.
  const res: number[] = [];
  const n = out.length / 2;
  for (let i = 0; i < n; i++) {
    const px = out[((i - 1 + n) % n) * 2];
    const py = out[((i - 1 + n) % n) * 2 + 1];
    const x = out[i * 2];
    const y = out[i * 2 + 1];
    const nx = out[((i + 1) % n) * 2];
    const ny = out[((i + 1) % n) * 2 + 1];
    if ((x - px) * (ny - y) - (y - py) * (nx - x) === 0) continue;
    res.push(x, y);
  }
  return res;
}

/**
 * Thêm vòng vào path với góc bo tròn bán kính `r` (cùng đơn vị với toạ độ sau khi nhân `scale`).
 * ox, oy: dịch gốc; scale: đổi đơn vị ô → px.
 */
export function addRoundedLoop(path: Path2D | CanvasRenderingContext2D, loop: Loop, scale: number, ox: number, oy: number, r: number): void {
  const n = loop.length / 2;
  if (n < 3) return;
  const X = (i: number) => loop[((i + n) % n) * 2] * scale + ox;
  const Y = (i: number) => loop[((i + n) % n) * 2 + 1] * scale + oy;
  path.moveTo((X(0) + X(1)) / 2, (Y(0) + Y(1)) / 2);
  for (let i = 1; i <= n; i++) {
    path.arcTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2, r);
  }
  path.closePath();
}
