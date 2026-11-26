/**
 * Phép chiếu isometric 2:1.
 *
 * Toạ độ thế giới (x đông, y nam, z cao, đơn vị mét) → toạ độ "iso" (px ở zoom 1):
 *   isoX = (x − y) · KX
 *   isoY = (x + y) · KY − z · KZ
 * Một ô 5 m ở zoom 1 là hình thoi rộng 64 px, cao 32 px.
 * Hướng bắc chỉ lên phía trên bên phải màn hình.
 */

export const CELL = 5;
export const TILE_W = 64;
/** px theo phương ngang cho 1 m theo trục x ở zoom 1. */
export const KX = TILE_W / 2 / CELL; // 6.4
/** px theo phương dọc cho 1 m theo trục x ở zoom 1. */
export const KY = KX / 2; // 3.2
/** px cho 1 m chiều cao. Hơi phóng đại so với thật cho dễ nhìn, giống game. */
export const KZ = 7.2;

export function isoX(x: number, y: number): number {
  return (x - y) * KX;
}

export function isoY(x: number, y: number, z = 0): number {
  return (x + y) * KY - z * KZ;
}

/** Từ toạ độ iso (ở mặt đất z = 0) về lại toạ độ thế giới. */
export function isoToWorld(ix: number, iy: number): [number, number] {
  const a = ix / KX; // x − y
  const b = iy / KY; // x + y
  return [(a + b) / 2, (b - a) / 2];
}
