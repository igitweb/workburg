// Isometric scenes: the city, a building's floor and an office (or the town hall).
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, TextureStyle } from 'pixi.js';
import {
  TILE_H,
  TILE_W,
  character,
  diamond,
  isoBox,
  label,
  makeClickable,
  pointerState,
  shade,
  speechBubble,
  tileToScreen,
  tree,
  windows,
} from './draw.js';

const CITY_SIZE = 11;
const HALL_TILE = { x: 5, y: 5 };
const OFFICE_SLOTS = [
  { x: 4, y: 0 },
  { x: 7, y: 0 },
  { x: 4, y: 4 },
  { x: 7, y: 4 },
  { x: 0, y: 4 },
];
const STATUS_COLORS = { pending: 0xf6bd60, in_progress: 0x8ecae6, completed: 0x90be6d };

export class SceneManager {
  async init(host) {
    TextureStyle.defaultOptions.scaleMode = 'nearest';
    this.app = new Application();
    await this.app.init({ resizeTo: host, background: '#14162a', antialias: false, roundPixels: true, resolution: window.devicePixelRatio || 1, autoDensity: true });
    host.appendChild(this.app.canvas);
    this.world = new Container();
    this.app.stage.addChild(this.world);
    // Effects (messengers walking between buildings) survive redraws of the same view.
    this.fx = new Container();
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

  setupCamera() {
    let dragStart = null;
    const stage = this.app.stage;
    stage.on('pointerdown', (event) => {
      dragStart = { x: event.global.x, y: event.global.y, worldX: this.world.x, worldY: this.world.y };
      pointerState.dragged = false;
    });
    stage.on('globalpointermove', (event) => {
      if (!dragStart) return;
      const dx = event.global.x - dragStart.x;
      const dy = event.global.y - dragStart.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) pointerState.dragged = true;
      if (pointerState.dragged) this.world.position.set(dragStart.worldX + dx, dragStart.worldY + dy);
    });
    const endDrag = () => {
      dragStart = null;
      setTimeout(() => (pointerState.dragged = false), 0);
    };
    stage.on('pointerup', endDrag);
    stage.on('pointerupoutside', endDrag);
    this.app.canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
        const next = Math.max(0.5, Math.min(3, this.world.scale.x * factor));
        const rect = this.app.canvas.getBoundingClientRect();
        const mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top };
        const before = this.world.toLocal(mouse);
        this.world.scale.set(next);
        const after = this.world.toGlobal(before);
        this.world.x += mouse.x - after.x;
        this.world.y += mouse.y - after.y;
      },
      { passive: false },
    );
  }

  // Redrawing the same view (same key) keeps the camera where the user left it.
  show(build, { zoom = 1, key } = {}) {
    this.world.removeChild(this.fx);
    this.world.removeChildren().forEach((child) => child.destroy({ children: true }));
    build(this.world);
    if (key !== this.lastKey) this.fx.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.world.addChild(this.fx);
    if (key && key === this.lastKey) return;
    this.lastKey = key;
    this.world.scale.set(zoom);
    const bounds = this.world.getLocalBounds();
    this.world.position.set(
      this.app.screen.width / 2 - (bounds.x + bounds.width / 2) * zoom,
      this.app.screen.height / 2 - (bounds.y + bounds.height / 2) * zoom,
    );
  }
}

// A messenger walks between two tiles of the current view (key: 'city' or a building floor).
SceneManager.prototype.messenger = function messenger({ key = 'city', from, to, body, text }) {
  if (this.lastKey !== key) return false;
  const walker = new Container();
  walker.addChild(character(body, 2));
  if (text) {
    const note = label(text.length > 22 ? `${text.slice(0, 21)}…` : text, { size: 8 });
    note.position.set(0, -52);
    walker.addChild(note);
  }
  this.fx.addChild(walker);
  // Walk in an L along the grid, like following the streets.
  const corner = { x: to.x, y: from.y };
  const legs = [[from, corner], [corner, to]];
  const speed = 2.2; // tiles per second
  let leg = 0;
  let t = 0;
  const tick = (ticker) => {
    if (walker.destroyed) return this.app.ticker.remove(tick);
    const [a, b] = legs[leg];
    const length = Math.max(0.01, Math.abs(b.x - a.x) + Math.abs(b.y - a.y));
    t += (ticker.deltaMS / 1000) * speed / length;
    if (t >= 1) {
      t = 0;
      leg += 1;
      if (leg >= legs.length) {
        this.app.ticker.remove(tick);
        walker.destroy({ children: true });
        return;
      }
      return;
    }
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const p = tileToScreen(x, y);
    walker.position.set(p.x, p.y - Math.abs(Math.sin(performance.now() / 90)) * 2);
  };
  this.app.ticker.add(tick);
  return true;
};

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

