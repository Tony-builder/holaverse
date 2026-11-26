/**
 * Cắt vùng Hòa Lạc từ file .osm.pbf (ví dụ vietnam-latest.osm.pbf của Geofabrik)
 * thành JSON giống định dạng Overpass, không cần máy chủ Overpass.
 *
 *   1. Tải https://download.geofabrik.de/asia/vietnam-latest.osm.pbf (~330 MB)
 *   2. npm run osm:pbf -w @holaverse/world -- duong/dan/vietnam-latest.osm.pbf
 *   3. npm run osm:build -w @holaverse/world
 *
 * Ghi data/osm/hoalac-osm-pbf.json (đường, nước, đất, toà nhà, địa điểm).
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { HOALAC } from './region';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../../data/osm');
const file = process.argv.slice(2).find((a) => a.endsWith('.pbf'));
if (!file) {
  console.error('Cần đường dẫn file .osm.pbf');
  process.exit(1);
}

const [S, W, N, E] = HOALAC.bbox;
const M = 0.004; // nới thêm ~400 m để đa giác cắt mép vẫn đủ điểm
const inArea = (lat: number, lon: number) => lat >= S - M && lat <= N + M && lon >= W - M && lon <= E + M;
const WANT = ['highway', 'waterway', 'natural', 'landuse', 'leisure', 'amenity', 'railway', 'aeroway', 'man_made', 'place', 'tourism', 'building', 'building:part', 'shop', 'office', 'craft'];

/** Đọc varint, zigzag từ protobuf (đủ cho số tới 2^53). */
class Reader {
  p = 0;
  constructor(readonly b: Uint8Array, readonly e = b.length) {}
  v(): number {
    let r = 0;
    let s = 1;
    let x: number;
    do {
      x = this.b[this.p++];
      r += (x & 0x7f) * s;
      s *= 128;
    } while (x & 0x80);
    return r;
  }
  sv(): number {
    const v = this.v();
    return v % 2 === 0 ? v / 2 : -(v + 1) / 2;
  }
  bytes(): Uint8Array {
    const l = this.v();
    const s = this.b.subarray(this.p, this.p + l);
    this.p += l;
    return s;
  }
  skip(wt: number) {
    if (wt === 0) this.v();
    else if (wt === 1) this.p += 8;
    else if (wt === 2) {
      // Phải đọc độ dài trước rồi mới cộng (this.p += this.v() cộng vào giá trị cũ).
      const l = this.v();
      this.p += l;
    }
    else if (wt === 5) this.p += 4;
  }
}
const packed = (b: Uint8Array) => {
  const r = new Reader(b);
  const out: number[] = [];
  while (r.p < r.e) out.push(r.v());
  return out;
};
const td = new TextDecoder();

type LatLon = { lat: number; lon: number };
const coords = new Map<number, [number, number]>();
const outNodes: unknown[] = [];
const wayGeom = new Map<number, (LatLon | null)[]>();
const outWays: { type: 'way'; id: number; tags?: Record<string, string>; geometry: (LatLon | null)[] }[] = [];
const outRels: unknown[] = [];

