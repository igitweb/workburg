// Room layouts: the furniture the user can move, add or remove in each room
// (decorate mode), plus its floor and wall colors. The desk with the agent,
// the board, the file cabinet, the whiteboard and the screen stay in place.
import { bookshelf, chair, lamp, plant, rug, sofa, tv, workDesk } from './furniture.js';
import { t } from '../i18n.js';

export const FURNITURE_CATALOG = [
  { id: 'plant', icon: '🪴', label: t('Planta') },
  { id: 'bigPlant', icon: '🌴', label: t('Planta grande') },
  { id: 'chair', icon: '🪑', label: t('Silla') },
  { id: 'sofa', icon: '🛋', label: t('Sofá') },
  { id: 'bookshelf', icon: '📚', label: t('Librero') },
  { id: 'lamp', icon: '💡', label: t('Lámpara') },
  { id: 'rug', icon: '🟥', label: t('Tapete') },
  { id: 'tv', icon: '📺', label: t('Tele') },
  { id: 'desk', icon: '🖥', label: t('Escritorio') },
];

let counter = 0;
export const furnitureId = () => `f${Date.now().toString(36)}${(counter++).toString(36)}`;

const DEFAULTS = {
  office: [
    { type: 'rug', x: 1.0, y: 1.6, w: 3.2, d: 2.8 },
    { type: 'plant', x: 0.55, y: 0.55 },
    { type: 'bookshelf', x: 2.9, y: 0.45 },
    { type: 'bigPlant', x: 0.6, y: 4.9 },
    { type: 'lamp', x: 5.2, y: 4.2 },
  ],
  hall: [
    { type: 'rug', x: 1.0, y: 1.6, w: 3.2, d: 2.8 },
    { type: 'plant', x: 0.55, y: 0.55 },
    { type: 'plant', x: 4.9, y: 0.6 },
    { type: 'bigPlant', x: 0.6, y: 4.9 },
    { type: 'chair', x: 1.2, y: 3.6 },
    { type: 'lamp', x: 5.2, y: 4.4 },
  ],
  meeting: [
    { type: 'rug', x: 0.6, y: 0.8, w: 4.2, d: 3.8 },
    { type: 'plant', x: 0.55, y: 0.55 },
    { type: 'plant', x: 5.1, y: 0.6 },
    { type: 'lamp', x: 0.7, y: 5.0 },
  ],
};

export function defaultLayout(kind) {
  return { floorColor: null, wallColor: null, items: (DEFAULTS[kind] ?? DEFAULTS.office).map((item, i) => ({ id: `d${i}`, ...item })) };
}

export function drawFurniture(g, item) {
  switch (item.type) {
    case 'plant':
      return plant(g, item.x, item.y, 1);
    case 'bigPlant':
      return plant(g, item.x, item.y, 1.3);
    case 'chair':
      return chair(g, item.x, item.y);
    case 'sofa':
      return sofa(g, item.x, item.y);
    case 'bookshelf':
      return bookshelf(g, item.x, item.y);
    case 'lamp':
      return lamp(g, item.x, item.y);
    case 'rug':
      return rug(g, item.x, item.y, item.w ?? 2.4, item.d ?? 2);
    case 'tv':
      return tv(g, item.x, item.y);
    case 'desk':
      return workDesk(g, item.x, item.y);
  }
}

// Where an item "stands" for picking and depth (a rug is picked by its middle).
export const anchorOf = (item) => (item.type === 'rug' ? { x: item.x + (item.w ?? 2.4) / 2, y: item.y + (item.d ?? 2) / 2 } : { x: item.x, y: item.y });