// ---------- City ----------
export function buildCity(world, { city, freePlots, status }, handlers) {
  const ground = new Graphics();
  const isRoad = (x, y) => (x === 4 || x === 6 || y === 4 || y === 6) && !(x === 5 && y === 5);
  const freeKeys = new Set(freePlots.map((p) => `${p.x},${p.y}`));
  const buildingKeys = new Set(city.buildings.map((b) => `${b.tile.x},${b.tile.y}`));

  for (let y = 0; y < CITY_SIZE; y++) {
    for (let x = 0; x < CITY_SIZE; x++) {
      const { x: sx, y: sy } = tileToScreen(x, y);
      let color = (x + y) % 2 ? 0x5a8f4e : 0x548a49;
      if (isRoad(x, y)) color = 0x6c6f7f;
      if (x === 5 && y === 5) color = 0xc9b79c;
      if (freeKeys.has(`${x},${y}`)) color = 0x9c7a54;
      diamond(ground, sx, sy, color, { stroke: 0x0d0e17 });
      if (isRoad(x, y) && (x === 5 || y === 5)) {
        ground.rect(sx - 3, sy - 1, 6, 2).fill(0xf4f1de);
      }
    }
  }
  world.addChild(ground);

  const objects = [];

  // Decorative trees on a fixed pattern of empty tiles (future parks).
  const decor = new Graphics();
  for (let y = 0; y < CITY_SIZE; y++) {
    for (let x = 0; x < CITY_SIZE; x++) {
      const key = `${x},${y}`;
      if (isRoad(x, y) || freeKeys.has(key) || buildingKeys.has(key) || (x === 5 && y === 5)) continue;
      if ((x * 7 + y * 3) % 5 !== 0) continue;
      const { x: sx, y: sy } = tileToScreen(x, y);
      const g = new Graphics();
      tree(g, sx, sy);
      objects.push({ depth: x + y, node: g });
    }
  }
  decor.destroy();

  // Town hall.
  {
    const node = new Container();
    const g = new Graphics();
    const { x: sx, y: sy } = tileToScreen(HALL_TILE.x, HALL_TILE.y);
    isoBox(g, sx, sy, '#e9e3d5', { height: 54, w: TILE_W * 0.92, h: TILE_H * 0.92 });
    // Columns on the front faces.
    for (let i = 0; i < 3; i++) {
      g.rect(sx - 24 + i * 9, sy - 30 + i * 4.5, 3, 26).fill(0xbdb3a0);
      g.rect(sx + 6 + i * 9, sy - 21 - i * 4.5 + 9, 3, 26).fill(0xbdb3a0);
    }
    // Roof and flag.
    g.poly([sx - 30, sy - 54, sx, sy - 82, sx + 30, sy - 54, sx, sy - 40]).fill(0x8d3b2f).stroke({ width: 2, color: 0x0d0e17 });
    g.rect(sx - 1, sy - 104, 2, 24).fill(0x2b2b2b);
    g.poly([sx + 1, sy - 104, sx + 16, sy - 99, sx + 1, sy - 94]).fill(0xf2cc8f);
    node.addChild(g);
    const caption = label('ALCALDÍA', { size: 11 });
    caption.position.set(sx, sy - 118);
    node.addChild(caption);
    if (status.mayor) {
      const bubble = speechBubble(status.mayor === 'permission' ? '!' : '…', status.mayor === 'permission' ? 0xf28482 : 0xf2cc8f);
      bubble.position.set(sx + 26, sy - 70);
      node.addChild(bubble);
    }
    makeClickable(node, handlers.openHall);
    node.label = 'hall';
    objects.push({ depth: HALL_TILE.x + HALL_TILE.y, node });
  }

  // Company buildings.
  for (const building of city.buildings) {
    const node = new Container();
    const g = new Graphics();
    const { x: sx, y: sy } = tileToScreen(building.tile.x, building.tile.y);
    const floors = Math.max(2, Math.min(8, building.offices.length + 1));
    const height = 26 + floors * 16;
    isoBox(g, sx, sy, building.color, { height, w: TILE_W * 0.86, h: TILE_H * 0.86 });
    windows(g, sx, sy, { height, floors, w: TILE_W * 0.86, h: TILE_H * 0.86 });
    // Door on the left face.
    g.poly([sx - 10, sy + 9, sx - 3, sy + 12.5, sx - 3, sy + 0.5, sx - 10, sy - 3]).fill(0x2a2d45);
    node.addChild(g);
    const caption = label(building.name, { size: 11 });
    caption.position.set(sx, sy - height - 26);
    node.addChild(caption);
    const officeAgents = [building.director?.id, ...building.offices.map((o) => o.agent.id)];
    const flagged = officeAgents.find((id) => status[id] === 'permission') ? 'permission' : officeAgents.find((id) => status[id]) ? 'working' : null;
    if (flagged) {
      const bubble = speechBubble(flagged === 'permission' ? '!' : '…', flagged === 'permission' ? 0xf28482 : 0xf2cc8f);
      bubble.position.set(sx + 24, sy - height - 4);
      node.addChild(bubble);
    }
    makeClickable(node, () => handlers.openBuilding(building.id));
    node.label = `building:${building.id}`;
    objects.push({ depth: building.tile.x + building.tile.y, node });
  }

  // Empty lots with a "for sale" sign.
  for (const plot of freePlots) {
    const node = new Container();
    const g = new Graphics();
    const { x: sx, y: sy } = tileToScreen(plot.x, plot.y);
    g.rect(sx - 1, sy - 26, 2, 22).fill(0x6b4226);
    g.rect(sx - 13, sy - 34, 26, 14).fill(0xf4f1de).stroke({ width: 2, color: 0x0d0e17 });
    g.rect(sx - 1, sy - 32, 2, 10).fill(0x2e7d32);
    g.rect(sx - 5, sy - 28, 10, 2).fill(0x2e7d32);
    node.addChild(g);
    makeClickable(node, () => handlers.buildOnPlot(plot));
    node.label = `plot:${plot.x},${plot.y}`;
    objects.push({ depth: plot.x + plot.y, node });
  }

  for (const { node } of sortByDepth(objects)) world.addChild(node);
}

