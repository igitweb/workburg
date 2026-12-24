// Sprite packs on disk: ~/.office/custom/skins/<id>/skin.json plus PNGs.
// skin.json: { "name": "...", "base": "cozy", "sprites": { "building.tower": { "file": "building.tower.png", "anchor": [x, y] }, ... } }
import fs from 'node:fs';
import path from 'node:path';
import { customDir } from './store.js';
import { t } from './i18n.js';

export const packsDir = path.join(customDir, 'skins');
const BASES = ['cozy', 'soft', 'retro', 'sticker'];
const safeId = (value) => String(value ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export function packFile(id, file) {
  const dir = path.resolve(packsDir, safeId(id));
  const target = path.resolve(dir, file);
  if (!target.startsWith(dir + path.sep)) throw new Error('Path outside the pack');
  return target;
}

export function listPacks() {
  let entries = [];
  try {
    entries = fs.readdirSync(packsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {
    return [];
  }
  const packs = [];
  for (const dir of entries) {
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(packsDir, dir.name, 'skin.json'), 'utf8'));
      const sprites = {};
      for (const [key, entry] of Object.entries(manifest.sprites ?? {})) {
        if (!/^[\w.-]+$/.test(key) || !entry?.file) continue;
        if (!fs.existsSync(packFile(dir.name, entry.file))) continue;
        sprites[key] = { url: `office-asset://custom/${encodeURIComponent(dir.name)}/${entry.file.split('/').map(encodeURIComponent).join('/')}`, anchor: Array.isArray(entry.anchor) ? entry.anchor.map(Number) : undefined };
      }
      packs.push({ id: dir.name, name: String(manifest.name ?? dir.name), base: BASES.includes(manifest.base) ? manifest.base : 'cozy', sprites });
    } catch {}
  }
  return packs;
}

// Writes a template pack from the PNGs the window rendered.
export function writePack({ name, base, sprites }) {
  let id = safeId(name) || 'mi-skin';
  for (let n = 2; fs.existsSync(path.join(packsDir, id)); n++) id = `${safeId(name) || 'mi-skin'}-${n}`;
  const dir = path.join(packsDir, id);
  fs.mkdirSync(dir, { recursive: true });
  const manifest = { name, base: BASES.includes(base) ? base : 'cozy', sprites: {} };
  for (const sprite of sprites) {
    if (!/^[\w.-]+$/.test(sprite.key)) continue;
    const file = `${sprite.key}.png`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(sprite.data, 'base64'));
    manifest.sprites[sprite.key] = { file, anchor: sprite.anchor };
  }
  fs.writeFileSync(path.join(dir, 'skin.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(
    path.join(dir, 'LEEME.txt'),
    [
      t('Paquete de sprites «{name}» para Workburg.', { name }),
      '',
      t('Cada PNG reemplaza una pieza dibujada por código. Píntalos encima, sin cambiar su nombre.'),
      t('1 pixel del PNG = 1 pixel de arte. Puedes cambiar el tamaño del lienzo; si lo haces, ajusta "anchor" en skin.json:'),
      t('es el pixel (x, y) que toca el piso (el centro del terreno, o la esquina de atrás en los tapetes).'),
      t('Borra del skin.json las piezas que no quieras reemplazar: esas se siguen dibujando con la skin base.'),
      t('Luego, en Workburg, elige este paquete en el selector de skins (🎨).'),
    ].join('\n'),
  );
  return { id, dir };
}
