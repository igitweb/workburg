// Room shells and furniture, drawn in the active skin. Positions are in the
// room's own tiles: the right wall runs along y = 0 and the left wall along x = 0.
import { Graphics } from 'pixi.js';
import { TILE_H, TILE_W, diamond, isoBox, outline, shade, softShadow, tileToScreen } from './draw.js';
import { skin, toNumber } from './skins.js';

const at = (x, y) => tileToScreen(x, y);

// Point on a wall: t runs along the wall (0 at its start), z is the height.
export function wallPoint(from, to, t, z) {
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - z };
}
export function wallQuad(from, to, t1, t2, z1, z2) {
  const a = wallPoint(from, to, t1, z1);
  const b = wallPoint(from, to, t2, z1);
  const c = wallPoint(from, to, t2, z2);
  const d = wallPoint(from, to, t1, z2);
  return [a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y];
}

export function floorCorners(W, D) {
  const top = at(0, 0);
  const left = at(0, D - 1);
  const right = at(W - 1, 0);
  const bottom = at(W - 1, D - 1);
  return {
    T: { x: top.x, y: top.y - TILE_H / 2 },
    L: { x: left.x - TILE_W / 2, y: left.y },
    R: { x: right.x + TILE_W / 2, y: right.y },
    B: { x: bottom.x, y: bottom.y + TILE_H / 2 },
  };
}

// Floor, front slab, back walls with texture, baseboard and top trim.
// Returns the corners so furniture can hang things on the walls.
export function roomShell(world, { W, D, height, wallLeft = skin.room.wallLeft, wallRight = skin.room.wallRight, floor = true, floorColor }) {
  // A room may pick its own floor color (decorate mode).
  const room = floorColor ? { ...skin.room, floorA: toNumber(floorColor), floorB: shade(floorColor, 0.93), floorLine: shade(floorColor, 0.68) } : skin.room;
  const corners = floorCorners(W, D);
  const { T, L, R, B } = corners;
  const slab = 10;
  const g = new Graphics();

  if (skin.sticker) {
    // White die-cut border around the whole room.
    const hex = [L.x, L.y - height, T.x, T.y - height, R.x, R.y - height, R.x, R.y + slab, B.x, B.y + slab, L.x, L.y + slab];
    g.poly(hex).fill(0xffffff).stroke({ width: 18, color: 0xffffff, join: 'round' });
  }

  // Floor slab seen on the two front edges.
  g.poly([L.x, L.y, B.x, B.y, B.x, B.y + slab, L.x, L.y + slab]).fill(shade(room.floorLine, 0.85));
  g.poly([B.x, B.y, R.x, R.y, R.x, R.y + slab, B.x, B.y + slab]).fill(shade(room.floorLine, 0.7));
  outline(g.poly([L.x, L.y, B.x, B.y, R.x, R.y, R.x, R.y + slab, B.x, B.y + slab, L.x, L.y + slab]).fill({ color: 0, alpha: 0 }));

  if (floor) {
    for (let y = 0; y < D; y++) {
      for (let x = 0; x < W; x++) {
        const { x: sx, y: sy } = at(x, y);
        diamond(g, sx, sy, (x + y) % 2 ? room.floorA : room.floorB);
      }
    }
    // Texture: planks run along x, boards are wider and quieter.
    const lines = room.floorStyle === 'planks' ? 4 : 2;
    for (let y = 0; y < D; y++) {
      for (let i = 1; i <= lines; i++) {
        const v = y - 0.5 + i / (lines + 1);
        const a = at(-0.5, v);
        const b = at(W - 0.5, v);
        g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 2, color: room.floorLine, alpha: room.floorStyle === 'planks' ? 0.55 : 0.3 });
      }
      // Staggered plank ends.
      if (room.floorStyle === 'planks') {
        for (let x = (y % 2) + 0.5; x < W; x += 2) {
          const a = at(x, y - 0.5);
          const b = at(x, y + 0.5);
          g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 2, color: room.floorLine, alpha: 0.35 });
        }
      }
    }
  }

  // Back walls.
  const leftWall = [L.x, L.y, T.x, T.y, T.x, T.y - height, L.x, L.y - height];
  const rightWall = [T.x, T.y, R.x, R.y, R.x, R.y - height, T.x, T.y - height];
  g.poly(leftWall).fill(wallLeft);
  g.poly(rightWall).fill(wallRight);

  // Wall texture.
  if (room.stripes === 'vertical') {
    for (let t = 0.04; t < 1; t += 0.06) {
      const a = wallPoint(L, T, t, 0);
      const b = wallPoint(L, T, t, height);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 2, color: room.wallStripe, alpha: 0.5 });
      const c = wallPoint(T, R, t, 0);
      const d = wallPoint(T, R, t, height);
      g.moveTo(c.x, c.y).lineTo(d.x, d.y).stroke({ width: 2, color: room.wallStripe, alpha: 0.5 });
    }
  } else if (room.stripes === 'band-middle') {
    g.poly(wallQuad(L, T, 0, 1, height * 0.42, height * 0.55)).fill(room.wallStripe);
    g.poly(wallQuad(T, R, 0, 1, height * 0.42, height * 0.55)).fill(room.wallStripe);
  } else if (room.stripes === 'band-top') {
    g.poly(wallQuad(T, R, 0.55, 1, height * 0.25, height)).fill(room.wallStripe);
  }

  // Baseboard.
  g.poly(wallQuad(L, T, 0, 1, 0, 5)).fill(room.baseboard);
  g.poly(wallQuad(T, R, 0, 1, 0, 5)).fill(room.baseboard);
  outline(g.poly(leftWall).fill({ color: 0, alpha: 0 }));
  outline(g.poly(rightWall).fill({ color: 0, alpha: 0 }));

  // Thick top trim (the cut wall seen from above).
  const k = room.thickness;
  const trim = [L.x, L.y - height, T.x, T.y - height, R.x, R.y - height, R.x - k, R.y - height - k / 2, T.x, T.y - height - k, L.x + k, L.y - height - k / 2];
  outline(g.poly(trim).fill(room.trim));
  const capL = [L.x, L.y - height, L.x + k, L.y - height - k / 2, L.x + k, L.y - height + 6 - k / 2, L.x, L.y - height + 6];
  const capR = [R.x, R.y - height, R.x - k, R.y - height - k / 2, R.x - k, R.y - height + 6 - k / 2, R.x, R.y - height + 6];
  g.poly(capL).fill(shade(room.trim, 0.8));
  g.poly(capR).fill(shade(room.trim, 0.7));

  world.addChild(g);
  return corners;
}

