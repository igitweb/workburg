// Whiteboards: one per room (an office, a building's meeting room, the town
// hall). Each lives in ~/.office/boards/<key>.json; pasted or dropped images
// are copied to ~/.office/boards/<key>/. Agents read a board through
// describeBoard (text + images) and can add notes and arrows to it.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { dataDir } from './store.js';
import { t } from './i18n.js';

const boardsDir = path.join(dataDir, 'boards');
const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const MAX_ASSET_BYTES = 15 * 1024 * 1024;
const MAX_IMAGES_FOR_AGENT = 6;
const NOTE_COLORS = ['#fde68a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff', '#fed7aa'];

const safeKey = (key) => {
  if (!/^[\w-]+$/.test(String(key))) throw new Error('Invalid board key');
  return String(key);
};
const boardFile = (key) => path.join(boardsDir, `${safeKey(key)}.json`);
export const assetDir = (key) => path.join(boardsDir, safeKey(key));

export function emptyBoard() {
  return { version: 1, items: [] };
}

export function loadBoard(key) {
  try {
    const board = JSON.parse(fs.readFileSync(boardFile(key), 'utf8'));
    return { ...emptyBoard(), ...board, items: Array.isArray(board.items) ? board.items : [] };
  } catch {
    return emptyBoard();
  }
}

export function saveBoard(key, board) {
  fs.mkdirSync(boardsDir, { recursive: true });
  const clean = { version: 1, items: (board.items ?? []).filter((item) => item && item.id && item.type) };
  fs.writeFileSync(boardFile(key), JSON.stringify(clean, null, 2));
  return clean;
}

// Saves a pasted or dropped image; returns the stored file name.
export function addAsset(key, { name, data }) {
  const ext = path.extname(name || '').toLowerCase();
  if (!IMAGE_TYPES[ext]) throw new Error(t('Solo se aceptan imágenes PNG, JPG, GIF o WebP.'));
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length > MAX_ASSET_BYTES) throw new Error(t('La imagen pesa más de 15 MB.'));
  fs.mkdirSync(assetDir(key), { recursive: true });
  const file = `${randomUUID().slice(0, 8)}${ext}`;
  fs.writeFileSync(path.join(assetDir(key), file), buffer);
  return file;
}

// Absolute path of a board asset, refusing anything outside its folder.
export function assetPath(key, file) {
  const dir = path.resolve(assetDir(key));
  const target = path.resolve(dir, file);
  if (!target.startsWith(dir + path.sep)) throw new Error('Path outside the board folder');
  return target;
}

function insideFolder(folder, relativePath) {
  const root = path.resolve(folder);
  const target = path.resolve(root, relativePath);
  if (!target.startsWith(root + path.sep)) throw new Error('Path outside the folder');
  return target;
}

// ---------- What an agent sees ----------
const center = (item) => ({ x: item.x + (item.w ?? 0) / 2, y: item.y + (item.h ?? 0) / 2 });
const inside = (point, box) => point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
const TYPE_NAMES = { note: 'note', text: 'text', rect: 'box', ellipse: 'circle', frame: 'frame', sketch: 'sketch', image: 'image', link: 'link', file: 'file' };

function itemLine(item) {
  const parts = [`[${item.id}] ${TYPE_NAMES[item.type] ?? item.type}`];
  if (item.text) parts.push(`"${String(item.text).replace(/\s+/g, ' ').trim()}"`);
  if (item.type === 'link' && item.url) parts.push(`url: ${item.url}`);
  if (item.type === 'file' && item.path) parts.push(`file: ${item.path}`);
  if (item.type === 'image') parts.push(item.path ? `(image file in the folder: ${item.path}, attached below)` : '(image attached below)');
  if (item.type === 'sketch') parts.push('(freehand drawing)');
  if (item.author && item.author !== 'user') parts.push(`(added by ${item.author})`);
  return parts.join(' ');
}

