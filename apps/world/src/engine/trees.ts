/**
 * Vẽ cây kiểu cartoon. Mỗi kiểu cây là một hàm vẽ quanh gốc (0, 0) = chân cây.
 * Đơn vị: u = px cho 1 m bề ngang, v = px cho 1 m chiều cao.
 */
import { TREE } from '../theme/palette';
import { TreeV, TREE_VARIANTS } from '../world/model';
import { KZ } from './iso';
import { renderSprite, scaleBucket, shade, SpriteCache, type Sprite } from './sprites';

const HU = 9; // px trên 1 m bề ngang ở zoom 1

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function trunk(ctx: CanvasRenderingContext2D, u: number, v: number, w: number, h: number) {
  ctx.fillStyle = TREE.trunk;
  ctx.fillRect(-w * u * 0.5, -h * v, w * u, h * v);
  ctx.fillStyle = TREE.trunkDark;
  ctx.fillRect(0, -h * v, w * u * 0.5, h * v);
}

function canopy(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, puffs: [number, number, number][]) {
  const line = Math.max(1, r * 0.06);
  ctx.beginPath();
  for (const [dx, dy, rr] of puffs) blob(ctx, cx + dx * r, cy + dy * r, rr * r);
  ctx.fillStyle = shade(color, 0.78);
  ctx.fill();
  ctx.lineWidth = line * 2;
  ctx.strokeStyle = TREE.outline;
  ctx.stroke();
  ctx.fill();
  // Phần sáng phía trên bên trái.
  ctx.beginPath();
  for (const [dx, dy, rr] of puffs) blob(ctx, cx + dx * r - r * 0.12, cy + dy * r - r * 0.14, rr * r * 0.78);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  for (const [dx, dy, rr] of puffs.slice(0, 2)) blob(ctx, cx + dx * r - r * 0.3, cy + dy * r - r * 0.32, rr * r * 0.32);
  ctx.fillStyle = TREE.leafLight;
  ctx.globalAlpha = 0.7;
  ctx.fill();
  ctx.globalAlpha = 1;
}

const ROUND_PUFFS: [number, number, number][] = [
  [-0.1, -0.25, 0.62], [0.38, 0.05, 0.55], [-0.42, 0.12, 0.52], [0.05, 0.3, 0.55],
];
const ACACIA_PUFFS: [number, number, number][] = [
  [0, -0.55, 0.45], [-0.35, -0.1, 0.45], [0.35, -0.05, 0.45], [0, 0.3, 0.45], [-0.15, 0.65, 0.35], [0.2, 0.6, 0.32],
];

function drawRound(ctx: CanvasRenderingContext2D, u: number, v: number, color: string) {
  trunk(ctx, u, v, 0.55, 2.6);
  canopy(ctx, 0, -4.3 * v, 2.4 * u, color, ROUND_PUFFS);
}

function drawAcacia(ctx: CanvasRenderingContext2D, u: number, v: number, color: string) {
  trunk(ctx, u, v, 0.42, 4);
  canopy(ctx, 0, -6.2 * v, 1.9 * u, color, ACACIA_PUFFS);
}