// Warm or cool light over the whole room (drawn last).
export function roomOverlay(world, W, D, height) {
  const overlay = skin.room.overlay;
  if (!overlay) return;
  const { T, L, R, B } = floorCorners(W, D);
  const g = new Graphics();
  g.poly([L.x, L.y - height, T.x, T.y - height, R.x, R.y - height, R.x, R.y, B.x, B.y, L.x, L.y]).fill({ color: overlay.color, alpha: overlay.alpha });
  g.eventMode = 'none';
  world.addChild(g);
}

// ---------- Wall pieces ----------
export function wallWindow(g, from, to, t1, t2, z1, z2, { floorLight } = {}) {
  const f = skin.furniture;
  outline(g.poly(wallQuad(from, to, t1 - 0.01, t2 + 0.01, z1 - 3, z2 + 3)).fill(toNumber(f.wood)));
  g.poly(wallQuad(from, to, t1, t2, z1, z2)).fill(0xbfe3f2);
  // Outside: a hint of trees, then mullions.
  g.poly(wallQuad(from, to, t1, t2, z1, z1 + (z2 - z1) * 0.35)).fill({ color: 0x5f9e57, alpha: 0.7 });
  const panes = 3;
  for (let i = 1; i < panes; i++) {
    const t = t1 + ((t2 - t1) * i) / panes;
    const a = wallPoint(from, to, t, z1);
    const b = wallPoint(from, to, t, z2);
    g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 2, color: toNumber(f.wood) });
  }
  const m1 = wallPoint(from, to, t1, (z1 + z2) / 2);
  const m2 = wallPoint(from, to, t2, (z1 + z2) / 2);
  g.moveTo(m1.x, m1.y).lineTo(m2.x, m2.y).stroke({ width: 2, color: toNumber(f.wood) });
  // Glint.
  g.poly(wallQuad(from, to, t1 + 0.02, t1 + 0.05, z1 + 6, z2 - 6)).fill({ color: 0xffffff, alpha: 0.5 });
  if (floorLight && skin.room.lightPatch) {
    const { a, b, c, d } = floorLight;
    g.poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y]).fill({ color: 0xfff6dc, alpha: 0.35 });
  }
}

export function wallFrame(g, from, to, t, z, { w = 0.08, h = 18, color } = {}) {
  outline(g.poly(wallQuad(from, to, t, t + w, z, z + h)).fill(toNumber(skin.furniture.darkWood)));
  g.poly(wallQuad(from, to, t + 0.01, t + w - 0.01, z + 3, z + h - 3)).fill(color ?? toNumber(skin.furniture.accent));
}

