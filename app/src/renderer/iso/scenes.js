// Isometric scenes: the city (built by the user), a building's floor and a
// room (office, meeting room or town hall). Everything is drawn in the
// active skin (skins.js).
import 'pixi.js/unsafe-eval';
import { AlphaFilter, Application, Container, Graphics, TextureStyle } from 'pixi.js';
import {
  TILE_H,
  TILE_W,
  character,
  decorItem,
  diamond,
  isoBox,
  label,
  makeClickable,
  outline,
  pointerState,
  roadTile,
  shade,
  speechBubble,
  tileToScreen,
  tree,
  windows,
} from './draw.js';
import { bookshelf, chair, easel, lamp, meetingTable, plant, roomOverlay, roomShell, rug, wallFrame, wallQuad, wallShelf, wallWindow, workDesk } from './furniture.js';
import { mix, skin, toNumber } from './skins.js';
import { drawBuilding, drawHall } from './buildings.js';
import { packHeight, packSprite } from './packs.js';
import { anchorOf, defaultLayout, drawFurniture } from './rooms.js';
import { t } from '../i18n.js';

const OFFICE_SLOTS = [
  { x: 4, y: 0 },
  { x: 7, y: 0 },
  { x: 4, y: 4 },
  { x: 7, y: 4 },
  { x: 0, y: 4 },
];
const STATUS_COLORS = { pending: 0xf6bd60, in_progress: 0x8ecae6, completed: 0x90be6d };
// Pixel art: the scene is drawn at low resolution and enlarged without smoothing.
// One art pixel = ART_PIXEL world units; zoom moves in steps that keep pixels square.
const ART_PIXEL = 2;
const ZOOM_STEP = 0.5;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;

// Screen (world-local) point to the nearest tile.
export function screenToTile(px, py) {
  const a = px / (TILE_W / 2);
  const b = py / (TILE_H / 2);
  return { x: Math.round((a + b) / 2), y: Math.round((b - a) / 2) };
}

