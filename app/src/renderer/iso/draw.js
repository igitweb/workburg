// Isometric drawing helpers on top of PixiJS Graphics. Everything is
// polygons so the look stays pixel-art without image assets; the active skin
// (skins.js) decides colors, outlines, shading and light.
import { Container, Graphics, Text } from 'pixi.js';
import { characterPixels } from '../characters.js';
import { skin, toNumber } from './skins.js';

export const TILE_W = 64;
export const TILE_H = 32;

export function tileToScreen(x, y) {
  return { x: ((x - y) * TILE_W) / 2, y: ((x + y) * TILE_H) / 2 };
}

export function shade(hex, factor) {
  const value = toNumber(hex);
  const channel = (shift) => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)));
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

export function diamond(g, cx, cy, color, { w = TILE_W, h = TILE_H, stroke } = {}) {
  g.poly([cx, cy - h / 2, cx + w / 2, cy, cx, cy + h / 2, cx - w / 2, cy]).fill(color);
  if (stroke) g.stroke({ width: 2, color: stroke, alpha: 0.35 });
  return g;
}

// Stroke with the skin's outline (soft skins have none).
export function outline(g, width) {
  // At least one art pixel (2 units) wide, or the pixelated line breaks into dots.
  if (skin.outline) g.stroke({ width: Math.max(2, width ?? skin.outline.width), color: skin.outline.color });
  return g;
}

// A soft drop shadow on the floor, for skins with lighting.
export function softShadow(g, cx, cy, w, h) {
  if (!skin.softShadows) return;
  g.poly([cx - w / 2 + 6, cy + 3, cx + 6, cy + h / 2 + 6, cx + w / 2 + 10, cy + 3, cx + 4, cy - h / 2 + 2]).fill({ color: 0x3a2f28, alpha: 0.14 });
}

// Box standing on a diamond footprint centered at (cx, cy).
export function isoBox(g, cx, cy, color, { w = TILE_W, h = TILE_H, height = 40, shadow = true } = {}) {
  const top = [cx, cy - h / 2 - height, cx + w / 2, cy - height, cx, cy + h / 2 - height, cx - w / 2, cy - height];
  const left = [cx - w / 2, cy, cx, cy + h / 2, cx, cy + h / 2 - height, cx - w / 2, cy - height];
  const right = [cx, cy + h / 2, cx + w / 2, cy, cx + w / 2, cy - height, cx, cy + h / 2 - height];
  if (shadow) softShadow(g, cx, cy, w * 1.1, h * 1.1);
  const { left: l, right: r, top: t } = skin.shading;
  outline(g.poly(left).fill(shade(color, l)));
  outline(g.poly(right).fill(shade(color, r)));
  outline(g.poly(top).fill(shade(color, t)));
  return { top, left, right };
}

// Rows of windows on both visible faces of a box.
export function windows(g, cx, cy, { w = TILE_W, h = TILE_H, height, floors, lit = skin.windows.lit, dark = skin.windows.dark }) {
  const floorHeight = height / (floors + 0.6);
  for (let floor = 0; floor < floors; floor++) {
    const z = floorHeight * (floor + 0.6);
    for (let i = 0; i < 2; i++) {
      const t = 0.25 + i * 0.4;
      const color = (floor + i) % 3 === 0 ? dark : lit;
      // Left face: from left corner toward bottom corner.
      const lx = cx - w / 2 + (w / 2) * t;
      const ly = cy + (h / 2) * t - z;
      g.poly([lx, ly, lx + 7, ly + 3.5, lx + 7, ly + 3.5 - 9, lx, ly - 9]).fill(color);
      // Right face: from bottom corner toward right corner.
      const rx = cx + (w / 2) * t;
      const ry = cy + h / 2 - (h / 2) * t - z;
      g.poly([rx, ry, rx + 7, ry - 3.5, rx + 7, ry - 3.5 - 9, rx, ry - 9]).fill(color);
    }
  }
}

export function label(text, { size = 12, color = skin.labelStyle.fg, background = skin.labelStyle.bg, padding = 4 } = {}) {
  const container = new Container();
  const caption = new Text({
    text,
    style: { fontFamily: 'Menlo, Consolas, monospace', fontSize: size, fill: color, fontWeight: '700' },
    resolution: 2,
  });
  const box = new Graphics()
    .rect(-padding, -padding, caption.width + padding * 2, caption.height + padding * 2)
    .fill({ color: background, alpha: 0.9 })
    .stroke({ width: 2, color: skin.outline?.color ?? shade(background, 0.8) });
  container.addChild(box, caption);
  container.pivot.set(caption.width / 2, caption.height / 2);
  // Text stays sharp: the scene lifts it out of the pixelated layer.
  container.overlay = true;
  return container;
}