// ---------- Building floor ----------
export function buildBuilding(world, { building, floor = 0, status }, handlers) {
  const ground = new Graphics();
  const W = 10;
  const D = 8;
  for (let y = 0; y < D; y++) {
    for (let x = 0; x < W; x++) {
      const { x: sx, y: sy } = tileToScreen(x, y);
      diamond(ground, sx, sy, (x + y) % 2 ? 0x3a3d5c : 0x35385a, { stroke: 0x0d0e17 });
    }
  }
  world.addChild(ground);
  const { T, R } = drawBackWalls(world, W, D, shade(building.color, 0.6), 46);
  const floorSign = label(`Piso ${floor + 1}`, { size: 10 });
  const signPos = wallQuad(T, R, 0.85, 0.85, 30, 30);
  floorSign.position.set(signPos[0], signPos[1]);
  world.addChild(floorSign);

  const objects = [];

  if (floor === 0) {
    // Meeting room with the general director.
    const node = new Container();
    const g = new Graphics();
    drawRoomFloor(g, 0, 0, 3, 3, 0x56607a);
    const { x: sx, y: sy } = tileToScreen(1, 1);
    isoBox(g, sx, sy, '#6b4226', { height: 14, w: TILE_W * 1.6, h: TILE_H * 1.6 });
    node.addChild(g);
    const director = character(building.director.body, 2);
    const spot = tileToScreen(0.4, 1.9);
    director.position.set(spot.x, spot.y);
    node.addChild(director);
    const caption = label('Sala de juntas', { size: 10 });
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
    // Upper floors: a lounge where the meeting room is downstairs.
    const g = new Graphics();
    drawRoomFloor(g, 0, 0, 3, 3, 0x4a5a4a);
    const { x: sx, y: sy } = tileToScreen(1, 1);
    tree(g, sx, sy + 6);
    objects.push({ depth: 2, node: g });
  }

  const first = floor * OFFICES_PER_FLOOR;
  building.offices.slice(first, first + OFFICES_PER_FLOOR).forEach((office, index) => {
    const slot = OFFICE_SLOTS[index];
    const node = new Container();
    const g = new Graphics();
    drawRoomFloor(g, slot.x, slot.y, 3, 3, parseInt(office.color.slice(1), 16));
    const desk = tileToScreen(slot.x + 1, slot.y + 1);
    isoBox(g, desk.x, desk.y, '#8d6e63', { height: 12, w: TILE_W * 0.8, h: TILE_H * 0.8 });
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
    drawRoomFloor(g, slot.x, slot.y, 3, 3, 0x2a2d45, true);
    node.addChild(g);
    const center = tileToScreen(slot.x + 1, slot.y + 1);
    const caption = label('+ Rentar oficina', { size: 11, color: 0xf2cc8f });
    caption.position.set(center.x, center.y);
    node.addChild(caption);
    makeClickable(node, () => handlers.addOffice(building.id));
    node.label = 'add-office';
    objects.push({ depth: slot.x + slot.y + 2, node });
  }

  for (const { node } of sortByDepth(objects)) world.addChild(node);
}

function drawRoomFloor(g, x0, y0, w, d, color, dashed = false) {
  for (let y = y0; y < y0 + d; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const { x: sx, y: sy } = tileToScreen(x, y);
      diamond(g, sx, sy, (x + y) % 2 ? color : shade(`#${color.toString(16).padStart(6, '0')}`, 0.92), { stroke: dashed ? 0xf2cc8f : 0x0d0e17 });
    }
  }
}