export class SceneManager {
  async init(host) {
    TextureStyle.defaultOptions.scaleMode = 'nearest';
    this.app = new Application();
    await this.app.init({ resizeTo: host, background: skin.background, antialias: false, roundPixels: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
    host.appendChild(this.app.canvas);
    // world = art (pixelated scene) + fx (messengers, pixelated) + text layers + cursor.
    this.world = new Container();
    this.app.stage.addChild(this.world);
    this.art = new Container();
    this.fx = new Container();
    this.fxLabels = new Container();
    this.overlay = new Container();
    this.cursor = new Graphics();
    this.cursor.eventMode = 'none';
    this.world.addChild(this.art, this.fx, this.fxLabels, this.overlay, this.cursor);
    this.art.filters = [new AlphaFilter({ alpha: 1, antialias: false })];
    this.fx.filters = [new AlphaFilter({ alpha: 1, antialias: false })];
    this.zoomAccumulator = 0;
    this.tileMode = null; // { onDown, onMove, onUp, validate } while building
    this.app.stage.eventMode = 'static';
    this.app.stage.hitArea = this.app.screen;
    this.setupCamera();
    // Keep the scene centered on the same spot when the side panel resizes the canvas.
    let lastWidth = host.clientWidth;
    new ResizeObserver(() => {
      const width = host.clientWidth;
      this.app.resize();
      this.world.x += (width - lastWidth) / 2;
      lastWidth = width;
    }).observe(host);
  }

  setBackground(color) {
    this.app.renderer.background.color = color;
  }

  tileAt(global) {
    const local = this.world.toLocal(global);
    if (this.tileMode?.continuous) return { x: local.x / TILE_W + local.y / TILE_H, y: local.y / TILE_H - local.x / TILE_W };
    return screenToTile(local.x, local.y);
  }

  drawCursor(tile) {
    this.cursor.clear();
    if (!tile || !this.tileMode || this.tileMode.continuous) return;
    const ok = this.tileMode.validate ? this.tileMode.validate(tile) : true;
    const { x, y } = tileToScreen(tile.x, tile.y);
    this.cursor.poly([x, y - TILE_H / 2, x + TILE_W / 2, y, x, y + TILE_H / 2, x - TILE_W / 2, y]).fill({ color: ok ? 0x7ee081 : 0xf28482, alpha: 0.35 }).stroke({ width: 2, color: ok ? 0x2e7d32 : 0xb3261e });
  }

  setupCamera() {
    let dragStart = null;
    let painting = false;
    const stage = this.app.stage;
    stage.on('pointerdown', (event) => {
      // In build mode the left button builds; the right or middle button pans.
      if (this.tileMode && event.button === 0) {
        painting = true;
        pointerState.dragged = true;
        this.tileMode.onDown?.(this.tileAt(event.global));
        return;
      }
      dragStart = { x: event.global.x, y: event.global.y, worldX: this.world.x, worldY: this.world.y };
      pointerState.dragged = false;
    });
    stage.on('globalpointermove', (event) => {
      if (this.tileMode) {
        const tile = this.tileAt(event.global);
        this.drawCursor(tile);
        if (painting) this.tileMode.onMove?.(tile);
      }
      if (!dragStart) return;
      const dx = event.global.x - dragStart.x;
      const dy = event.global.y - dragStart.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) pointerState.dragged = true;
      if (pointerState.dragged) this.world.position.set(dragStart.worldX + dx, dragStart.worldY + dy);
    });
    const endDrag = (event) => {
      if (painting) {
        painting = false;
        this.tileMode?.onUp?.(this.tileAt(event.global));
      }
      dragStart = null;
      setTimeout(() => (pointerState.dragged = false), 0);
    };
    stage.on('pointerup', endDrag);
    stage.on('pointerupoutside', endDrag);
    this.app.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    // Pressing the wheel pans (no browser autoscroll).
    this.app.canvas.addEventListener('mousedown', (event) => event.button === 1 && event.preventDefault());
    // Mouse wheel and trackpad pinch zoom; two fingers sliding on the trackpad pan.
    this.app.canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const rect = this.app.canvas.getBoundingClientRect();
        const mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        const isMouseWheel = event.deltaMode === 1 || (event.deltaX === 0 && Math.abs(event.wheelDeltaY) >= 120 && event.wheelDeltaY % 120 === 0);
        if (event.ctrlKey) {
          // Pinch: small continuous deltas, add them up into zoom steps.
          this.zoomAccumulator -= event.deltaY;
          if (Math.abs(this.zoomAccumulator) >= 12) {
            this.zoomBy(Math.sign(this.zoomAccumulator), mouse);
            this.zoomAccumulator = 0;
          }
        } else if (isMouseWheel) {
          this.zoomBy(event.deltaY < 0 ? 1 : -1, mouse);
        } else {
          this.world.x -= event.deltaX;
          this.world.y -= event.deltaY;
        }
      },
      { passive: false },
    );
  }

  zoomBy(direction, mouse) {
    const current = this.world.scale.x;
    const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(current / ZOOM_STEP) * ZOOM_STEP + direction * ZOOM_STEP));
    if (next === current) return;
    const before = this.world.toLocal(mouse);
    this.world.scale.set(next);
    const after = this.world.toGlobal(before);
    this.world.x += mouse.x - after.x;
    this.world.y += mouse.y - after.y;
    this.updatePixels();
  }

  // Keep one art pixel = ART_PIXEL world units at the current zoom.
  updatePixels() {
    const resolution = 1 / (ART_PIXEL * this.world.scale.x);
    for (const filter of [...this.art.filters, ...this.fx.filters]) filter.resolution = resolution;
  }

  // Redrawing the same view (same key) keeps the camera where the user left it.
  show(build, { zoom = 1, key } = {}) {
    for (const layer of [this.art, this.overlay]) layer.removeChildren().forEach((child) => child.destroy({ children: true }));
    build(this.art);
    this.liftText();
    if (key !== this.lastKey) {
      for (const layer of [this.fx, this.fxLabels]) layer.removeChildren().forEach((child) => child.destroy({ children: true }));
    }
    if (key && key === this.lastKey) return;
    this.lastKey = key;
    this.world.scale.set(zoom);
    this.updatePixels();
    const bounds = this.art.getLocalBounds();
    this.world.position.set(
      Math.round(this.app.screen.width / 2 - (bounds.x + bounds.width / 2) * zoom),
      Math.round(this.app.screen.height / 2 - (bounds.y + bounds.height / 2) * zoom),
    );
  }

  // Labels and bubbles go to the sharp text layer, at the same place.
  liftText() {
    const found = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (child.overlay) found.push(child);
        else if (child.children?.length) visit(child);
      }
    };
    visit(this.art);
    for (const node of found) {
      const position = this.art.toLocal(node.getGlobalPosition());
      node.parent.removeChild(node);
      node.position.set(position.x, position.y);
      this.overlay.addChild(node);
    }
  }

  // A messenger walks along a path of tiles of the current view (key: 'city' or a building floor).
  messenger({ key = 'city', path, body, text }) {
    if (this.lastKey !== key || !path || path.length < 2) return false;
    const walker = new Container();
    walker.addChild(character(body, 2));
    this.fx.addChild(walker);
    let note = null;
    if (text) {
      note = label(text.length > 22 ? `${text.slice(0, 21)}…` : text, { size: 9 });
      this.fxLabels.addChild(note);
    }
    const speed = 3; // tiles per second
    let leg = 0;
    let progress = 0;
    const tick = (ticker) => {
      if (walker.destroyed) {
        if (note && !note.destroyed) note.destroy({ children: true });
        return this.app.ticker.remove(tick);
      }
      const a = path[leg];
      const b = path[leg + 1];
      const length = Math.max(0.01, Math.hypot(b.x - a.x, b.y - a.y));
      progress += ((ticker.deltaMS / 1000) * speed) / length;
      if (progress >= 1) {
        progress = 0;
        leg += 1;
        if (leg >= path.length - 1) {
          this.app.ticker.remove(tick);
          walker.destroy({ children: true });
          if (note && !note.destroyed) note.destroy({ children: true });
        }
        return;
      }
      const p = tileToScreen(a.x + (b.x - a.x) * progress, a.y + (b.y - a.y) * progress);
      walker.position.set(p.x, p.y - Math.abs(Math.sin(performance.now() / 90)) * 2);
      if (note && !note.destroyed) note.position.set(p.x, p.y - 52);
    };
    this.app.ticker.add(tick);
    return true;
  }
}