export function character(body, scale = 3) {
  const { width, height, pixels } = characterPixels(body);
  const g = new Graphics();
  for (const p of pixels) g.rect(p.x * scale, p.y * scale, scale, scale).fill(p.color);
  // Shadow under the feet.
  const shadow = new Graphics().ellipse((width * scale) / 2, height * scale - scale, width * scale * 0.4, scale * 1.6).fill({ color: 0x000000, alpha: 0.3 });
  const container = new Container();
  container.addChild(shadow, g);
  container.pivot.set((width * scale) / 2, height * scale - scale);
  return container;
}

export function tree(g, cx, cy, size = 1) {
  softShadow(g, cx, cy, 28 * size, 14 * size);
  g.rect(cx - 3 * size, cy - 18 * size, 6 * size, 18 * size).fill(skin.tree.trunk);
  outline(g.circle(cx, cy - 26 * size, 13 * size).fill(skin.tree.leaves));
  g.circle(cx - 5 * size, cy - 30 * size, 6 * size).fill(skin.tree.light);
}

// ---------- City ground and decoration ----------
// A street tile that joins with its neighbors: n/e/s/w say where streets continue.
export function roadTile(g, cx, cy, { n, e, s, w }) {
  const { road, roadEdge, roadLine } = skin.ground;
  diamond(g, cx, cy, road);
  // Curb on the sides with no street. On screen, the neighbor at y-1 (n) is up-right,
  // x+1 (e) down-right, y+1 (s) down-left and x-1 (w) up-left.
  const hw = TILE_W / 2;
  const hh = TILE_H / 2;
  const sides = [
    [n, [cx, cy - hh, cx + hw, cy], [hw / 2, -hh / 2]],
    [e, [cx + hw, cy, cx, cy + hh], [hw / 2, hh / 2]],
    [s, [cx, cy + hh, cx - hw, cy], [-hw / 2, hh / 2]],
    [w, [cx - hw, cy, cx, cy - hh], [-hw / 2, -hh / 2]],
  ];
  for (const [connected, [x1, y1, x2, y2]] of sides) if (!connected) g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width: 3, color: roadEdge });
  // Lane marks toward each connected side.
  for (const [connected, , [dx, dy]] of sides) {
    if (connected) g.moveTo(cx + dx * 0.25, cy + dy * 0.25).lineTo(cx + dx * 0.75, cy + dy * 0.75).stroke({ width: 2, color: roadLine, alpha: 0.9 });
  }
}