export function wallShelf(g, from, to, t, z) {
  const f = skin.furniture;
  g.poly(wallQuad(from, to, t, t + 0.16, z, z + 3)).fill(toNumber(f.darkWood));
  const colors = [f.fabric, f.accent, f.cushion, f.darkWood];
  colors.forEach((c, i) => g.poly(wallQuad(from, to, t + 0.02 + i * 0.03, t + 0.04 + i * 0.03, z + 3, z + 14 - (i % 2) * 3)).fill(toNumber(c)));
}

// ---------- Floor pieces ----------
export function rug(g, x, y, w, d) {
  const f = skin.furniture;
  const corner = (cx, cy) => at(cx, cy);
  const ring = (inset, color) => {
    const a = corner(x + inset, y + inset);
    const b = corner(x + w - inset, y + inset);
    const c = corner(x + w - inset, y + d - inset);
    const e = corner(x + inset, y + d - inset);
    g.poly([a.x, a.y, b.x, b.y, c.x, c.y, e.x, e.y]).fill(color);
  };
  ring(0, f.rugA);
  ring(0.15, f.rugB);
  ring(0.3, f.rugA);
}

export function plant(g, x, y, scale = 1) {
  const f = skin.furniture;
  const { x: sx, y: sy } = at(x, y);
  isoBox(g, sx, sy, f.pot, { w: 18 * scale, h: 9 * scale, height: 12 * scale });
  const top = sy - 12 * scale;
  const leaves = [[0, -18, 9], [-9, -10, 7], [9, -11, 7], [-4, -24, 6], [6, -22, 6]];
  for (const [dx, dy, r] of leaves) outline(g.circle(sx + dx * scale, top + dy * scale, r * scale).fill(f.plant), 1);
  for (const [dx, dy, r] of leaves) g.circle(sx + dx * scale - 2, top + dy * scale - 2, r * scale * 0.45).fill(f.plantLight);
}

// A chair: seat plus a backrest on its upper side.
export function chair(g, x, y, color) {
  const f = skin.furniture;
  const c = color ?? f.fabric;
  const { x: sx, y: sy } = at(x, y);
  g.rect(sx - 6, sy - 2, 2, 5).fill(toNumber(f.metal)).rect(sx + 4, sy - 2, 2, 5).fill(toNumber(f.metal));
  isoBox(g, sx, sy - 4, c, { w: 20, h: 10, height: 5 });
  isoBox(g, sx, sy - 12, c, { w: 18, h: 4, height: 16, shadow: false });
}

export function sofa(g, x, y) {
  const f = skin.furniture;
  const { x: sx, y: sy } = at(x, y);
  isoBox(g, sx, sy, f.fabric, { w: 70, h: 30, height: 12 });
  isoBox(g, sx - 22, sy - 10, f.fabric, { w: 24, h: 14, height: 24, shadow: false });
  isoBox(g, sx + 22, sy + 10, f.fabric, { w: 24, h: 14, height: 18, shadow: false });
  isoBox(g, sx - 8, sy - 6, f.cushion, { w: 14, h: 8, height: 10, shadow: false });
}

export function bookshelf(g, x, y) {
  const f = skin.furniture;
  const { x: sx, y: sy } = at(x, y);
  const { left } = isoBox(g, sx, sy, f.darkWood, { w: 34, h: 17, height: 56 });
  // Shelves and books on the front (left) face.
  const [lx, ly, bx, by] = left;
  const colors = [f.fabric, f.accent, f.cushion, f.wood, f.metal];
  for (let shelf = 0; shelf < 3; shelf++) {
    const z = 8 + shelf * 16;
    g.moveTo(lx, ly - z).lineTo(bx, by - z).stroke({ width: 2, color: shade(f.darkWood, 0.6) });
    for (let i = 0; i < 4; i++) {
      const t = 0.12 + i * 0.2;
      const px = lx + (bx - lx) * t;
      const py = ly + (by - ly) * t - z;
      g.poly([px, py, px + 3, py + 1.5, px + 3, py + 1.5 - 11 + (i % 2) * 2, px, py - 11 + (i % 2) * 2]).fill(toNumber(colors[(i + shelf) % colors.length]));
    }
  }
}