// Where things are inside a building floor, in its own tiles.
export const MEETING_SPOT = { x: 1.5, y: 1.5 };
export function officeSpot(index) {
  const slot = OFFICE_SLOTS[index % OFFICE_SLOTS.length];
  return { floor: Math.floor(index / OFFICE_SLOTS.length), x: slot.x + 1.5, y: slot.y + 1.5 };
}

export const OFFICES_PER_FLOOR = OFFICE_SLOTS.length;
export const floorsOf = (building) => Math.floor(building.offices.length / OFFICES_PER_FLOOR) + 1;

function bubbleFor(status) {
  return speechBubble(status === 'permission' ? '!' : '…', status === 'permission' ? 0xf28482 : 0xf2cc8f);
}

function sortByDepth(items) {
  return items.sort((a, b) => a.depth - b.depth);
}

const tintBuilding = (color) => mix(toNumber(color), skin.tint.color, skin.tint.amount);

// ---------- City ----------
// build: null in normal mode, or { tool, freePlots } in build mode.
export function buildCity(world, { city, bounds, status, build }, handlers) {
  const map = city.map;
  const roads = new Set(map.roads);
  const hall = map.hall;
  const ground = new Graphics();
  const { grassA, grassB, plaza } = skin.ground;

  if (skin.sticker) {
    const top = tileToScreen(bounds.minX, bounds.minY);
    const right = tileToScreen(bounds.maxX, bounds.minY);
    const bottom = tileToScreen(bounds.maxX, bounds.maxY);
    const left = tileToScreen(bounds.minX, bounds.maxY);
    ground
      .poly([top.x, top.y - TILE_H / 2, right.x + TILE_W / 2, right.y, bottom.x, bottom.y + TILE_H / 2, left.x - TILE_W / 2, left.y])
      .fill(0xffffff)
      .stroke({ width: 22, color: 0xffffff, join: 'round' });
  }

  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      const { x: sx, y: sy } = tileToScreen(x, y);
      if (roads.has(`${x},${y}`)) {
        roadTile(ground, sx, sy, { n: roads.has(`${x},${y - 1}`), e: roads.has(`${x + 1},${y}`), s: roads.has(`${x},${y + 1}`), w: roads.has(`${x - 1},${y}`) });
      } else {
        diamond(ground, sx, sy, x === hall.x && y === hall.y ? plaza : (x + y) % 2 ? grassA : grassB);
      }
    }
  }
  // Build mode: a light grid over the land.
  if (build) {
    for (let y = bounds.minY; y <= bounds.maxY; y++) {
      for (let x = bounds.minX; x <= bounds.maxX; x++) {
        const { x: sx, y: sy } = tileToScreen(x, y);
        ground.poly([sx, sy - TILE_H / 2, sx + TILE_W / 2, sy, sx, sy + TILE_H / 2, sx - TILE_W / 2, sy]).stroke({ width: 2, color: 0xffffff, alpha: 0.2 });
      }
    }
  }
  world.addChild(ground);

  const objects = [];

  for (const item of map.decor) {
    const { x: sx, y: sy } = tileToScreen(item.x, item.y);
    let node = packSprite(`decor.${item.type}`, sx, sy);
    if (!node) {
      node = new Graphics();
      decorItem(node, item.type, sx, sy);
    }
    objects.push({ depth: item.x + item.y, node });
  }

  // Build mode: mark the free plots where a building can go.
  if (build?.tool === 'building') {
    for (const plot of build.freePlots) {
      const g = new Graphics();
      const { x: sx, y: sy } = tileToScreen(plot.x, plot.y);
      g.rect(sx - 1, sy - 22, 2, 18).fill(0x6b4226);
      outline(g.rect(sx - 10, sy - 30, 20, 12).fill(0xf4f1de), 1);
      g.rect(sx - 1, sy - 28, 2, 8).fill(0x2e7d32).rect(sx - 4, sy - 25, 8, 2).fill(0x2e7d32);
      objects.push({ depth: plot.x + plot.y, node: g });
    }
  }

  // Town hall.
  {
    const node = new Container();
    const { x: sx, y: sy } = tileToScreen(hall.x, hall.y);
    const sprite = packSprite('hall', sx, sy);
    let hallHeight = 104;
    if (sprite) {
      node.addChild(sprite);
      hallHeight = packHeight('hall');
    } else {
      const g = new Graphics();
      drawHall(g, sx, sy);
      node.addChild(g);
    }
    const caption = label(t('ALCALDÍA'), { size: 11 });
    caption.position.set(sx, sy - hallHeight - 14);
    node.addChild(caption);
    if (status.mayor) {
      const bubble = bubbleFor(status.mayor);
      bubble.position.set(sx + 26, sy - 70);
      node.addChild(bubble);
    }
    if (!build) makeClickable(node, handlers.openHall);
    node.label = 'hall';
    objects.push({ depth: hall.x + hall.y, node });
  }

  // Company buildings.
  for (const building of city.buildings) {
    const node = new Container();
    const { x: sx, y: sy } = tileToScreen(building.tile.x, building.tile.y);
    const spriteKey = `building.${building.model ?? 'tower'}`;
    const sprite = packSprite(spriteKey, sx, sy);
    let height;
    if (sprite) {
      node.addChild(sprite);
      height = packHeight(spriteKey);
    } else {
      const g = new Graphics();
      height = drawBuilding(g, building.model ?? 'tower', sx, sy, tintBuilding(building.color), { floors: building.offices.length + 1 });
      node.addChild(g);
    }
    const caption = label(building.name, { size: 11 });
    caption.position.set(sx, sy - height - 26);
    node.addChild(caption);
    const agentIds = [building.director?.id, ...building.offices.map((o) => o.agent.id)];
    const flagged = agentIds.find((id) => status[id] === 'permission') ? 'permission' : agentIds.find((id) => status[id]) ? 'working' : null;
    if (flagged) {
      const bubble = bubbleFor(flagged);
      bubble.position.set(sx + 24, sy - height - 4);
      node.addChild(bubble);
    }
    if (!build) makeClickable(node, () => handlers.openBuilding(building.id));
    node.label = `building:${building.id}`;
    objects.push({ depth: building.tile.x + building.tile.y, node });
  }

  for (const { node } of sortByDepth(objects)) world.addChild(node);
}

