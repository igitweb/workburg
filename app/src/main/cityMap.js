// The city's layout: roads, decoration, the town hall and building plots.
// The user builds it SimCity-style; this module keeps it consistent.
// Tiles are "x,y" keys on an open grid (coordinates may go negative).

export const DECOR_TYPES = ['tree', 'pine', 'bush', 'park', 'plaza', 'fountain', 'flowers', 'bench', 'lamp', 'statue', 'pond', 'parking'];

const key = (x, y) => `${x},${y}`;
const NEIGHBORS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// Layout for a new city, and for cities made before the builder existed:
// the same ring of streets around the town hall that phases 1 and 2 drew.
export function defaultMap() {
  const roads = [];
  const decor = [];
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      if ((x === 4 || x === 6 || y === 4 || y === 6) && !(x === 5 && y === 5)) roads.push(key(x, y));
    }
  }
  const roadSet = new Set(roads);
  const oldPlots = new Set(['2,8', '8,2', '8,8', '1,5', '9,5', '5,9', '2,2', '5,1', '1,9', '9,1', '9,9', '1,1']);
  for (let y = 0; y < 11; y++) {
    for (let x = 0; x < 11; x++) {
      const k = key(x, y);
      if (roadSet.has(k) || oldPlots.has(k) || (x === 5 && y === 5)) continue;
      if ((x * 7 + y * 3) % 5 === 0) decor.push({ type: 'tree', x, y });
    }
  }
  return { hall: { x: 5, y: 5 }, roads, decor };
}

export function ensureMap(city) {
  city.map ??= defaultMap();
  city.map.roads ??= [];
  city.map.decor ??= [];
  city.map.hall ??= { x: 5, y: 5 };
  city.settings ??= {};
  city.settings.skin ??= 'cozy';
  city.archived ??= [];
  return city.map;
}

// What stands on a tile: 'hall', 'building', 'road', 'decor' or null.
export function occupant(city, x, y) {
  const map = ensureMap(city);
  if (map.hall.x === x && map.hall.y === y) return { kind: 'hall' };
  const building = city.buildings.find((b) => b.tile.x === x && b.tile.y === y);
  if (building) return { kind: 'building', building };
  if (map.roads.includes(key(x, y))) return { kind: 'road' };
  const decor = map.decor.find((d) => d.x === x && d.y === y);
  if (decor) return { kind: 'decor', decor };
  return null;
}

export function touchesRoad(city, x, y) {
  const roads = new Set(ensureMap(city).roads);
  return NEIGHBORS.some(([dx, dy]) => roads.has(key(x + dx, y + dy)));
}

// A building can go on an empty tile next to a street.
export function canPlaceBuilding(city, x, y, { ignoreBuildingId } = {}) {
  const here = occupant(city, x, y);
  if (here && !(here.kind === 'building' && here.building.id === ignoreBuildingId)) return { ok: false, reason: 'Ese terreno ya está ocupado.' };
  if (!touchesRoad(city, x, y)) return { ok: false, reason: 'Un edificio necesita una calle al lado.' };
  return { ok: true };
}

// Free plots next to a street, nearest to the town hall first.
export function freePlots(city) {
  const map = ensureMap(city);
  const seen = new Set();
  const plots = [];
  for (const road of map.roads) {
    const [rx, ry] = road.split(',').map(Number);
    for (const [dx, dy] of NEIGHBORS) {
      const x = rx + dx;
      const y = ry + dy;
      const k = key(x, y);
      if (seen.has(k)) continue;
      seen.add(k);
      if (!occupant(city, x, y)) plots.push({ x, y });
    }
  }
  // Right next to the town hall the labels would overlap: those plots go last.
  const raw = (p) => Math.abs(p.x - map.hall.x) + Math.abs(p.y - map.hall.y);
  const distance = (p) => (raw(p) < 3 ? 100 + raw(p) : raw(p));
  // Ties go to plots in front of the hall (drawn later, never hidden behind it).
  return plots.sort((a, b) => distance(a) - distance(b) || b.x + b.y - (a.x + a.y) || a.x - b.x);
}

// Edits made in build mode. Each returns { ok } or { ok: false, reason }.
export function applyMapEdit(city, edit) {
  const map = ensureMap(city);
  switch (edit.op) {
    case 'road': {
      let added = 0;
      for (const { x, y } of edit.tiles ?? []) {
        if (occupant(city, x, y)) continue;
        map.roads.push(key(x, y));
        added += 1;
      }
      return added ? { ok: true } : { ok: false, reason: 'Ahí ya hay algo construido.' };
    }
    case 'decor': {
      if (!DECOR_TYPES.includes(edit.type)) return { ok: false, reason: 'Decoración desconocida.' };
      if (occupant(city, edit.x, edit.y)) return { ok: false, reason: 'Ese terreno ya está ocupado.' };
      map.decor.push({ type: edit.type, x: edit.x, y: edit.y });
      return { ok: true };
    }
    case 'clear': {
      const here = occupant(city, edit.x, edit.y);
      if (!here) return { ok: false, reason: 'Ahí no hay nada que quitar.' };
      if (here.kind === 'road') {
        map.roads = map.roads.filter((r) => r !== key(edit.x, edit.y));
        return { ok: true };
      }
      if (here.kind === 'decor') {
        map.decor = map.decor.filter((d) => d !== here.decor);
        return { ok: true };
      }
      return { ok: false, reason: here.kind === 'hall' ? 'La alcaldía no se puede demoler; puedes moverla.' : 'Para quitar un edificio usa «Quitar de la ciudad».' };
    }
    case 'moveBuilding': {
      const building = city.buildings.find((b) => b.id === edit.buildingId);
      if (!building) return { ok: false, reason: 'Edificio desconocido.' };
      const check = canPlaceBuilding(city, edit.x, edit.y, { ignoreBuildingId: building.id });
      if (!check.ok) return check;
      building.tile = { x: edit.x, y: edit.y };
      return { ok: true };
    }
    case 'moveHall': {
      const here = occupant(city, edit.x, edit.y);
      if (here && here.kind !== 'hall') return { ok: false, reason: 'Ese terreno ya está ocupado.' };
      map.hall = { x: edit.x, y: edit.y };
      return { ok: true };
    }
    case 'archiveBuilding': {
      // The building leaves the city; its folder, offices and tasks are kept in city.archived.
      const index = city.buildings.findIndex((b) => b.id === edit.buildingId);
      if (index < 0) return { ok: false, reason: 'Edificio desconocido.' };
      const [building] = city.buildings.splice(index, 1);
      city.archived.push({ ...building, archivedAt: new Date().toISOString() });
      return { ok: true };
    }
    default:
      return { ok: false, reason: `Unknown edit ${edit.op}` };
  }
}

// Bounds of everything built, plus a margin of empty land around it.
export function mapBounds(city, margin = 1) {
  const map = ensureMap(city);
  const points = [map.hall, ...city.buildings.map((b) => b.tile), ...map.decor, ...map.roads.map((r) => {
    const [x, y] = r.split(',').map(Number);
    return { x, y };
  })];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    minX: Math.min(0, ...xs) - margin,
    minY: Math.min(0, ...ys) - margin,
    maxX: Math.max(10, ...xs) + margin,
    maxY: Math.max(10, ...ys) + margin,
  };
}
