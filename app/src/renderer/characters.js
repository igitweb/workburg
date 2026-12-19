// Pixel characters: one pixel map shared by the Pixi scenes and the 2D
// previews of the character editor.
import { t } from './i18n.js';

export const CHARACTER_CATALOG = [
  { id: 'alex', label: 'Alex', body: { skin: '#f1c27d', hair: '#3b2a1a', hairStyle: 'short', shirt: '#3d85c6', pants: '#2b2d42' } },
  { id: 'sam', label: 'Sam', body: { skin: '#c68642', hair: '#111111', hairStyle: 'long', shirt: '#e07a5f', pants: '#3d405b' } },
  { id: 'robin', label: 'Robin', body: { skin: '#ffdbac', hair: '#d4a017', hairStyle: 'bun', shirt: '#81b29a', pants: '#264653' } },
  { id: 'kai', label: 'Kai', body: { skin: '#8d5524', hair: '#222222', hairStyle: 'cap', shirt: '#f2cc8f', pants: '#1d3557' } },
  { id: 'nova', label: 'Nova', body: { skin: '#e0ac69', hair: '#9b5de5', hairStyle: 'long', shirt: '#2ec4b6', pants: '#3a0ca3' } },
  { id: 'max', label: 'Max', body: { skin: '#ffe0bd', hair: '#b5b5b5', hairStyle: 'bald', shirt: '#6d597a', pants: '#355070' } },
];

export const HAIR_STYLES = [
  { id: 'short', label: t('Corto') },
  { id: 'long', label: t('Largo') },
  { id: 'bun', label: t('Chongo') },
  { id: 'cap', label: t('Gorra') },
  { id: 'bald', label: t('Calvo') },
  { id: 'curly', label: t('Rizado') },
  { id: 'ponytail', label: t('Coleta') },
  { id: 'mohawk', label: t('Mohicano') },
];

export const GLASSES = [
  { id: 'none', label: t('Sin lentes') },
  { id: 'round', label: t('Lentes') },
  { id: 'sun', label: t('Lentes de sol') },
];
export const FACIAL_HAIR = [
  { id: 'none', label: t('Nada') },
  { id: 'beard', label: t('Barba') },
  { id: 'mustache', label: t('Bigote') },
];
export const EXTRAS = [
  { id: 'none', label: t('Nada') },
  { id: 'headphones', label: t('Audífonos') },
  { id: 'tie', label: t('Corbata') },
  { id: 'badge', label: t('Gafete') },
];