const buf = readFileSync(file);
let pos = 0;
let blocks = 0;
console.log(`Đọc ${file} (${(buf.length / 1e6).toFixed(0)} MB)…`);
while (pos < buf.length) {
  const hl = buf.readUInt32BE(pos);
  pos += 4;
  const hr = new Reader(buf.subarray(pos, pos + hl));
  pos += hl;
  let type = '';
  let size = 0;
  while (hr.p < hr.e) {
    const k = hr.v();
    if (k >> 3 === 1) type = td.decode(hr.bytes());
    else if (k >> 3 === 3) size = hr.v();
    else hr.skip(k & 7);
  }
  const blob = buf.subarray(pos, pos + size);
  pos += size;
  if (type !== 'OSMData') continue;
  if (++blocks % 1000 === 0) console.log(`  khối ${blocks}, ${((pos / buf.length) * 100).toFixed(0)}%`);
  const br = new Reader(blob);
  let data: Uint8Array | null = null;
  while (br.p < br.e) {
    const k = br.v();
    if (k >> 3 === 1) data = br.bytes();
    else if (k >> 3 === 3) data = inflateSync(br.bytes());
    else br.skip(k & 7);
  }
  if (!data) continue;
  const pr = new Reader(data);
  let stRaw: Uint8Array | null = null;
  const groups: Uint8Array[] = [];
  let gran = 100;
  let latOff = 0;
  let lonOff = 0;
  while (pr.p < pr.e) {
    const k = pr.v();
    const f = k >> 3;
    if (f === 1) stRaw = pr.bytes();
    else if (f === 2) groups.push(pr.bytes());
    else if (f === 17) gran = pr.v();
    else if (f === 19) latOff = pr.v();
    else if (f === 20) lonOff = pr.v();
    else pr.skip(k & 7);
  }
  let strings: string[] | null = null;
  const S_ = () => {
    if (strings) return strings;
    strings = [];
    const st = new Reader(stRaw!);
    while (st.p < st.e) {
      const k = st.v();
      if (k >> 3 === 1) strings.push(td.decode(st.bytes()));
      else st.skip(k & 7);
    }
    return strings;
  };
  const tagsOf = (ks: number[], vs: number[]) => {
    const s = S_();
    const t: Record<string, string> = {};
    for (let i = 0; i < ks.length; i++) t[s[ks[i]]] = s[vs[i]];
    return t;
  };
  const wanted = (t: Record<string, string>) => WANT.some((k) => k in t);
  for (const g of groups) {
    const gr = new Reader(g);
    while (gr.p < gr.e) {
      const k = gr.v();
      const f = k >> 3;
      if (f === 2) {
        const dr = new Reader(gr.bytes());
        let ids: Uint8Array | null = null;
        let lats: Uint8Array | null = null;
        let lons: Uint8Array | null = null;
        let kv: Uint8Array | null = null;
        while (dr.p < dr.e) {
          const kk = dr.v();
          const ff = kk >> 3;
          if (ff === 1) ids = dr.bytes();
          else if (ff === 8) lats = dr.bytes();
          else if (ff === 9) lons = dr.bytes();
          else if (ff === 10) kv = dr.bytes();
          else dr.skip(kk & 7);
        }
        const ri = new Reader(ids!);
        const rla = new Reader(lats!);
        const rlo = new Reader(lons!);
        const kvs = kv ? packed(kv) : [];
        let ki = 0;
        let id = 0;
        let la = 0;
        let lo = 0;
        while (ri.p < ri.e) {
          id += ri.sv();
          la += rla.sv();
          lo += rlo.sv();
          const lat = 1e-9 * (latOff + gran * la);
          const lon = 1e-9 * (lonOff + gran * lo);
          // Thẻ của nút dày đặc: các cặp khoá/giá trị, kết thúc bằng 0.
          const ks: number[] = [];
          const vs: number[] = [];
          while (ki < kvs.length && kvs[ki] !== 0) {
            ks.push(kvs[ki++]);
            vs.push(kvs[ki++]);
          }
          ki++;
          if (!inArea(lat, lon)) continue;
          coords.set(id, [lat, lon]);
          if (ks.length) {
            const t = tagsOf(ks, vs);
            if (t.name && wanted(t)) outNodes.push({ type: 'node', id, lat, lon, tags: t });
          }
        }
      } else if (f === 3) {
        const wr = new Reader(gr.bytes());
        let id = 0;
        let keys: Uint8Array | null = null;
        let vals: Uint8Array | null = null;
        let refs: Uint8Array | null = null;
        while (wr.p < wr.e) {
          const kk = wr.v();
          const ff = kk >> 3;
          if (ff === 1) id = wr.v();
          else if (ff === 2) keys = wr.bytes();
          else if (ff === 3) vals = wr.bytes();
          else if (ff === 8) refs = wr.bytes();
          else wr.skip(kk & 7);
        }
        if (!refs) continue;
        const rr = new Reader(refs);
        let ref = 0;
        const geom: (LatLon | null)[] = [];
        let hit = false;
        while (rr.p < rr.e) {
          ref += rr.sv();
          const c = coords.get(ref);
          if (c) hit = true;
          geom.push(c ? { lat: c[0], lon: c[1] } : null);
        }
        if (!hit) continue;
        wayGeom.set(id, geom);
        if (!keys) continue;
        const t = tagsOf(packed(keys), packed(vals!));
        if (wanted(t)) outWays.push({ type: 'way', id, tags: t, geometry: geom });
      } else if (f === 4) {
        const rr = new Reader(gr.bytes());
        let id = 0;
        let keys: Uint8Array | null = null;
        let vals: Uint8Array | null = null;
        let roles: Uint8Array | null = null;
        let mems: Uint8Array | null = null;
        let types: Uint8Array | null = null;
        while (rr.p < rr.e) {
          const kk = rr.v();
          const ff = kk >> 3;
          if (ff === 1) id = rr.v();
          else if (ff === 2) keys = rr.bytes();
          else if (ff === 3) vals = rr.bytes();
          else if (ff === 8) roles = rr.bytes();
          else if (ff === 9) mems = rr.bytes();
          else if (ff === 10) types = rr.bytes();
          else rr.skip(kk & 7);
        }
        if (!keys || !mems) continue;
        const t = tagsOf(packed(keys), packed(vals!));
        if (t.type !== 'multipolygon' || !wanted(t)) continue;
        const ty = packed(types!);
        const ro = packed(roles!);
        const mr = new Reader(mems);
        let mid = 0;
        const members: unknown[] = [];
        for (let i = 0; i < ty.length; i++) {
          mid += mr.sv();
          if (ty[i] !== 1) continue;
          const g2 = wayGeom.get(mid);
          if (g2) members.push({ type: 'way', ref: mid, role: S_()[ro[i]], geometry: g2 });
        }
        if (members.length) outRels.push({ type: 'relation', id, tags: t, members });
      } else gr.skip(k & 7);
    }
  }
}

mkdirSync(outDir, { recursive: true });
const out = join(outDir, 'hoalac-osm-pbf.json');
writeFileSync(out, JSON.stringify({ version: 0.6, generator: 'holaverse pbf', osm3s: { timestamp_osm_base: new Date().toISOString() }, elements: [...outNodes, ...outWays, ...outRels] }));
console.log(`Xong: ${outNodes.length} nút, ${outWays.length} way, ${outRels.length} quan hệ → ${out}`);
console.log('Nhớ xoá các file Overpass cũ trong data/osm/ nếu muốn chỉ dùng dữ liệu này, rồi chạy npm run osm:build');
