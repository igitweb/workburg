// Sprite packs: hand-drawn PNGs in ~/.office/custom/skins/<id>/ that replace
// pieces drawn by code (buildings, the town hall, decoration, furniture).
// One PNG pixel is one art pixel (2 world units); "anchor" is the pixel that
// sits on the piece's ground point. exportTemplate() writes the active skin's
// pieces as PNGs so an artist can paint over them.
import { Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { BUILDING_COLORS, BUILDING_MODELS, drawBuilding, drawHall } from './buildings.js';
import { decorItem } from './draw.js';
import { FURNITURE_CATALOG, drawFurniture } from './rooms.js';

const ART_PIXEL = 2;
let active = null; // { id, sprites: { key: { texture, anchor } } }

export const activePackId = () => active?.id ?? null;

// Plain <img> loading: Pixi's asset loader uses workers, which the app's CSP does not allow.
async function loadTexture(url) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  const texture = Texture.from(image);
  texture.source.scaleMode = 'nearest';
  return texture;
}

export async function activatePack(pack) {
  if (!pack) {
    active = null;
    return { loaded: 0 };
  }
  const sprites = {};
  for (const [key, entry] of Object.entries(pack.sprites ?? {})) {
    try {
      const texture = await loadTexture(entry.url);
      sprites[key] = { texture, anchor: entry.anchor ?? [texture.width / 2, texture.height] };
    } catch (error) {
      console.warn(`Sprite ${key} did not load: ${error.message}`);
    }
  }
  active = { id: pack.id, sprites };
  return { loaded: Object.keys(sprites).length };
}

// A Sprite for that piece at (x, y), or null when the pack does not have it.
export function packSprite(key, x, y) {
  const entry = active?.sprites[key];
  if (!entry) return null;
  const sprite = new Sprite(entry.texture);
  sprite.anchor.set(entry.anchor[0] / entry.texture.width, entry.anchor[1] / entry.texture.height);
  sprite.scale.set(ART_PIXEL);
  sprite.position.set(x, y);
  return sprite;
}

// Height above the ground point, for labels.
export const packHeight = (key) => (active?.sprites[key] ? active.sprites[key].anchor[1] * ART_PIXEL : null);

// Every piece a pack can replace, drawn by code at the origin.
export function templatePieces() {
  return [
    ...BUILDING_MODELS.map((model, i) => ({ key: `building.${model.id}`, draw: (g) => drawBuilding(g, model.id, 0, 0, BUILDING_COLORS[i], { floors: 4 }) })),
    { key: 'hall', draw: (g) => drawHall(g, 0, 0) },
    ...['tree', 'pine', 'bush', 'park', 'plaza', 'fountain', 'flowers', 'bench', 'lamp', 'statue', 'pond', 'parking'].map((type) => ({ key: `decor.${type}`, draw: (g) => decorItem(g, type, 0, 0) })),
    ...FURNITURE_CATALOG.map((item) => ({ key: `furniture.${item.id}`, draw: (g) => drawFurniture(g, { type: item.id, x: 0, y: 0, w: 2.4, d: 2 }) })),
  ];
}

export async function exportTemplate(renderer) {
  const sprites = [];
  for (const piece of templatePieces()) {
    const g = new Graphics();
    piece.draw(g);
    const bounds = g.getLocalBounds();
    const left = Math.floor(bounds.x / ART_PIXEL) * ART_PIXEL;
    const top = Math.floor(bounds.y / ART_PIXEL) * ART_PIXEL;
    const width = Math.ceil((bounds.x + bounds.width - left) / ART_PIXEL) * ART_PIXEL;
    const height = Math.ceil((bounds.y + bounds.height - top) / ART_PIXEL) * ART_PIXEL;
    const dataUrl = await renderer.extract.base64({ target: g, resolution: 1 / ART_PIXEL, frame: new Rectangle(left, top, width, height) });
    sprites.push({ key: piece.key, data: dataUrl.split(',')[1], anchor: [-left / ART_PIXEL, -top / ART_PIXEL] });
    g.destroy();
  }
  return sprites;
}
