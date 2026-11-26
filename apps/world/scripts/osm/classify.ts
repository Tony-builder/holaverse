/**
 * Quy tắc đổi thẻ OpenStreetMap sang dữ liệu HolaVerse.
 * Muốn đổi cách phân loại (ví dụ coi landuse=farmland là ruộng lúa) thì sửa ở đây
 * rồi chạy lại `npm run osm:build`.
 */
import type { BuildingType, RoadClass } from '../../src/world/types';
import { K } from '../../src/world/kinds';

export type Tags = Record<string, string>;

export interface AreaRule {
  kind: number;
  /** Lớp tô: 0 nền lớn, 1 chi tiết, 2 nước. Lớp cao tô sau, đè lớp thấp. */
  layer: 0 | 1 | 2;
}

export function classifyArea(t: Tags): AreaRule | null {
  if (t.area === 'no') return null;
  const lu = t.landuse;
  const nat = t.natural;
  const lei = t.leisure;
  const am = t.amenity;

  if (nat === 'water' || lu === 'reservoir' || lu === 'basin' || t.waterway === 'riverbank' || t.water || lu === 'aquaculture')
    return { kind: K.water, layer: 2 };
  if (nat === 'wetland') return { kind: K.wetland, layer: 2 };

  if (lei === 'pitch' || lei === 'track' || lei === 'stadium' || lei === 'sports_centre' || lei === 'golf_course')
    return { kind: lei === 'golf_course' ? K.park : K.sport, layer: 1 };
  if (am === 'parking' || lu === 'garages') return { kind: K.parking, layer: 1 };
  if (t.highway === 'pedestrian' || t.place === 'square' || t['area:highway']) return { kind: K.plaza, layer: 1 };
  if (lei === 'park' || lei === 'garden' || lei === 'playground' || lu === 'recreation_ground' || lu === 'village_green')
    return { kind: K.park, layer: 1 };

  if (am === 'university' || am === 'college' || am === 'school' || am === 'kindergarten' || lu === 'education')
    return { kind: K.campus, layer: 0 };
  if (am === 'grave_yard' || lu === 'cemetery') return { kind: K.cemetery, layer: 0 };
  if (lu === 'military' || t.military) return { kind: K.restricted, layer: 0 };
  if (lu === 'industrial' || lu === 'railway' || lu === 'depot' || lu === 'port') return { kind: K.industrial, layer: 0 };
  if (lu === 'commercial' || lu === 'retail' || am === 'marketplace') return { kind: K.commercial, layer: 0 };
  if (lu === 'residential' || lu === 'farmyard' || t.place === 'neighbourhood') return { kind: K.residential, layer: 0 };
  if (lu === 'construction' || lu === 'brownfield' || lu === 'greenfield' || lu === 'quarry' || lu === 'landfill' || nat === 'bare_rock' || nat === 'sand')
    return { kind: K.bare, layer: 0 };
  if (lu === 'forest' || nat === 'wood') return { kind: K.forest, layer: 0 };
  if (lu === 'orchard' || lu === 'plant_nursery' || lu === 'vineyard') return { kind: K.orchard, layer: 0 };
  if (nat === 'scrub' || nat === 'heath') return { kind: K.scrub, layer: 0 };
  if (lu === 'farmland') {
    const crop = (t.crop || t.produce || '').toLowerCase();
    if (crop.includes('rice') || crop.includes('paddy')) return { kind: K.paddy, layer: 0 };
    return { kind: K.paddy, layer: 0 };
  }
  if (lu === 'paddy' || lu === 'rice_field') return { kind: K.paddy, layer: 0 };
  if (lu === 'meadow' || lu === 'grass' || nat === 'grassland' || lu === 'allotments') return { kind: K.grass, layer: 0 };
  if (am === 'hospital' || am === 'clinic' || am === 'townhall' || am === 'police' || am === 'community_centre')
    return { kind: K.commercial, layer: 0 };
  return null;
}

export interface RoadRule {
  c: RoadClass;
  w: number;
}

const ROAD: Record<string, [RoadClass, number, number]> = {
  // [cấp, rộng khi 2 chiều, rộng khi 1 chiều (một nửa đường đôi)]
  motorway: ['motorway', 22, 11.5],
  motorway_link: ['motorway', 7, 6],
  trunk: ['trunk', 18, 11],
  trunk_link: ['trunk', 7, 6],
  primary: ['primary', 12, 8],
  primary_link: ['primary', 6.5, 5.5],
  secondary: ['secondary', 9.5, 7],
  secondary_link: ['secondary', 6, 5],
  tertiary: ['tertiary', 7.5, 6],
  tertiary_link: ['tertiary', 5.5, 5],
  residential: ['residential', 5.5, 4.5],
  living_street: ['residential', 5, 4],
  unclassified: ['unclassified', 5.5, 4.5],
  road: ['unclassified', 5.5, 4.5],
  service: ['service', 4, 3.5],
  track: ['track', 3.2, 3],
  pedestrian: ['footway', 4, 4],
  footway: ['footway', 2, 2],
  path: ['path', 1.8, 1.8],
  cycleway: ['path', 2, 2],
  bridleway: ['path', 1.8, 1.8],
  steps: ['steps', 2, 2],
};

