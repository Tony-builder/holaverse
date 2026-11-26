/**
 * Đổi giữa kinh độ, vĩ độ (GPS) và toạ độ mét của bản đồ.
 *
 * Vùng Hòa Lạc chỉ khoảng 13 × 10 km nên dùng phép chiếu phẳng quanh tâm
 * (equirectangular): sai số dưới 1 m, đủ cho lưới 5 m. Vị trí GPS của shipper
 * hay quán ăn đi qua đúng hai hàm này để lên bản đồ.
 */

export interface GeoFrame {
  origin: { lat: number; lon: number };
  metersPerDegLat: number;
  metersPerDegLon: number;
}

/** Số mét trên một độ vĩ và một độ kinh tại vĩ độ `lat` (ellipsoid WGS84, gần đúng). */
export function metersPerDegree(lat: number): { lat: number; lon: number } {
  const r = (lat * Math.PI) / 180;
  return {
    lat: 111132.92 - 559.82 * Math.cos(2 * r) + 1.175 * Math.cos(4 * r),
    lon: 111412.84 * Math.cos(r) - 93.5 * Math.cos(3 * r),
  };
}

/** Tạo khung toạ độ cho hộp giới hạn (nam, tây, bắc, đông). Gốc ở góc tây bắc. */
export function frameForBBox(south: number, west: number, north: number, east: number): GeoFrame & {
  width: number;
  height: number;
} {
  const m = metersPerDegree((south + north) / 2);
  return {
    origin: { lat: north, lon: west },
    metersPerDegLat: m.lat,
    metersPerDegLon: m.lon,
    width: (east - west) * m.lon,
    height: (north - south) * m.lat,
  };
}

export function lonLatToXY(f: GeoFrame, lon: number, lat: number): [number, number] {
  return [(lon - f.origin.lon) * f.metersPerDegLon, (f.origin.lat - lat) * f.metersPerDegLat];
}

export function xyToLonLat(f: GeoFrame, x: number, y: number): [number, number] {
  return [f.origin.lon + x / f.metersPerDegLon, f.origin.lat - y / f.metersPerDegLat];
}
