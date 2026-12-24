// Visual skins. Each one is a set of drawing rules (palette, outlines,
// shading, textures, light) read by every drawing helper, so switching the
// skin redraws the whole city in another pixel-art style. The art is our own:
// the styles were inspired by references, nothing is traced from them.

import { t } from '../i18n.js';

const SKINS = {
  cozy: {
    id: 'cozy',
    label: t('Acogedor'),
    description: t('Madera cálida, acentos turquesa y contorno café.'),
    background: 0x78b6cf,
    outline: { color: 0x3b2418, width: 2 },
    shading: { left: 0.72, right: 0.88, top: 1.08 },
    softShadows: false,
    sticker: false,
    labelStyle: { fg: 0xfff4e0, bg: 0x4a2c1d },
    ground: { grassA: 0x6aa84f, grassB: 0x62a049, road: 0x7d6e60, roadEdge: 0x6a5c50, roadLine: 0xf2e3c6, plaza: 0xd9c3a0, plazaLine: 0xb89f7b },
    tree: { trunk: 0x6b4226, leaves: 0x2f7d4a, light: 0x4fa463 },
    tint: { color: 0xffb36b, amount: 0.12 },
    windows: { lit: 0xffe39b, dark: 0x2f5560 },
    hall: { wall: '#f3dfbf', roof: 0xa8432f, column: 0xd8c2a0 },
    room: {
      floorStyle: 'planks',
      floorA: 0x9a6440, floorB: 0x925d3b, floorLine: 0x6e4128,
      wallLeft: 0xf2c58f, wallRight: 0xf8d7a6, wallStripe: 0xe9b77d, stripes: 'vertical',
      trim: 0x7a4a2c, thickness: 9, baseboard: 0x6e4128,
      overlay: { color: 0xffc070, alpha: 0.06 },
    },
    furniture: { wood: '#8a5a36', darkWood: '#5c3a22', fabric: '#1f6b73', accent: '#c8553d', cushion: '#f0a33a', metal: '#4b5563', screen: 0x163c45, plant: 0x3f8f3a, plantLight: 0x63b456, pot: '#2f7f88', rugA: 0xc8553d, rugB: 0xf0a33a, paper: 0xf4ecd8 },
  },
  soft: {
    id: 'soft',
    label: t('Moderno suave'),
    description: t('Tonos apagados, luz suave y casi sin contornos.'),
    background: 0xe9e7e4,
    outline: null,
    shading: { left: 0.82, right: 0.93, top: 1.04 },
    softShadows: true,
    sticker: false,
    labelStyle: { fg: 0x3d3a38, bg: 0xf7f5f2 },
    ground: { grassA: 0x9fb38f, grassB: 0x99ad89, road: 0xa39e99, roadEdge: 0x8f8a85, roadLine: 0xf5f3ef, plaza: 0xd8d2c8, plazaLine: 0xc4bdb2 },
    tree: { trunk: 0x7d6a58, leaves: 0x6f8f5a, light: 0x8aa874 },
    tint: { color: 0xb8b2aa, amount: 0.45 },
    windows: { lit: 0xfff6e2, dark: 0x6b6f75 },
    hall: { wall: '#f1eee9', roof: 0x8f7f73, column: 0xdcd6cd },
    room: {
      floorStyle: 'boards',
      floorA: 0xd8a468, floorB: 0xd29e62, floorLine: 0xc28f57,
      wallLeft: 0xe6e1db, wallRight: 0xf3f0eb, wallStripe: 0x5d5754, stripes: 'band-top',
      trim: 0xfbfaf8, thickness: 11, baseboard: 0xd9d3cc,
      overlay: { color: 0xfff1d6, alpha: 0.1 },
      lightPatch: true,
    },
    furniture: { wood: '#c69c6d', darkWood: '#6e6259', fabric: '#c9c4bd', accent: '#a7b06a', cushion: '#e3ddd3', metal: '#5c5856', screen: 0x2a2627, plant: 0x6f8a45, plantLight: 0x93ab5c, pot: '#ebe6dd', rugA: 0x7d8458, rugB: 0x8f9668, paper: 0xfaf8f4 },
  },
  retro: {
    id: 'retro',
    label: t('Clásico retro'),
    description: t('Colores planos y claros, contorno fino, franja en la pared.'),
    background: 0xf4f7f9,
    outline: { color: 0x51606d, width: 1 },
    shading: { left: 0.8, right: 0.9, top: 1.06 },
    softShadows: false,
    sticker: false,
    labelStyle: { fg: 0xffffff, bg: 0x51606d },
    ground: { grassA: 0x8fd17a, grassB: 0x86c972, road: 0xa5aeb8, roadEdge: 0x939ca6, roadLine: 0xffffff, plaza: 0xe9dcc3, plazaLine: 0xd2c3a6 },
    tree: { trunk: 0x9a6b45, leaves: 0x55b25c, light: 0x7fd07f },
    tint: { color: 0xffffff, amount: 0.2 },
    windows: { lit: 0xd6f1ff, dark: 0x5b7c99 },
    hall: { wall: '#eef2f5', roof: 0xd9665b, column: 0xc9d3db },
    room: {
      floorStyle: 'planks',
      floorA: 0xe9c99a, floorB: 0xe2c08f, floorLine: 0xc9a46e,
      wallLeft: 0x8ea6b8, wallRight: 0x9db4c5, wallStripe: 0x7fd6cb, stripes: 'band-middle',
      trim: 0xb9c8d4, thickness: 7, baseboard: 0x7d94a5,
    },
    furniture: { wood: '#d39b5f', darkWood: '#a8743f', fabric: '#b97a56', accent: '#f08fb0', cushion: '#7fd6cb', metal: '#c9ced3', screen: 0x58616b, plant: 0x55b25c, plantLight: 0x7fd07f, pot: '#d39b5f', rugA: 0xbfe6f0, rugB: 0x9fd3e2, paper: 0xffffff },
  },
  sticker: {
    id: 'sticker',
    label: t('Sticker'),
    description: t('Cuartos recortados con borde blanco y tonos modernos.'),
    background: 0x1f7a80,
    outline: { color: 0x17181d, width: 2 },
    shading: { left: 0.75, right: 0.9, top: 1.08 },
    softShadows: false,
    sticker: true,
    labelStyle: { fg: 0x17181d, bg: 0xffffff },
    ground: { grassA: 0x4f9a7a, grassB: 0x4a9374, road: 0x3b3f4a, roadEdge: 0x30333c, roadLine: 0xf4f4f4, plaza: 0xd9d9d9, plazaLine: 0xbdbdbd },
    tree: { trunk: 0x4a3a30, leaves: 0x2e8b57, light: 0x48b07a },
    tint: { color: 0x2b2d36, amount: 0.25 },
    windows: { lit: 0xe8f6f3, dark: 0x2b2d36 },
    hall: { wall: '#f4f4f4', roof: 0x2b2d36, column: 0xdcdcdc },
    room: {
      floorStyle: 'boards',
      floorA: 0x3c414c, floorB: 0x373b45, floorLine: 0x2c3038,
      wallLeft: 0xe9e9e9, wallRight: 0xf6f6f6, wallStripe: 0xdadada, stripes: 'none',
      trim: 0xffffff, thickness: 5, baseboard: 0x2b2d36,
    },
    furniture: { wood: '#e8e8e8', darkWood: '#2b2d36', fabric: '#2fb3a8', accent: '#f2a541', cushion: '#2fb3a8', metal: '#1f2128', screen: 0x15171c, plant: 0x2e8b57, plantLight: 0x48b07a, pot: '#f4f4f4', rugA: 0x4a5160, rugB: 0x56607a, paper: 0xffffff },
  },
};

export const SKIN_LIST = Object.values(SKINS).map(({ id, label, description }) => ({ id, label, description }));

export let skin = SKINS.cozy;

export function setSkin(id) {
  skin = SKINS[id] ?? SKINS.cozy;
  return skin;
}

// Mix two 0xRRGGBB colors.
export function mix(a, b, amount) {
  const channel = (shift) => Math.round(((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

export const toNumber = (color) => (typeof color === 'number' ? color : parseInt(String(color).replace('#', ''), 16));