// ---------- Building floor ----------
function roomTiles(g, x0, y0, w, d, color, dashed = false) {
  for (let y = y0; y < y0 + d; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const { x: sx, y: sy } = tileToScreen(x, y);
      diamond(g, sx, sy, (x + y) % 2 ? color : shade(color, 0.92), { stroke: dashed ? 0xf2cc8f : skin.outline?.color });
    }
  }
}

export function buildBuilding(world, { building, floor = 0, status }, handlers) {
  const W = 10;
  const D = 8;
  const wall = tintBuilding(building.color);
  const { T, L } = roomShell(world, { W, D, height: 46, wallLeft: shade(wall, 0.8), wallRight: wall });
  const floorSign = label(t('Piso {n}', { n: floor + 1 }), { size: 10 });
  const signPos = wallQuad(L, T, 0.12, 0.12, 30, 30);
  floorSign.position.set(signPos[0], signPos[1]);
  world.addChild(floorSign);

  const objects = [];
  const decor = new Graphics();
  plant(decor, 3.4, 3.3, 0.8);
  plant(decor, 9.3, 3.3, 0.8);
  objects.push({ depth: 6, node: decor });

  if (floor === 0) {
    const node = new Container();
    const g = new Graphics();
    roomTiles(g, 0, 0, 3, 3, mix(skin.room.floorA, 0x56607a, 0.5));
    const { x: sx, y: sy } = tileToScreen(1, 1);
    isoBox(g, sx, sy, skin.furniture.wood, { height: 14, w: TILE_W * 1.6, h: TILE_H * 1.6 });
    node.addChild(g);
    const director = character(building.director.body, 2);
    const spot = tileToScreen(0.4, 1.9);
    director.position.set(spot.x, spot.y);
    node.addChild(director);
    const caption = label(t('Sala de juntas'), { size: 10 });
    caption.position.set(sx, sy - 50);
    node.addChild(caption);
    if (status[building.director.id]) {
      const bubble = bubbleFor(status[building.director.id]);
      bubble.position.set(spot.x + 14, spot.y - 40);
      node.addChild(bubble);
    }
    makeClickable(node, handlers.openMeeting);
    node.label = 'meeting';
    objects.push({ depth: 2, node });
  } else {
    const g = new Graphics();
    roomTiles(g, 0, 0, 3, 3, mix(skin.room.floorA, 0x4a7a4a, 0.4));
    const { x: sx, y: sy } = tileToScreen(1, 1);
    tree(g, sx, sy + 6);
    objects.push({ depth: 2, node: g });
  }

  const first = floor * OFFICES_PER_FLOOR;
  building.offices.slice(first, first + OFFICES_PER_FLOOR).forEach((office, index) => {
    const slot = OFFICE_SLOTS[index];
    const node = new Container();
    const g = new Graphics();
    roomTiles(g, slot.x, slot.y, 3, 3, mix(skin.room.floorA, toNumber(office.color), 0.55));
    const desk = tileToScreen(slot.x + 1, slot.y + 1);
    isoBox(g, desk.x, desk.y, skin.furniture.wood, { height: 12, w: TILE_W * 0.8, h: TILE_H * 0.8 });
    node.addChild(g);
    const person = character(office.agent.body, 2);
    const spot = tileToScreen(slot.x + 1.6, slot.y + 1.6);
    person.position.set(spot.x, spot.y);
    node.addChild(person);
    const caption = label(office.name, { size: 10 });
    caption.position.set(desk.x, desk.y - 60);
    node.addChild(caption);
    if (status[office.agent.id]) {
      const bubble = bubbleFor(status[office.agent.id]);
      bubble.position.set(spot.x + 14, spot.y - 40);
      node.addChild(bubble);
    }
    makeClickable(node, () => handlers.openOffice(office.id));
    node.label = `office:${office.id}`;
    objects.push({ depth: slot.x + slot.y + 2, node });
  });

  const nextIndex = building.offices.length - first;
  if (nextIndex >= 0 && nextIndex < OFFICES_PER_FLOOR) {
    const slot = OFFICE_SLOTS[nextIndex];
    const node = new Container();
    const g = new Graphics();
    roomTiles(g, slot.x, slot.y, 3, 3, shade(skin.room.floorA, 0.6), true);
    node.addChild(g);
    const center = tileToScreen(slot.x + 1, slot.y + 1);
    const caption = label(t('+ Rentar oficina'), { size: 11 });
    caption.position.set(center.x, center.y);
    node.addChild(caption);
    makeClickable(node, () => handlers.addOffice(building.id));
    node.label = 'add-office';
    objects.push({ depth: slot.x + slot.y + 2, node });
  }

  for (const { node } of sortByDepth(objects)) world.addChild(node);
  roomOverlay(world, W, D, 46);
}

