// Pixel characters: one pixel map shared by the Pixi scenes and the 2D
// previews of the character editor.
export const CHARACTER_CATALOG = [
  { id: 'alex', label: 'Alex', body: { skin: '#f1c27d', hair: '#3b2a1a', hairStyle: 'short', shirt: '#3d85c6', pants: '#2b2d42' } },
  { id: 'sam', label: 'Sam', body: { skin: '#c68642', hair: '#111111', hairStyle: 'long', shirt: '#e07a5f', pants: '#3d405b' } },
  { id: 'robin', label: 'Robin', body: { skin: '#ffdbac', hair: '#d4a017', hairStyle: 'bun', shirt: '#81b29a', pants: '#264653' } },
  { id: 'kai', label: 'Kai', body: { skin: '#8d5524', hair: '#222222', hairStyle: 'cap', shirt: '#f2cc8f', pants: '#1d3557' } },
  { id: 'nova', label: 'Nova', body: { skin: '#e0ac69', hair: '#9b5de5', hairStyle: 'long', shirt: '#2ec4b6', pants: '#3a0ca3' } },
  { id: 'max', label: 'Max', body: { skin: '#ffe0bd', hair: '#b5b5b5', hairStyle: 'bald', shirt: '#6d597a', pants: '#355070' } },
];

export const HAIR_STYLES = [
  { id: 'short', label: 'Corto' },
  { id: 'long', label: 'Largo' },
  { id: 'bun', label: 'Chongo' },
  { id: 'cap', label: 'Gorra' },
  { id: 'bald', label: 'Calvo' },
];

export function randomBody() {
  return { ...CHARACTER_CATALOG[Math.floor(Math.random() * CHARACTER_CATALOG.length)].body };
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
};

export function characterPixels(body) {
  const rows = [...BASE];
  for (const [row, line] of Object.entries(HAIR_OVERLAYS[body.hairStyle] ?? {})) rows[Number(row)] = line;
  const palette = {
    H: body.hair,
    S: body.skin,
    E: '#1b1b2f',
    T: body.shirt,
    P: body.pants,
    K: '#2b2b2b',
    C: body.shirt,
  };
  const pixels = [];
  rows.forEach((line, y) => {
    [...line].forEach((char, x) => {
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