function drawFruit(ctx: CanvasRenderingContext2D, u: number, v: number, color: string) {
  trunk(ctx, u, v, 0.6, 1.8);
  canopy(ctx, 0, -3.6 * v, 2.6 * u, color, ROUND_PUFFS);
  ctx.fillStyle = '#ff8a3d';
  for (const [dx, dy] of [[-0.9, -3.4], [0.6, -4.5], [1.1, -3.2], [-0.2, -2.6], [-1.4, -4.2]]) {
    ctx.beginPath();
    ctx.arc(dx * u, dy * v, Math.max(1, 0.22 * u), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBush(ctx: CanvasRenderingContext2D, u: number, v: number, color: string) {
  canopy(ctx, 0, -0.9 * v, 1.45 * u, color, [[-0.35, 0.05, 0.6], [0.35, 0.1, 0.55], [0, -0.25, 0.6]]);
}

function drawPine(ctx: CanvasRenderingContext2D, u: number, v: number) {
  trunk(ctx, u, v, 0.45, 1.6);
  const layers = [[1.2, 2.2, 4.4], [3.0, 1.8, 3.8], [4.6, 1.35, 3.2]];
  for (const [base, half, tall] of layers) {
    const y0 = -base * v;
    ctx.beginPath();
    ctx.moveTo(-half * u, y0);
    ctx.lineTo(0, y0 - tall * v * 0.75);
    ctx.lineTo(half * u, y0);
    ctx.quadraticCurveTo(0, y0 + 0.5 * v, -half * u, y0);
    ctx.fillStyle = shade(TREE.pine, 0.82);
    ctx.fill();
    ctx.strokeStyle = TREE.outline;
    ctx.lineWidth = Math.max(1, u * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-half * u * 0.85, y0 - 0.1 * v);
    ctx.lineTo(0, y0 - tall * v * 0.72);
    ctx.lineTo(-half * u * 0.05, y0 + 0.15 * v);
    ctx.fillStyle = shade(TREE.pine, 1.18);
    ctx.fill();
  }
}

function drawPalm(ctx: CanvasRenderingContext2D, u: number, v: number) {
  const top = -6.5 * v;
  ctx.strokeStyle = '#9a7a4f';
  ctx.lineWidth = Math.max(1.5, 0.32 * u);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(0.6 * u, -3 * v, 0.2 * u, top);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(80,60,30,0.5)';
  ctx.lineWidth = Math.max(0.6, 0.06 * u);
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const x = 2 * (1 - t) * t * 0.6 * u + t * t * 0.2 * u;
    const y = 2 * (1 - t) * t * -3 * v + t * t * top;
    ctx.beginPath();
    ctx.moveTo(x - 0.16 * u, y);
    ctx.lineTo(x + 0.16 * u, y);
    ctx.stroke();
  }
  const fronds: [number, number][] = [[-2.4, 0.9], [-1.6, -0.6], [0, -1.1], [1.7, -0.5], [2.5, 1.0], [-0.9, 1.4], [1.0, 1.5]];
  for (const [fx, fy] of fronds) {
    ctx.beginPath();
    ctx.moveTo(0.2 * u, top);
    ctx.quadraticCurveTo((0.2 + fx * 0.5) * u, top + (fy - 1.2) * v * 0.7, (0.2 + fx) * u, top + fy * v * 0.7);
    ctx.quadraticCurveTo((0.2 + fx * 0.5) * u, top + (fy - 0.4) * v * 0.7, 0.2 * u, top);
    ctx.fillStyle = TREE.palm;
    ctx.fill();
    ctx.strokeStyle = TREE.outline;
    ctx.lineWidth = Math.max(0.7, u * 0.07);
    ctx.stroke();
  }
}

function drawBanana(ctx: CanvasRenderingContext2D, u: number, v: number) {
  ctx.fillStyle = '#8fbf4a';
  ctx.fillRect(-0.25 * u, -1.8 * v, 0.5 * u, 1.8 * v);
  const leaves: [number, number, number][] = [[-1.6, -2.6, -0.6], [1.6, -2.7, 0.6], [-1.0, -3.4, -0.3], [1.1, -3.5, 0.35], [0.1, -3.8, 0], [-1.9, -1.9, -0.9], [1.9, -2.0, 0.9]];
  for (const [lx, ly, rot] of leaves) {
    ctx.save();
    ctx.translate((lx * 0.5) * u, (ly * 0.55 - 0.6) * v);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.15 * u, 0.42 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7fd04a';
    ctx.fill();
    ctx.strokeStyle = TREE.outline;
    ctx.lineWidth = Math.max(0.7, u * 0.07);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-1.05 * u, 0);
    ctx.lineTo(1.05 * u, 0);
    ctx.strokeStyle = '#c8f08a';
    ctx.stroke();
    ctx.restore();
  }
}

const SIZE_BUCKETS = 5;

/** Lấy sprite cây (đã đệm) cho kiểu, kích thước và mức zoom. */
export function treeSprite(cache: SpriteCache, v: TreeV, s: number, zoomDpr: number): Sprite {
  const sb = Math.max(0, Math.min(SIZE_BUCKETS - 1, Math.round((s - 0.7) / 0.15)));
  const size = 0.7 + sb * 0.15;
  const scale = scaleBucket(zoomDpr);
  const leafIdx = (v * 7 + sb) % TREE.leaf.length;
  return cache.get(`t${v}|${sb}|${scale}`, () => {
    const u = HU * scale * size;
    const vv = KZ * scale * size;
    const w = Math.ceil(6.4 * u) + 4;
    const h = Math.ceil(9.5 * vv) + 4;
    return renderSprite(w, h, w / 2, h - 2, scale, (ctx) => {
      const color = v === TreeV.Acacia ? TREE.leaf[3] : TREE.leaf[leafIdx];
      switch (v) {
        case TreeV.Acacia:
          drawAcacia(ctx, u, vv, color);
          break;
        case TreeV.Pine:
          drawPine(ctx, u, vv);
          break;
        case TreeV.Palm:
          drawPalm(ctx, u, vv);
          break;
        case TreeV.Banana:
          drawBanana(ctx, u, vv);
          break;
        case TreeV.Bush:
          drawBush(ctx, u, vv, color);
          break;
        case TreeV.Fruit:
          drawFruit(ctx, u, vv, color);
          break;
        default:
          drawRound(ctx, u, vv, color);
      }
    });
  });
}

/** Chiều cao gần đúng (m) của từng kiểu cây, để tính khung chọn. */
export const TREE_HEIGHT = [6.8, 8.6, 7.4, 7.2, 4.4, 2.4, 6.2];
export const TREE_RADIUS = [2.4, 2.0, 2.2, 2.6, 2.0, 1.5, 2.6];
void TREE_VARIANTS;