// ---------- Rooms: office, meeting room, town hall ----------
// layout: the room's movable furniture and colors (rooms.js); decor: { selectedId } in decorate mode.
export function buildOffice(world, { kind, title, agent, color, tasks, status, layout = defaultLayout(kind), decor = null }, handlers) {
  const W = 6;
  const D = 6;
  const H = 120;
  // In decorate mode nothing opens: clicks place and move furniture.
  if (decor) handlers = Object.fromEntries(Object.keys(handlers).map((k) => [k, () => {}]));
  const accent = toNumber(layout.wallColor ?? (kind === 'hall' ? skin.hall.wall : color || '#84a59d'));
  const amount = layout.wallColor ? 0.55 : kind === 'hall' ? 0.15 : kind === 'meeting' ? 0.18 : 0.28;
  const { T, L, R } = roomShell(world, {
    W,
    D,
    height: H,
    wallLeft: mix(skin.room.wallLeft, accent, amount),
    wallRight: mix(skin.room.wallRight, accent, amount),
    floorColor: layout.floorColor,
  });

  const wallDecor = new Graphics();
  if (kind === 'office') {
    wallShelf(wallDecor, T, R, 0.5, 74);
    wallFrame(wallDecor, L, T, 0.84, 58, { color: toNumber(color) });
  }
  if (kind === 'hall') {
    const light = { a: tileToScreen(0.6, 0.6), b: tileToScreen(3, 0.6), c: tileToScreen(3.6, 2.4), d: tileToScreen(1.2, 2.4) };
    wallWindow(wallDecor, T, R, 0.15, 0.55, 40, 96, { floorLight: light });
    wallFrame(wallDecor, L, T, 0.84, 60, { w: 0.1, h: 22 });
  }
  world.addChild(wallDecor);

  // Name plate on the right wall (the meeting room's wall is full; the HUD names it).
  if (kind !== 'meeting') {
    const plate = label(title, { size: 12 });
    const platePos = wallQuad(T, R, 0.8, 0.8, kind === 'hall' ? 96 : 108, kind === 'hall' ? 96 : 108);
    plate.position.set(platePos[0], platePos[1]);
    world.addChild(plate);
  }

  // Task board with post-its on the left wall.
  {
    const node = new Container();
    const g = new Graphics();
    outline(g.poly(wallQuad(L, T, 0.25, 0.8, 34, 96)).fill(0xc19a6b));
    g.poly(wallQuad(L, T, 0.28, 0.77, 38, 92)).fill(0xe9dcc9);
    tasks.slice(0, 12).forEach((task, i) => {
      const column = i % 4;
      const row = Math.floor(i / 4);
      const t1 = 0.31 + column * 0.115;
      const z1 = 80 - row * 16;
      const fill = task.color ? toNumber(task.color) : STATUS_COLORS[task.status] ?? 0xf6bd60;
      outline(g.poly(wallQuad(L, T, t1, t1 + 0.08, z1 - 11, z1)).fill(fill), 1);
    });
    node.addChild(g);
    const caption = label(t('Tablero ({count})', { count: tasks.length }), { size: 10 });
    const pos = wallQuad(L, T, 0.52, 0.52, 106, 106);
    caption.position.set(pos[0], pos[1]);
    node.addChild(caption);
    makeClickable(node, handlers.openBoard);
    node.label = 'board';
    world.addChild(node);
  }

  // Whiteboard and screen: clickable, they open the editor and the screen.
  const wallItem = (name, draw, captionText, captionAt, onTap) => {
    const node = new Container();
    const g = new Graphics();
    draw(g);
    node.addChild(g);
    const caption = label(captionText, { size: 9 });
    caption.position.set(captionAt[0], captionAt[1]);
    node.addChild(caption);
    makeClickable(node, onTap);
    node.label = name;
    world.addChild(node);
  };
  const screenFace = (g, quad) => {
    outline(g.poly(quad).fill(skin.furniture.screen));
    if (status) g.poly(quad).fill({ color: 0x8ecae6, alpha: 0.18 });
  };
  if (kind === 'meeting') {
    wallItem(
      'whiteboard',
      (g) => {
        outline(g.poly(wallQuad(T, R, 0.04, 0.3, 40, 92)).fill(0xf4f1de));
        g.poly(wallQuad(T, R, 0.04, 0.3, 40, 44)).fill(0x9aa0a6);
        g.poly(wallQuad(T, R, 0.07, 0.15, 74, 84)).fill(0xfde68a).poly(wallQuad(T, R, 0.17, 0.25, 70, 80)).fill(0xbfdbfe);
      },
      t('Pizarra'),
      wallQuad(T, R, 0.17, 0.17, 60, 60),
      handlers.openWhiteboard,
    );
    wallItem('screen', (g) => screenFace(g, wallQuad(T, R, 0.36, 0.58, 50, 88)), t('Pantalla'), wallQuad(T, R, 0.47, 0.47, 69, 69), handlers.openScreen);
  }
  if (kind === 'office') {
    wallItem('screen', (g) => screenFace(g, wallQuad(T, R, 0.12, 0.42, 46, 88)), t('Pantalla'), wallQuad(T, R, 0.27, 0.27, 67, 67), handlers.openScreen);
  }
  if (kind === 'hall') {
    wallItem('screen', (g) => screenFace(g, wallQuad(T, R, 0.63, 0.93, 28, 64)), t('Pantalla'), wallQuad(T, R, 0.78, 0.78, 46, 46), handlers.openScreen);
  }

  const objects = [];
  // Movable furniture. Rugs lie flat, under everything.
  for (const item of layout.items) {
    const g = new Graphics();
    const anchor = anchorOf(item);
    if (decor?.selectedId === item.id) {
      const { x: sx, y: sy } = tileToScreen(anchor.x, anchor.y);
      g.ellipse(sx, sy, 26, 13).fill({ color: 0x7ee081, alpha: 0.45 }).stroke({ width: 2, color: 0x2e7d32 });
    }
    const spot = tileToScreen(item.x, item.y);
    const sprite = packSprite(`furniture.${item.type}`, spot.x, spot.y);
    const node = sprite ? new Container() : g;
    if (sprite) node.addChild(g, sprite);
    else drawFurniture(g, item);
    node.label = `furniture:${item.id}`;
    objects.push({ depth: item.type === 'rug' ? -1 : anchor.x + anchor.y, node });
  }

  if (kind === 'office') {
    const node = new Container();
    const g = new Graphics();
    const { x: sx, y: sy } = tileToScreen(4.4, 0.4);
    isoBox(g, sx, sy, '#7d8597', { height: 58, w: TILE_W * 0.7, h: TILE_H * 0.7 });
    for (let i = 0; i < 3; i++) outline(g.poly([sx - 18, sy - 10 - i * 17, sx - 4, sy - 3 - i * 17, sx - 4, sy - 14 - i * 17, sx - 18, sy - 21 - i * 17]).fill(0x5c677d), 1);
    node.addChild(g);
    const caption = label(t('Archivero'), { size: 10 });
    caption.position.set(sx, sy - 80);
    node.addChild(caption);
    makeClickable(node, handlers.openFiles);
    node.label = 'cabinet';
    objects.push({ depth: 4.8, node });
  }

  if (kind !== 'meeting') {
    const node = new Container();
    const g = new Graphics();
    const spot = kind === 'office' ? { x: 5.1, y: 2.3 } : { x: 4.9, y: 2.6 };
    easel(g, spot.x, spot.y);
    node.addChild(g);
    const { x: sx, y: sy } = tileToScreen(spot.x, spot.y);
    const caption = label(t('Pizarra'), { size: 9 });
    caption.position.set(sx, sy - 84);
    node.addChild(caption);
    makeClickable(node, handlers.openWhiteboard);
    node.label = 'whiteboard';
    objects.push({ depth: spot.x + spot.y, node });
  }

  if (kind === 'meeting') {
    const g = new Graphics();
    meetingTable(g, 2.5, 2.5);
    objects.push({ depth: 5, node: g });
  } else {
    const g = new Graphics();
    workDesk(g, 2.5, 2.5);
    chair(g, 1.7, 2.6);
    objects.push({ depth: 5, node: g });
  }

  {
    const node = new Container();
    const person = character(agent.body, 4);
    const spot = kind === 'meeting' ? tileToScreen(4.4, 4.0) : tileToScreen(3.4, 3.4);
    person.position.set(spot.x, spot.y);
    node.addChild(person);
    const caption = label(agent.name, { size: 11 });
    caption.position.set(spot.x, spot.y - 86);
    node.addChild(caption);
    if (status) {
      const bubble = bubbleFor(status);
      bubble.position.set(spot.x + 26, spot.y - 66);
      node.addChild(bubble);
    }
    makeClickable(node, handlers.openChat);
    node.label = 'agent';
    objects.push({ depth: 6.8, node });
  }

  for (const { node } of sortByDepth(objects)) world.addChild(node);
  roomOverlay(world, W, D, H);
}
