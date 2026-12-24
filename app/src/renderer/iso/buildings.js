// Building models for the city (catalog). Each draws on one tile in the active
// skin and returns its height, so labels and bubbles sit on top.
import { TILE_H, TILE_W, isoBox, outline, shade, windows } from './draw.js';
import { skin, toNumber } from './skins.js';
import { t } from '../i18n.js';

export const BUILDING_MODELS = [
  { id: 'tower', label: t('Torre'), icon: '🏢', description: t('Crece un piso por cada oficina.') },
  { id: 'lowrise', label: t('Oficinas bajas'), icon: '🏬', description: t('Ancho, de dos pisos, con letrero.') },
  { id: 'house', label: t('Casa'), icon: '🏠', description: t('Para proyectos personales o pequeños.') },
  { id: 'factory', label: t('Fábrica'), icon: '🏭', description: t('Techo de sierra y chimenea.') },
  { id: 'cafe', label: t('Cafetería'), icon: '☕', description: t('Toldo de rayas y mesitas.') },
  { id: 'studio', label: t('Estudio'), icon: '🎨', description: t('Caja de vidrio con terraza.') },
];

export const BUILDING_COLORS = ['#e07a5f', '#3d85c6', '#81b29a', '#9b5de5', '#f2a541', '#2ec4b6', '#ef476f', '#6d597a', '#d8cfbf', '#264653'];

const W = TILE_W * 0.86;
const H = TILE_H * 0.86;

// Face points: on the left face, t runs from the left corner to the front corner;
// on the right face, from the front corner to the right corner. z is the height.
const leftPoint = (cx, cy, t, z, w = W, h = H) => [cx - w / 2 + (w / 2) * t, cy + (h / 2) * t - z];
const rightPoint = (cx, cy, t, z, w = W, h = H) => [cx + (w / 2) * t, cy + h / 2 - (h / 2) * t - z];
const leftQuad = (cx, cy, t1, t2, z1, z2, w, h) => [...leftPoint(cx, cy, t1, z2, w, h), ...leftPoint(cx, cy, t2, z2, w, h), ...leftPoint(cx, cy, t2, z1, w, h), ...leftPoint(cx, cy, t1, z1, w, h)];
const rightQuad = (cx, cy, t1, t2, z1, z2, w, h) => [...rightPoint(cx, cy, t1, z2, w, h), ...rightPoint(cx, cy, t2, z2, w, h), ...rightPoint(cx, cy, t2, z1, w, h), ...rightPoint(cx, cy, t1, z1, w, h)];

function door(g, cx, cy, color, w = W, h = H) {
  g.poly(leftQuad(cx, cy, 0.62, 0.86, 0, 13, w, h)).fill(shade(color, 0.4));
}

// The town hall: columns, a pediment and a flag.
export function drawHall(g, sx, sy) {
  isoBox(g, sx, sy, skin.hall.wall, { height: 54, w: TILE_W * 0.92, h: TILE_H * 0.92 });
  for (let i = 0; i < 3; i++) {
    g.rect(sx - 24 + i * 9, sy - 30 + i * 4.5, 3, 26).fill(skin.hall.column);
    g.rect(sx + 6 + i * 9, sy - 21 - i * 4.5 + 9, 3, 26).fill(skin.hall.column);
  }
  outline(g.poly([sx - 30, sy - 54, sx, sy - 82, sx + 30, sy - 54, sx, sy - 40]).fill(skin.hall.roof));
  g.rect(sx - 1, sy - 104, 2, 24).fill(0x2b2b2b);
  g.poly([sx + 1, sy - 104, sx + 16, sy - 99, sx + 1, sy - 94]).fill(0xf2cc8f);
  return 104;
}