export function classifyRoad(t: Tags): (RoadRule & { o?: 1; b?: 1 | -1; u?: 1 }) | null {
  const h = t.highway;
  if (!h || t.area === 'yes') return null;
  const r = ROAD[h];
  if (!r) return null;
  const oneway = t.oneway === 'yes' || t.oneway === '1' || t.oneway === '-1';
  let w = oneway ? r[2] : r[1];
  const lanes = parseFloat(t.lanes);
  if (lanes > 0 && lanes < 12) w = Math.max(w * 0.6, lanes * 3.3 + (oneway ? 0.5 : 1));
  const tw = parseFloat(t.width);
  if (tw > 0.8 && tw < 60) w = tw;
  if (t.service === 'driveway' || t.service === 'parking_aisle') w = Math.min(w, 3.5);
  const s = (t.surface || '').toLowerCase();
  const unpaved = r[0] === 'track' || /unpaved|dirt|gravel|ground|compacted|sand|earth|mud|grass/.test(s);
  const out: RoadRule & { o?: 1; b?: 1 | -1; u?: 1 } = { c: r[0], w: Math.round(w * 10) / 10 };
  if (oneway) out.o = 1;
  if (t.bridge && t.bridge !== 'no') out.b = 1;
  else if (t.tunnel && t.tunnel !== 'no') out.b = -1;
  if (unpaved) out.u = 1;
  return out;
}

export function classifyWaterway(t: Tags): { c: string; w: number } | null {
  const ww = t.waterway;
  if (!ww) return null;
  const base: Record<string, number> = { river: 22, canal: 8, stream: 3.5, drain: 2.5, ditch: 2 };
  if (!(ww in base)) return null;
  let w = base[ww];
  const tw = parseFloat(t.width);
  if (tw > 0.5 && tw < 200) w = tw;
  return { c: ww, w };
}

const BUILDING_TYPE: Record<string, BuildingType> = {
  house: 'house', detached: 'house', residential: 'house', semidetached_house: 'house', terrace: 'house', bungalow: 'house',
  apartments: 'apartments', dormitory: 'dormitory',
  school: 'school', kindergarten: 'school', university: 'university', college: 'university',
  office: 'office', commercial: 'commercial', retail: 'retail', supermarket: 'retail', kiosk: 'retail',
  industrial: 'industrial', factory: 'industrial', manufacture: 'industrial',
  warehouse: 'warehouse', hangar: 'warehouse', storage_tank: 'warehouse',
  church: 'religious', temple: 'religious', pagoda: 'religious', shrine: 'religious', mosque: 'religious', chapel: 'religious', religious: 'religious', cathedral: 'religious',
  public: 'public', civic: 'public', government: 'public', townhall: 'public', train_station: 'public', transportation: 'public', fire_station: 'public',
  hospital: 'hospital', hotel: 'hotel',
  shed: 'shed', garage: 'shed', garages: 'shed', hut: 'shed', cabin: 'shed', roof: 'shed', carport: 'shed', greenhouse: 'shed',
  farm_auxiliary: 'shed', barn: 'shed', stable: 'shed', cowshed: 'shed', sty: 'shed', toilets: 'shed',
};

export function classifyBuilding(t: Tags, footprintArea: number): { t: BuildingType; l: number; h: number } {
  let type: BuildingType = BUILDING_TYPE[t.building] ?? 'other';
  const am = t.amenity;
  if (type === 'other') {
    if (am === 'university' || am === 'college') type = 'university';
    else if (am === 'school' || am === 'kindergarten') type = 'school';
    else if (am === 'hospital' || am === 'clinic') type = 'hospital';
    else if (am === 'place_of_worship') type = 'religious';
    else if (t.shop) type = 'retail';
    else if (am === 'restaurant' || am === 'cafe' || am === 'fast_food') type = 'commercial';
  }
  if (type === 'house' && footprintArea > 450) type = 'apartments';

  const levels = parseFloat(t['building:levels']);
  const height = parseFloat(t.height);
  let l: number;
  if (levels > 0 && levels < 80) l = Math.round(levels);
  else if (height > 0) l = Math.max(1, Math.round(height / 3.3));
  else {
    const byType: Partial<Record<BuildingType, number>> = {
      house: footprintArea < 60 ? 2 : 3, apartments: 6, dormitory: 6, school: 3, university: 5, office: 5,
      commercial: 2, retail: 1, industrial: 1, warehouse: 1, religious: 1, public: 2, hospital: 4, hotel: 6, shed: 1,
    };
    l = byType[type] ?? (footprintArea < 80 ? 2 : footprintArea < 400 ? 3 : 4);
  }
  let h = height > 0 && height < 300 ? height : l * 3.3 + (type === 'industrial' || type === 'warehouse' ? 4.5 : 1);
  if (type === 'shed') h = Math.min(h, 3.2);
  return { t: type, l, h: Math.round(h * 10) / 10 };
}

export function poiGroup(t: Tags): string | null {
  const am = t.amenity;
  if (am) {
    if (/^(restaurant|cafe|fast_food|food_court|bar|pub|ice_cream|biergarten)$/.test(am)) return 'food';
    if (/^(school|kindergarten|college|university|library|training)$/.test(am)) return 'school';
    if (/^(hospital|clinic|pharmacy|doctors|dentist)$/.test(am)) return 'health';
    if (/^(bank|atm|bureau_de_change)$/.test(am)) return 'money';
    if (am === 'fuel') return 'fuel';
    if (am === 'place_of_worship') return 'worship';
    if (/^(townhall|police|post_office|community_centre|courthouse|fire_station)$/.test(am)) return 'gov';
    if (am === 'marketplace') return 'shop';
    if (/^(parking|bicycle_parking|motorcycle_parking|toilets|waste_basket|bench|waste_disposal|recycling|shelter|vending_machine|drinking_water)$/.test(am)) return null;
    return 'other';
  }
  if (t.shop) return 'shop';
  if (t.tourism) return /^(hotel|guest_house|hostel|motel|apartment)$/.test(t.tourism) ? 'lodging' : 'other';
  if (t.office) return 'office';
  if (t.craft) return 'other';
  return null;
}