export function lamp(g, x, y) {
  const f = skin.furniture;
  const { x: sx, y: sy } = at(x, y);
  softShadow(g, sx, sy, 16, 8);
  g.rect(sx - 1, sy - 34, 2, 34).fill(toNumber(f.metal));
  outline(g.poly([sx - 9, sy - 34, sx + 9, sy - 34, sx + 5, sy - 46, sx - 5, sy - 46]).fill(toNumber(f.cushion)), 1);
  if (skin.room.lightPatch || skin.id === 'cozy') g.ellipse(sx, sy - 30, 14, 6).fill({ color: 0xfff1c0, alpha: 0.25 });
}

// Desk with a monitor that shows code, a keyboard and a chair.
export function workDesk(g, x, y) {
  const f = skin.furniture;
  const { x: sx, y: sy } = at(x, y);
  isoBox(g, sx, sy, f.wood, { w: TILE_W * 1.5, h: TILE_H * 1.1, height: 22 });
  const top = sy - 22;
  isoBox(g, sx - 8, top - 4, f.metal, { w: 8, h: 4, height: 6, shadow: false });
  const screen = [sx - 26, top - 12, sx + 6, top - 28, sx + 6, top - 50, sx - 26, top - 34];
  outline(g.poly(screen).fill(f.screen));
  for (let i = 0; i < 4; i++) {
    const y0 = top - 34 + i * 5;
    g.moveTo(sx - 22, y0 + 1).lineTo(sx - 22 + 8 + (i % 3) * 6, y0 + 1 - (8 + (i % 3) * 6) / 2).stroke({ width: 2, color: i % 2 ? 0x7fe0c8 : 0xf2cc8f, alpha: 0.8 });
  }
  g.poly([sx + 4, top + 2, sx + 18, top - 5, sx + 24, top - 2, sx + 10, top + 5]).fill(0xe5e5e5);
  g.ellipse(sx + 26, top + 4, 3, 2).fill(0xe5e5e5);
}

export function meetingTable(g, x, y) {
  const f = skin.furniture;
  // Chairs behind the table first, then the table, then the ones in front.
  for (const [cx, cy] of [[x - 1.5, y - 0.3], [x - 0.3, y - 1.5]]) chair(g, cx, cy, f.accent);
  const { x: sx, y: sy } = at(x, y);
  isoBox(g, sx, sy, f.wood, { w: TILE_W * 2.4, h: TILE_H * 1.8, height: 20 });
  // Papers and a vase on the table.
  g.poly([sx - 20, sy - 22, sx - 8, sy - 28, sx - 2, sy - 25, sx - 14, sy - 19]).fill(f.paper);
  g.poly([sx + 6, sy - 18, sx + 18, sy - 24, sx + 24, sy - 21, sx + 12, sy - 15]).fill(f.paper);
  plant(g, x + 0.1, y - 0.1 - 0.62, 0.45);
  for (const [cx, cy] of [[x + 1.45, y + 0.25], [x + 0.25, y + 1.45]]) chair(g, cx, cy, f.accent);
}

export function tv(g, x, y) {
  const f = skin.furniture;
  const { x: sx, y: sy } = at(x, y);
  isoBox(g, sx, sy, f.darkWood, { w: 50, h: 25, height: 12 });
  outline(g.poly([sx - 18, sy - 20, sx + 14, sy - 36, sx + 14, sy - 56, sx - 18, sy - 40]).fill(f.screen));
}

// A whiteboard on an easel, facing the viewer, with a few notes on it.
export function easel(g, x, y) {
  const f = skin.furniture;
  const { x: sx, y: sy } = at(x, y);
  softShadow(g, sx, sy, 34, 12);
  const a = { x: sx - 20, y: sy - 10 };
  const b = { x: sx + 20, y: sy + 10 };
  const quad = (z1, z2, t1 = 0, t2 = 1) => {
    const p = (t, z) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - z];
    return [...p(t1, z2), ...p(t2, z2), ...p(t2, z1), ...p(t1, z1)];
  };
  // Legs and tray.
  const metal = toNumber(f.metal);
  g.rect(a.x + 4, a.y - 26, 3, 30).fill(metal).rect(b.x - 7, b.y - 26, 3, 30).fill(metal);
  g.rect(sx - 1, sy - 30, 3, 26).fill(shade(metal, 0.8));
  outline(g.poly(quad(26, 30)).fill(metal), 2);
  // Board.
  outline(g.poly(quad(30, 76)).fill(0xf8f8f2));
  g.poly(quad(30, 76, 0, 1)).stroke({ width: 2, color: 0x9aa0a6 });
  g.poly(quad(56, 70, 0.1, 0.38)).fill(0xfde68a);
  g.poly(quad(52, 66, 0.5, 0.78)).fill(0xbfdbfe);
  g.poly(quad(38, 46, 0.18, 0.7)).fill(0x94a3b8);
}