// A text description of the board (frames, items in reading order, arrows)
// plus the board's own images, ready to return from an MCP tool.
export function describeBoard(key, board, { folder } = {}) {
  const items = board.items.filter((i) => i.type !== 'arrow');
  const arrows = board.items.filter((i) => i.type === 'arrow');
  if (!items.length && !arrows.length) return { text: 'The whiteboard is empty.', images: [] };
  const byReading = (a, b) => a.y - b.y || a.x - b.x;
  const frames = items.filter((i) => i.type === 'frame').sort(byReading);
  const frameOf = new Map();
  for (const item of items) {
    if (item.type === 'frame') continue;
    const owner = frames.find((f) => inside(center(item), f));
    if (owner) frameOf.set(item.id, owner.id);
  }
  const lines = ['Whiteboard contents (positions are on a canvas; y grows downward). Items are listed top to bottom, left to right.'];
  for (const frame of frames) {
    lines.push('', `Frame [${frame.id}] "${frame.text || 'untitled'}" contains:`);
    const members = items.filter((i) => frameOf.get(i.id) === frame.id).sort(byReading);
    lines.push(...(members.length ? members.map((i) => `  - ${itemLine(i)}`) : ['  (nothing)']));
  }
  const loose = items.filter((i) => i.type !== 'frame' && !frameOf.has(i.id)).sort(byReading);
  if (loose.length) lines.push('', frames.length ? 'Outside any frame:' : 'Items:', ...loose.map((i) => `  - ${itemLine(i)}`));
  if (arrows.length) {
    const name = (id) => {
      const target = items.find((i) => i.id === id);
      return target ? `[${id}]${target.text ? ` "${String(target.text).slice(0, 40)}"` : ` ${TYPE_NAMES[target.type]}`}` : 'an empty spot';
    };
    lines.push('', 'Arrows (connections):');
    for (const arrow of arrows) lines.push(`  - ${name(arrow.from)} → ${name(arrow.to)}${arrow.text ? ` (label: "${arrow.text}")` : ''}`);
  }
  const images = [];
  for (const item of items.filter((i) => i.type === 'image').sort(byReading)) {
    if (images.length >= MAX_IMAGES_FOR_AGENT) {
      lines.push('', `(More images on the board were left out; only the first ${MAX_IMAGES_FOR_AGENT} are attached.)`);
      break;
    }
    try {
      const file = item.src ? assetPath(key, item.src) : item.path && folder ? insideFolder(folder, item.path) : null;
      if (!file) continue;
      const mimeType = IMAGE_TYPES[path.extname(file).toLowerCase()];
      images.push({ id: item.id, mimeType, data: fs.readFileSync(file).toString('base64') });
    } catch {}
  }
  if (folder) lines.push('', `Files and images marked "file in the folder" are relative to ${folder}.`);
  return { text: lines.join('\n'), images };
}

// Notes and arrows an agent adds. Notes go in a column to the right of the
// existing content, or next to the item named in "near".
export function addFromAgent(board, { notes = [], arrows = [] }, author) {
  const items = board.items;
  const right = items.reduce((max, i) => Math.max(max, i.x + (i.w ?? 0)), 0);
  let column = { x: items.length ? right + 60 : 0, y: items.length ? Math.min(...items.map((i) => i.y)) : 0 };
  const added = [];
  // A free spot for a 180x120 note: next to its target (right, below, left,
  // above, then farther out), never on top of another item.
  const W = 180;
  const H = 120;
  const overlaps = (x, y) => items.some((i) => i.type !== 'arrow' && i.type !== 'frame' && x < i.x + (i.w ?? 0) + 16 && x + W + 16 > i.x && y < i.y + (i.h ?? 0) + 16 && y + H + 16 > i.y);
  const freeNear = (near) => {
    for (let ring = 1; ring <= 6; ring++) {
      const gap = 30 + (ring - 1) * (W + 30);
      const options = [
        { x: near.x + near.w + gap, y: near.y },
        { x: near.x, y: near.y + near.h + 30 + (ring - 1) * (H + 30) },
        { x: near.x - W - gap, y: near.y },
        { x: near.x, y: near.y - H - 30 - (ring - 1) * (H + 30) },
      ];
      const spot = options.find((o) => !overlaps(o.x, o.y));
      if (spot) return spot;
    }
    return { x: near.x + near.w + 30, y: near.y + near.h + 30 };
  };
  notes.forEach((note, index) => {
    const near = note.near && items.find((i) => i.id === note.near);
    while (!near && overlaps(column.x, column.y)) column = { x: column.x, y: column.y + 150 };
    const position = near ? freeNear({ x: near.x, y: near.y, w: near.w ?? W, h: near.h ?? H }) : { ...column };
    const item = {
      id: `n-${randomUUID().slice(0, 6)}`,
      type: 'note',
      x: Math.round(position.x),
      y: Math.round(position.y),
      w: 180,
      h: 120,
      text: String(note.text ?? '').slice(0, 2000),
      color: NOTE_COLORS.includes(note.color) ? note.color : NOTE_COLORS[(items.length + index) % NOTE_COLORS.length],
      author,
    };
    if (!near) column = { x: column.x, y: column.y + 150 };
    items.push(item);
    added.push(item.id);
  });
  const errors = [];
  for (const arrow of arrows) {
    const exists = (id) => items.some((i) => i.id === id && i.type !== 'arrow');
    if (!exists(arrow.from) || !exists(arrow.to)) {
      errors.push(`Arrow ${arrow.from} → ${arrow.to}: unknown id.`);
      continue;
    }
    const item = { id: `a-${randomUUID().slice(0, 6)}`, type: 'arrow', from: arrow.from, to: arrow.to, text: arrow.label ? String(arrow.label).slice(0, 200) : '', color: '#1f2937', author, x: 0, y: 0 };
    items.push(item);
    added.push(item.id);
  }
  return { added, errors };
}