// Corners of a W x D floor and its two back walls.
function floorCorners(W, D) {
  const top = tileToScreen(0, 0);
  const left = tileToScreen(0, D - 1);
  const right = tileToScreen(W - 1, 0);
  return {
    T: { x: top.x, y: top.y - TILE_H / 2 },
    L: { x: left.x - TILE_W / 2, y: left.y },
    R: { x: right.x + TILE_W / 2, y: right.y },
  };
}

function drawBackWalls(world, W, D, color, height) {
  const { T, L, R } = floorCorners(W, D);
  const g = new Graphics();
  g.poly([L.x, L.y, T.x, T.y, T.x, T.y - height, L.x, L.y - height]).fill(shade(`#${color.toString(16).padStart(6, '0')}`, 0.85)).stroke({ width: 2, color: 0x0d0e17 });
  g.poly([T.x, T.y, R.x, R.y, R.x, R.y - height, T.x, T.y - height]).fill(color).stroke({ width: 2, color: 0x0d0e17 });
  world.addChild(g);
  return { T, L, R };
}

function wallQuad(from, to, t1, t2, z1, z2) {
  const at = (t, z) => [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - z];
  return [...at(t1, z1), ...at(t2, z1), ...at(t2, z2), ...at(t1, z2)];
}

// ---------- Office / town hall ----------
export function buildOffice(world, { kind, title, agent, color, tasks, status }, handlers) {
  const W = 6;
  const D = 6;
  const ground = new Graphics();
  for (let y = 0; y < D; y++) {
    for (let x = 0; x < W; x++) {
      const { x: sx, y: sy } = tileToScreen(x, y);
      diamond(ground, sx, sy, (x + y) % 2 ? 0xa47148 : 0x9a6a43, { stroke: 0x0d0e17 });
    }
  }
  world.addChild(ground);
  const wallColor = kind === 'hall' ? 0xd8cfbf : kind === 'meeting' ? shade(color, 0.75) : parseInt((color || '#84a59d').slice(1), 16);
  const { T, L, R } = drawBackWalls(world, W, D, wallColor, 120);

  // Name plate on the right wall.
  const plate = label(title, { size: 12 });
  const platePos = wallQuad(T, R, kind === 'meeting' ? 0.86 : 0.8, kind === 'meeting' ? 0.86 : 0.8, kind === 'meeting' ? 112 : 108, 0);
  plate.position.set(platePos[0], platePos[1]);
  // The meeting room's wall is full (whiteboard and screen); the HUD already names it.
  if (kind !== 'meeting') world.addChild(plate);

  // Task board with post-its on the left wall.
  {
    const node = new Container();
    const g = new Graphics();
    g.poly(wallQuad(L, T, 0.25, 0.8, 34, 96)).fill(0xc19a6b).stroke({ width: 3, color: 0x5c3d2e });
    g.poly(wallQuad(L, T, 0.28, 0.77, 38, 92)).fill(0xe9dcc9);
    tasks.slice(0, 12).forEach((task, i) => {
      const column = i % 4;
      const row = Math.floor(i / 4);
      const t1 = 0.31 + column * 0.115;
      const z1 = 80 - row * 16;
      const fill = task.color ? parseInt(task.color.slice(1), 16) : STATUS_COLORS[task.status] ?? 0xf6bd60;
      g.poly(wallQuad(L, T, t1, t1 + 0.08, z1 - 11, z1)).fill(fill).stroke({ width: 1, color: 0x0d0e17 });
    });
    node.addChild(g);
    const caption = label(`Tablero (${tasks.length})`, { size: 10 });
    const pos = wallQuad(L, T, 0.52, 0.52, 106, 106);
    caption.position.set(pos[0], pos[1]);
    node.addChild(caption);
    makeClickable(node, handlers.openBoard);
    node.label = 'board';
    world.addChild(node);
  }

  if (kind === 'meeting') {
    // Whiteboard and screen on the right wall (phase 3).
    const g = new Graphics();
    g.poly(wallQuad(T, R, 0.04, 0.3, 40, 92)).fill(0xf4f1de).stroke({ width: 3, color: 0x7d8597 });
    g.poly(wallQuad(T, R, 0.36, 0.58, 50, 88)).fill(0x1b1d2b).stroke({ width: 3, color: 0x0d0e17 });
    world.addChild(g);
    const whiteboard = label('Pizarra · fase 3', { size: 9, color: 0x5c677d });
    const wbPos = wallQuad(T, R, 0.17, 0.17, 66, 66);
    whiteboard.position.set(wbPos[0], wbPos[1]);
    world.addChild(whiteboard);
    const screenCaption = label('Pantalla · fase 3', { size: 9, color: 0x9aa0c3 });
    const sPos = wallQuad(T, R, 0.47, 0.47, 69, 69);
    screenCaption.position.set(sPos[0], sPos[1]);
    world.addChild(screenCaption);
  }

  if (kind === 'office') {
    // Screen on the right wall (phase 3).
    const screen = new Graphics();
    screen.poly(wallQuad(T, R, 0.12, 0.42, 46, 88)).fill(0x1b1d2b).stroke({ width: 3, color: 0x0d0e17 });
    world.addChild(screen);
    const screenCaption = label('Pantalla · fase 3', { size: 9, color: 0x9aa0c3 });
    const screenPos = wallQuad(T, R, 0.27, 0.27, 67, 67);
    screenCaption.position.set(screenPos[0], screenPos[1]);
    world.addChild(screenCaption);
  }

  const objects = [];

  if (kind === 'office') {
    const node = new Container();
    const g = new Graphics();
    const { x: sx, y: sy } = tileToScreen(4.4, 0.4);
    isoBox(g, sx, sy, '#7d8597', { height: 58, w: TILE_W * 0.7, h: TILE_H * 0.7 });
    for (let i = 0; i < 3; i++) g.poly([sx - 18, sy - 10 - i * 17, sx - 4, sy - 3 - i * 17, sx - 4, sy - 14 - i * 17, sx - 18, sy - 21 - i * 17]).fill(0x5c677d).stroke({ width: 1, color: 0x0d0e17 });
    node.addChild(g);
    const caption = label('Archivero', { size: 10 });
    caption.position.set(sx, sy - 80);
    node.addChild(caption);
    makeClickable(node, handlers.openFiles);
    node.label = 'cabinet';
    objects.push({ depth: 4.8, node });
  }

  // Desk with a monitor (or the meeting table), and the agent.
  if (kind === 'meeting') {
    const g = new Graphics();
    const { x: sx, y: sy } = tileToScreen(2.5, 2.5);
    for (const [cx, cy] of [[1.4, 1.6], [1.4, 3.4], [3.6, 1.4], [1.6, 4.2]]) {
      const c = tileToScreen(cx, cy);
      isoBox(g, c.x, c.y, '#3d405b', { height: 10, w: 16, h: 8 });
    }
    isoBox(g, sx, sy, '#6b4226', { height: 20, w: TILE_W * 2.4, h: TILE_H * 1.8 });
    objects.push({ depth: 5, node: g });
  } else {
    const g = new Graphics();
    const { x: sx, y: sy } = tileToScreen(2.5, 2.5);
    isoBox(g, sx, sy, '#8d6e63', { height: 22, w: TILE_W * 1.5, h: TILE_H * 1.1 });
    isoBox(g, sx - 6, sy - 26, '#2b2d42', { height: 16, w: 18, h: 9 });
    objects.push({ depth: 5, node: g });
  }
  {

    const node = new Container();
    const person = character(agent.body, 4);
    const spot = kind === 'meeting' ? tileToScreen(4.4, 4.0) : tileToScreen(3.4, 3.4);
    person.position.set(spot.x, spot.y);
    node.addChild(person);
    const caption = label(agent.name, { size: 11, color: 0xf2cc8f });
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
}