const SKIN_TONES = ['#ffe0bd', '#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e'];
const HAIR_COLORS = ['#111111', '#3b2a1a', '#6b4226', '#b5651d', '#d4a017', '#e5e5e5', '#9b5de5', '#e07a5f', '#2ec4b6'];
const CLOTHES = ['#3d85c6', '#e07a5f', '#81b29a', '#f2cc8f', '#2ec4b6', '#6d597a', '#ef476f', '#264653', '#f4a261', '#1d3557', '#ffffff', '#2b2d42'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// A character from scratch: random tones, clothes, hair and accessories.
export function randomBody() {
  return {
    skin: pick(SKIN_TONES),
    hair: pick(HAIR_COLORS),
    hairStyle: pick(HAIR_STYLES).id,
    shirt: pick(CLOTHES),
    pants: pick(CLOTHES),
    shoes: pick(['#2b2b2b', '#6b4226', '#ffffff', '#c1121f']),
    glasses: Math.random() < 0.25 ? pick(['round', 'sun']) : 'none',
    facialHair: Math.random() < 0.2 ? pick(['beard', 'mustache']) : 'none',
    extra: Math.random() < 0.3 ? pick(['headphones', 'tie', 'badge']) : 'none',
  };
}

// 10 x 18 grid. Letters map to body colors; '.' is transparent.
const BASE = [
  '..........',
  '...HHHH...',
  '..HHHHHH..',
  '..SSSSSS..',
  '..SESSES..',
  '..SSSSSS..',
  '...SSSS...',
  '..TTTTTT..',
  '.TTTTTTTT.',
  '.STTTTTTS.',
  '.STTTTTTS.',
  '..TTTTTT..',
  '..PPPPPP..',
  '..PPPPPP..',
  '..PP..PP..',
  '..PP..PP..',
  '..KK..KK..',
  '..........',
];

const HAIR_OVERLAYS = {
  short: { 2: '..HHHHHH..', 3: '..HSSSSH..' },
  long: { 3: '.HSSSSSSH.', 4: '.HSESSESH.', 5: '.HSSSSSSH.', 6: '.HHSSSSHH.', 7: '.HTTTTTTH.' },
  bun: { 0: '....HH....', 1: '...HHHH...', 2: '..HHHHHH..' },
  cap: { 1: '..CCCCCC..', 2: '.CCCCCCCC.', 3: '..SSSSSS..' },
  bald: { 1: '..........', 2: '...SSSS...', 3: '..SSSSSS..' },
  curly: { 0: '...H.H....', 1: '..HHHHHH..', 2: '.HHHHHHHH.', 3: '.HSSSSSSH.', 4: '.HSESSESH.' },
  ponytail: { 2: '..HHHHHH..', 3: '..HSSSSHH.', 4: '..SESSESH.', 5: '..SSSSSSH.', 6: '...SSSS.H.' },
  mohawk: { 0: '....HH....', 1: '....HH....', 2: '...SHHS...', 3: '..SSSSSS..' },
};

// Accessories are pixel patches [x, y, color letter], drawn over the body.
const GLASSES_PATCH = {
  round: [[2, 4, 'G'], [4, 4, 'G'], [5, 4, 'G'], [7, 4, 'G']],
  sun: [[2, 4, 'O'], [3, 4, 'O'], [4, 4, 'O'], [5, 4, 'O'], [6, 4, 'O'], [7, 4, 'O']],
};
const FACIAL_PATCH = {
  beard: [[2, 5, 'H'], [7, 5, 'H'], [3, 6, 'H'], [4, 6, 'H'], [5, 6, 'H'], [6, 6, 'H']],
  mustache: [[4, 5, 'H'], [5, 5, 'H']],
};
const EXTRA_PATCH = {
  headphones: [[2, 1, 'D'], [3, 0, 'D'], [4, 0, 'D'], [5, 0, 'D'], [6, 0, 'D'], [7, 1, 'D'], [1, 3, 'D'], [1, 4, 'D'], [8, 3, 'D'], [8, 4, 'D']],
  tie: [[4, 7, 'R'], [5, 7, 'R'], [4, 8, 'R'], [5, 8, 'R'], [4, 9, 'R'], [5, 9, 'R'], [4, 10, 'R']],
  badge: [[6, 8, 'W'], [7, 8, 'W'], [6, 9, 'W'], [7, 9, 'Y']],
};

export function characterPixels(body) {
  const rows = [...BASE];
  for (const [row, line] of Object.entries(HAIR_OVERLAYS[body.hairStyle] ?? {})) rows[Number(row)] = line;
  const grid = rows.map((line) => [...line]);
  const patches = [...(FACIAL_PATCH[body.facialHair] ?? []), ...(GLASSES_PATCH[body.glasses] ?? []), ...(EXTRA_PATCH[body.extra] ?? [])];
  for (const [x, y, char] of patches) grid[y][x] = char;
  const palette = {
    H: body.hair,
    S: body.skin,
    E: '#1b1b2f',
    T: body.shirt,
    P: body.pants,
    K: body.shoes ?? '#2b2b2b',
    C: body.shirt,
    G: '#1b1b2f',
    O: '#11131f',
    D: '#3a3a4a',
    R: '#c1121f',
    W: '#ffffff',
    Y: '#3d85c6',
  };
  const pixels = [];
  grid.forEach((line, y) => {
    line.forEach((char, x) => {
      if (palette[char]) pixels.push({ x, y, color: palette[char] });
    });
  });
  return { width: 10, height: 18, pixels };
}

export function drawCharacterOnCanvas(canvas, body, scale = 6) {
  const { width, height, pixels } = characterPixels(body);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const p of pixels) {
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x * scale, p.y * scale, scale, scale);
  }
}