export function drawBuilding(g, model, cx, cy, colorValue, { floors = 2 } = {}) {
  const color = toNumber(colorValue);
  switch (model) {
    case 'lowrise': {
      const w = TILE_W * 0.96;
      const h = TILE_H * 0.96;
      const height = 40;
      isoBox(g, cx, cy, color, { height, w, h });
      windows(g, cx, cy, { height, floors: 2, w, h });
      // Rooftop sign.
      outline(g.poly(rightQuad(cx, cy, 0.15, 0.85, height + 2, height + 14, w, h)).fill(0xf4f1de), 1);
      g.poly(rightQuad(cx, cy, 0.22, 0.78, height + 5, height + 11, w, h)).fill(shade(color, 0.7));
      door(g, cx, cy, color, w, h);
      return height + 16;
    }
    case 'house': {
      const height = 28;
      isoBox(g, cx, cy, color, { height, w: W * 0.9, h: H * 0.9 });
      const w = W * 0.9;
      const h = H * 0.9;
      // Hip roof: two visible slopes up to a point over the center, with eaves.
      const roof = toNumber(skin.hall.roof);
      const e = 1.12;
      const L = [cx - (w / 2) * e, cy - height];
      const B = [cx, cy + (h / 2) * e - height];
      const R = [cx + (w / 2) * e, cy - height];
      const apex = [cx, cy - height - 22];
      outline(g.poly([...L, ...B, ...apex]).fill(shade(roof, 0.82)));
      outline(g.poly([...B, ...R, ...apex]).fill(roof));
      const back = rightPoint(cx, cy, 0.75, height, w, h);
      g.poly(leftQuad(cx, cy, 0.18, 0.4, 10, 20, w, h)).fill(skin.windows.lit);
      g.poly(rightQuad(cx, cy, 0.35, 0.65, 10, 20, w, h)).fill(skin.windows.lit);
      door(g, cx, cy, color, w, h);
      g.rect(back[0] - 6, back[1] - 20, 6, 14).fill(shade(color, 0.6));
      return height + 26;
    }
    case 'factory': {
      const height = 30;
      isoBox(g, cx, cy, color, { height, w: TILE_W * 0.94, h: TILE_H * 0.94 });
      const w = TILE_W * 0.94;
      const h = TILE_H * 0.94;
      // Saw-tooth roof: three teeth over the right face.
      for (let i = 0; i < 3; i++) {
        const t1 = i / 3;
        const t2 = (i + 1) / 3;
        const a = rightPoint(cx, cy, t1, height, w, h);
        const b = rightPoint(cx, cy, t2, height, w, h);
        outline(g.poly([a[0], a[1], b[0], b[1] - 12, b[0], b[1]]).fill(skin.windows.lit), 1);
      }
      // Chimney.
      const base = leftPoint(cx, cy, 0.3, height, w, h);
      isoBox(g, base[0] + 6, base[1] - 2, '#8d6e63', { w: 10, h: 5, height: 30, shadow: false });
      g.circle(base[0] + 8, base[1] - 40, 4).fill({ color: 0xdddddd, alpha: 0.8 }).circle(base[0] + 13, base[1] - 47, 5).fill({ color: 0xeeeeee, alpha: 0.6 });
      g.poly(leftQuad(cx, cy, 0.5, 0.9, 0, 18, w, h)).fill(shade(color, 0.45));
      return height + 44;
    }
    case 'cafe': {
      const height = 26;
      isoBox(g, cx, cy, color, { height, w: W * 0.92, h: H * 0.92 });
      const w = W * 0.92;
      const h = H * 0.92;
      // Striped awning over the right face.
      for (let i = 0; i < 6; i++) {
        const t1 = i / 6;
        const t2 = (i + 1) / 6;
        const a = rightPoint(cx, cy, t1, 22, w, h);
        const b = rightPoint(cx, cy, t2, 22, w, h);
        g.poly([a[0], a[1], b[0], b[1], b[0] + 3, b[1] + 7, a[0] + 3, a[1] + 7]).fill(i % 2 ? 0xffffff : 0xe63946);
      }
      g.poly(rightQuad(cx, cy, 0.15, 0.85, 4, 15, w, h)).fill(skin.windows.lit);
      door(g, cx, cy, color, w, h);
      // Little table with an umbrella in front.
      const p = rightPoint(cx, cy, 0.5, 0, w, h);
      const tx = p[0] + 10;
      const ty = p[1] + 10;
      g.rect(tx - 1, ty - 16, 2, 16).fill(0x555555);
      g.poly([tx - 9, ty - 14, tx, ty - 20, tx + 9, ty - 14]).fill(0x2a9d8f);
      g.ellipse(tx, ty - 4, 5, 2.5).fill(0xffffff);
      // Cup sign on the roof.
      const top = leftPoint(cx, cy, 1, height + 2, w, h);
      g.rect(top[0] - 5, top[1] - 10, 10, 9).fill(0xffffff).rect(top[0] + 5, top[1] - 8, 3, 4).fill(0xffffff);
      return height + 14;
    }
    case 'studio': {
      const height = 34;
      const glass = 0x9ad0ec;
      isoBox(g, cx, cy, color, { height: 6, w: W, h: H });
      isoBox(g, cx, cy - 6, glass, { height: height - 6, w: W * 0.84, h: H * 0.84, shadow: false });
      const w = W * 0.84;
      const h = H * 0.84;
      for (let i = 1; i < 4; i++) {
        g.poly(leftQuad(cx, cy - 6, i / 4 - 0.01, i / 4 + 0.01, 0, height - 6, w, h)).fill(shade(color, 0.8));
        g.poly(rightQuad(cx, cy - 6, i / 4 - 0.01, i / 4 + 0.01, 0, height - 6, w, h)).fill(shade(color, 0.8));
      }
      // Roof terrace with a plant.
      isoBox(g, cx, cy - height, color, { height: 3, w: W * 0.9, h: H * 0.9, shadow: false });
      g.circle(cx + 8, cy - height - 8, 5).fill(skin.tree.leaves).circle(cx - 10, cy - height - 6, 4).fill(skin.tree.light);
      return height + 14;
    }
    case 'tower':
    default: {
      const height = 26 + Math.max(2, Math.min(8, floors)) * 16;
      isoBox(g, cx, cy, color, { height, w: W, h: H });
      windows(g, cx, cy, { height, floors: Math.max(2, Math.min(8, floors)), w: W, h: H });
      g.poly([cx - 10, cy + 9, cx - 3, cy + 12.5, cx - 3, cy + 0.5, cx - 10, cy - 3]).fill(shade(color, 0.4));
      return height;
    }
  }
}