export function decorItem(g, type, cx, cy) {
  const { grassA, plaza, plazaLine } = skin.ground;
  const f = skin.furniture;
  switch (type) {
    case 'tree':
      tree(g, cx, cy);
      break;
    case 'park':
      diamond(g, cx, cy, shade(grassA, 1.12));
      tree(g, cx - 12, cy - 2, 0.7);
      tree(g, cx + 14, cy + 2, 0.6);
      g.circle(cx + 2, cy + 6, 4).fill(toNumber(f.accent)).circle(cx - 6, cy + 9, 3).fill(0xfff1a8);
      break;
    case 'plaza':
      diamond(g, cx, cy, plaza);
      diamond(g, cx, cy, plazaLine, { w: TILE_W * 0.5, h: TILE_H * 0.5 });
      diamond(g, cx, cy, plaza, { w: TILE_W * 0.4, h: TILE_H * 0.4 });
      break;
    case 'fountain':
      diamond(g, cx, cy, plaza);
      isoBox(g, cx, cy + 2, '#9aa5b1', { w: 40, h: 20, height: 8 });
      g.ellipse(cx, cy - 7, 14, 6).fill(0x7cc6e8);
      g.rect(cx - 2, cy - 22, 4, 15).fill(0xbfe6f5);
      g.circle(cx, cy - 24, 4).fill({ color: 0xe6f7ff, alpha: 0.9 });
      break;
    case 'flowers':
      for (const [dx, dy, c] of [[-10, 0, f.accent], [0, -5, '#fff1a8'], [10, 0, f.cushion], [0, 5, '#f7a8c4'], [-4, 2, f.accent], [5, -1, '#ffffff']]) {
        g.rect(cx + dx, cy + dy - 6, 1, 6).fill(skin.tree.leaves);
        g.circle(cx + dx, cy + dy - 7, 2.5).fill(toNumber(c));
      }
      break;
    case 'bench':
      isoBox(g, cx, cy, f.wood, { w: 30, h: 14, height: 6 });
      isoBox(g, cx - 6, cy - 3, f.wood, { w: 10, h: 18, height: 14, shadow: false });
      break;
    case 'pine':
      softShadow(g, cx, cy, 24, 12);
      g.rect(cx - 2, cy - 10, 4, 10).fill(skin.tree.trunk);
      for (let i = 0; i < 3; i++) outline(g.poly([cx - 14 + i * 3, cy - 8 - i * 11, cx, cy - 26 - i * 11, cx + 14 - i * 3, cy - 8 - i * 11]).fill(shade(skin.tree.leaves, 0.85 + i * 0.08)), 1);
      break;
    case 'bush':
      softShadow(g, cx, cy, 26, 12);
      outline(g.circle(cx - 7, cy - 6, 7).fill(skin.tree.leaves), 1);
      outline(g.circle(cx + 6, cy - 5, 8).fill(skin.tree.leaves), 1);
      g.circle(cx, cy - 10, 7).fill(skin.tree.light).circle(cx + 3, cy - 8, 2).fill(0xf28482);
      break;
    case 'lamp':
      softShadow(g, cx, cy, 12, 6);
      g.rect(cx - 1.5, cy - 38, 3, 38).fill(0x2f3542).rect(cx - 1.5, cy - 38, 12, 3).fill(0x2f3542);
      g.circle(cx + 10, cy - 33, 4).fill(0xfff1a8);
      g.ellipse(cx + 10, cy - 2, 12, 5).fill({ color: 0xfff1a8, alpha: 0.25 });
      break;
    case 'statue':
      diamond(g, cx, cy, plaza, { w: TILE_W * 0.7, h: TILE_H * 0.7 });
      isoBox(g, cx, cy, '#b0aba0', { w: 26, h: 13, height: 14 });
      g.rect(cx - 4, cy - 34, 8, 20).fill(0x8fa3a6).circle(cx, cy - 38, 5).fill(0x8fa3a6).rect(cx + 3, cy - 44, 2, 12).fill(0x8fa3a6);
      break;
    case 'pond':
      diamond(g, cx, cy, shade(grassA, 0.9));
      g.ellipse(cx, cy, 24, 11).fill(0x4f9fd1).ellipse(cx - 4, cy - 2, 16, 6).fill(0x7cc6e8);
      g.ellipse(cx + 10, cy + 3, 4, 2).fill(0x5fa55a).rect(cx - 14, cy - 10, 1, 8).fill(0x5f7f3a).rect(cx - 11, cy - 12, 1, 10).fill(0x5f7f3a);
      break;
    case 'parking':
      diamond(g, cx, cy, skin.ground.road);
      for (const t of [-0.25, 0.05, 0.35]) g.moveTo(cx - 20 + t * 40, cy - 6 + t * 20).lineTo(cx - 8 + t * 40, cy + t * 20).stroke({ width: 2, color: skin.ground.roadLine });
      isoBox(g, cx + 6, cy + 2, '#e63946', { w: 18, h: 9, height: 6, shadow: false });
      isoBox(g, cx + 6, cy - 4, '#f1faee', { w: 11, h: 6, height: 4, shadow: false });
      break;
  }
}

export function speechBubble(text, color = 0xf2cc8f) {
  const container = new Container();
  const caption = new Text({
    text,
    style: { fontFamily: 'Menlo, Consolas, monospace', fontSize: 14, fill: 0x14162a, fontWeight: '900' },
    resolution: 2,
  });
  const width = Math.max(22, caption.width + 10);
  const bubble = new Graphics()
    .roundRect(0, 0, width, 22, 4)
    .fill(color)
    .stroke({ width: 2, color: 0x0d0e17 })
    .poly([width / 2 - 4, 22, width / 2 + 4, 22, width / 2, 28])
    .fill(color);
  caption.position.set((width - caption.width) / 2, 2);
  container.addChild(bubble, caption);
  container.pivot.set(width / 2, 28);
  container.overlay = true;
  return container;
}

// The camera sets this while the user pans, so the release does not count as a click.
export const pointerState = { dragged: false };

export function makeClickable(target, onTap) {
  target.eventMode = 'static';
  target.cursor = 'pointer';
  target.on('pointerover', () => (target.alpha = 0.85));
  target.on('pointerout', () => (target.alpha = 1));
  target.on('pointertap', (event) => {
    event.stopPropagation();
    if (!pointerState.dragged) onTap();
  });
  return target;
}
