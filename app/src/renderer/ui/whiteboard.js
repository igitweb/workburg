// Whiteboard: an infinite canvas for laying out ideas (notes, text, boxes,
// circles, frames, arrows, freehand sketches, images, links and files). The
// room's agent reads it with read_whiteboard and can add notes and arrows.
import { closeModal, h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

const COLORS = ['#fde68a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff', '#fed7aa', '#ffffff', '#1f2937'];
const TOOLS = [
  { id: 'select', icon: '🖐', label: t('Mover'), key: 'v' },
  { id: 'note', icon: '🗒', label: t('Nota'), key: 'n' },
  { id: 'text', icon: '🔤', label: t('Texto'), key: 't' },
  { id: 'rect', icon: '⬜', label: t('Caja'), key: 'r' },
  { id: 'ellipse', icon: '⚪', label: t('Círculo'), key: 'o' },
  { id: 'frame', icon: '🖼', label: t('Marco'), key: 'f' },
  { id: 'arrow', icon: '➡', label: t('Flecha'), key: 'a' },
  { id: 'pencil', icon: '✏', label: t('Boceto'), key: 'p' },
  { id: 'image', icon: '🏞', label: t('Imagen'), key: 'i' },
  { id: 'link', icon: '🔗', label: t('Link'), key: 'l' },
  { id: 'file', icon: '📄', label: t('Archivo'), key: 'd' },
];
const DEFAULT_SIZE = { note: [180, 120], text: [220, 40], rect: [180, 110], ellipse: [150, 110], frame: [420, 300], link: [240, 56], file: [220, 52], image: [260, 180] };
const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
const TEXT_TYPES = new Set(['note', 'text', 'rect', 'ellipse', 'frame', 'link']);
const uid = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

let active = null; // the open whiteboard, if any

export function boardIsOpen(key) {
  return active?.key === key;
}

// An agent changed the board: show it at once.
export function boardChanged(key, board) {
  if (active?.key === key) active.replace(board);
}

export async function openWhiteboard({ key, title, agentName, onSend, onOpenUrl, onOpenFile }) {
  active?.close();
  const board = await window.office.loadBoard({ key });
  active = new Whiteboard({ key, title, agentName, board, onSend, onOpenUrl, onOpenFile });
  return active;
}

export function closeWhiteboard() {
  active?.close();
}

export const currentWhiteboard = () => active;

class Whiteboard {
  constructor({ key, title, agentName, board, onSend, onOpenUrl, onOpenFile }) {
    Object.assign(this, { key, title, agentName, board, onSend, onOpenUrl, onOpenFile });
    this.tool = 'select';
    this.color = COLORS[0];
    this.selected = new Set();
    this.view = { x: 80, y: 80, scale: 1 };
    this.undoStack = [];
    this.redoStack = [];
    this.editing = null;
    this.build();
    this.fitView();
    this.render();
  }

  // ---------- Frame ----------
  build() {
    this.toolbar = h('div', { class: 'wb-tools' });
    this.viewport = h('div', { class: 'wb-viewport', 'data-test': 'wb-viewport', tabindex: '0' });
    this.world = h('div', { class: 'wb-world' });
    this.viewport.append(this.world);
    this.sendBar = h('div', { class: 'wb-send hidden' });
    this.root = h(
      'div',
      { class: 'wb-overlay', 'data-test': 'whiteboard' },
      h(
        'div',
        { class: 'wb-header' },
        h('div', { class: 'wb-title' }, `🧑‍🏫 ${t('Pizarra · {title}', { title: this.title })}`),
        this.toolbar,
        h(
          'div',
          { class: 'wb-actions' },
          h('button', { class: 'pixel-btn small', title: t('Deshacer (⌘Z)'), onclick: () => this.undo() }, '↶'),
          h('button', { class: 'pixel-btn small', title: t('Rehacer (⇧⌘Z)'), onclick: () => this.redo() }, '↷'),
          h('button', { class: 'pixel-btn small', title: t('Ver todo'), onclick: () => this.fitView(true) }, '⤢'),
          h('button', { class: 'pixel-btn small primary', 'data-test': 'wb-send', onclick: () => this.toggleSend() }, `📨 ${t('Enviar a {agent}', { agent: this.agentName })}`),
          h('button', { class: 'pixel-btn small', title: t('Cerrar'), 'data-test': 'wb-close', onclick: () => this.close() }, '×'),
        ),
      ),
      this.viewport,
      this.sendBar,
      h('div', { class: 'wb-hint' }, t('Doble clic para escribir · Supr borra · arrastra imágenes o pega del portapapeles · rueda o pellizco: zoom · dos dedos o arrastrar el fondo: mover')),
    );
    document.body.append(this.root);
    this.renderToolbar();
    this.bindEvents();
    this.viewport.focus();
  }

  renderToolbar() {
    this.toolbar.replaceChildren(
      ...TOOLS.map((tool) =>
        h(
          'button',
          { class: `wb-tool${this.tool === tool.id ? ' active' : ''}`, title: `${tool.label} (${tool.key.toUpperCase()})`, 'data-test': `wb-tool-${tool.id}`, onclick: () => this.pickTool(tool.id) },
          h('span', {}, tool.icon),
          h('small', {}, tool.label),
        ),
      ),
      h(
        'div',
        { class: 'wb-colors' },
        COLORS.map((color) =>
          h('button', { class: `wb-color${this.color === color ? ' active' : ''}`, style: `background:${color}`, title: t('Color'), onclick: () => this.pickColor(color) }),
        ),
      ),
    );
  }

  pickTool(tool) {
    this.finishEditing();
    if (tool === 'image') return this.pickImage();
    if (tool === 'link') return this.askLink();
    if (tool === 'file') return this.pickFile();
    this.tool = tool;
    this.viewport.dataset.tool = tool;
    this.renderToolbar();
  }

  pickColor(color) {
    this.color = color;
    if (this.selected.size) {
      this.commit(() => {
        for (const item of this.selectedItems()) item.color = color;
      });
    }
    this.renderToolbar();
  }

  close() {
    this.finishEditing();
    this.flushSave();
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    if (active === this) active = null;
  }

  // ---------- Data ----------
  item(id) {
    return this.board.items.find((i) => i.id === id);
  }

  selectedItems() {
    return this.board.items.filter((i) => this.selected.has(i.id));
  }

  // Every change goes through here: undo history, redraw and save.
  commit(change) {
    this.undoStack.push(JSON.stringify(this.board.items));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
    change();
    this.render();
    this.scheduleSave();
  }

  undo() {
    if (!this.undoStack.length) return;
    this.redoStack.push(JSON.stringify(this.board.items));
    this.board.items = JSON.parse(this.undoStack.pop());
    this.selected.clear();
    this.render();
    this.scheduleSave();
  }

  redo() {
    if (!this.redoStack.length) return;
    this.undoStack.push(JSON.stringify(this.board.items));
    this.board.items = JSON.parse(this.redoStack.pop());
    this.selected.clear();
    this.render();
    this.scheduleSave();
  }

  replace(board) {
    if (this.editing) this.finishEditing();
    this.undoStack.push(JSON.stringify(this.board.items));
    this.board = board;
    this.render();
  }

  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), 300);
  }

  flushSave() {
    if (!this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    window.office.saveBoard({ key: this.key, board: this.board }).catch((error) => toast(t('No se pudo guardar la pizarra: {error}', { error: error.message }), 'warn'));
  }

  add(item) {
    const full = { id: uid(item.type[0]), author: 'user', ...item };
    this.commit(() => this.board.items.push(full));
    this.selected = new Set([full.id]);
    this.render();
    return full;
  }

  remove(ids) {
    this.commit(() => {
      this.board.items = this.board.items.filter((i) => !ids.has(i.id) && !(i.type === 'arrow' && (ids.has(i.from) || ids.has(i.to))));
    });
    this.selected.clear();
    this.render();
  }

  // ---------- View ----------
  toWorld(clientX, clientY) {
    const rect = this.viewport.getBoundingClientRect();
    return { x: (clientX - rect.left - this.view.x) / this.view.scale, y: (clientY - rect.top - this.view.y) / this.view.scale };
  }

  viewCenter() {
    const rect = this.viewport.getBoundingClientRect();
    return this.toWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  applyView() {
    this.world.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.scale})`;
    this.viewport.style.backgroundPosition = `${this.view.x}px ${this.view.y}px`;
    this.viewport.style.backgroundSize = `${24 * this.view.scale}px ${24 * this.view.scale}px`;
  }

  zoomAt(factor, clientX, clientY) {
    const before = this.toWorld(clientX, clientY);
    this.view.scale = Math.max(0.2, Math.min(3, this.view.scale * factor));
    const rect = this.viewport.getBoundingClientRect();
    this.view.x = clientX - rect.left - before.x * this.view.scale;
    this.view.y = clientY - rect.top - before.y * this.view.scale;
    this.applyView();
  }

  fitView(animate = false) {
    const items = this.board.items.filter((i) => i.type !== 'arrow');
    const rect = this.viewport.getBoundingClientRect();
    if (!items.length) {
      this.view = { x: rect.width / 2 - 200, y: rect.height / 2 - 150, scale: 1 };
    } else {
      const minX = Math.min(...items.map((i) => i.x));
      const minY = Math.min(...items.map((i) => i.y));
      const maxX = Math.max(...items.map((i) => i.x + i.w));
      const maxY = Math.max(...items.map((i) => i.y + i.h));
      const scale = Math.max(0.2, Math.min(1.2, Math.min((rect.width - 120) / (maxX - minX || 1), (rect.height - 120) / (maxY - minY || 1))));
      this.view = { scale, x: rect.width / 2 - ((minX + maxX) / 2) * scale, y: rect.height / 2 - ((minY + maxY) / 2) * scale };
    }
    this.world.classList.toggle('animate', animate);
    this.applyView();
    setTimeout(() => this.world.classList.remove('animate'), 250);
  }

  // ---------- Drawing ----------
  render() {
    const svg = this.svg('svg', { class: 'wb-links', width: 1, height: 1 });
    const defs = this.svg('defs');
    for (const color of new Set(['#1f2937', ...this.board.items.filter((i) => i.type === 'arrow').map((i) => i.color || '#1f2937')])) {
      const marker = this.svg('marker', { id: `head-${color.slice(1)}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
      marker.append(this.svg('path', { d: 'M0,0 L10,5 L0,10 z', fill: color }));
      defs.append(marker);
    }
    svg.append(defs);
    const nodes = [];
    // Frames first so they sit behind everything else.
    const ordered = [...this.board.items.filter((i) => i.type === 'frame'), ...this.board.items.filter((i) => i.type !== 'frame' && i.type !== 'arrow')];
    for (const item of ordered) nodes.push(this.itemNode(item));
    for (const arrow of this.board.items.filter((i) => i.type === 'arrow')) this.drawArrow(svg, arrow);
    if (this.preview) svg.append(this.preview);
    this.world.replaceChildren(...nodes, svg);
    this.applyView();
  }

  svg(tag, attrs = {}) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }

  itemNode(item) {
    const node = h('div', {
      class: `wb-item wb-${item.type}${this.selected.has(item.id) ? ' selected' : ''}${item.author && item.author !== 'user' ? ' by-agent' : ''}`,
      'data-id': item.id,
      'data-test': `wb-item-${item.type}`,
      style: `left:${item.x}px;top:${item.y}px;width:${item.w}px;height:${item.h}px;--c:${item.color || '#fde68a'}`,
    });
    if (item.type === 'sketch') {
      const svg = this.svg('svg', { width: item.w, height: item.h, viewBox: `0 0 ${item.w} ${item.h}` });
      svg.append(this.svg('polyline', { points: item.points.map(([x, y]) => `${x},${y}`).join(' '), fill: 'none', stroke: item.color || '#1f2937', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      node.append(svg);
    } else if (item.type === 'image') {
      node.append(h('img', { src: this.imageUrl(item), draggable: 'false', alt: item.text || '' }));
    } else if (item.type === 'link') {
      node.append(h('span', { class: 'wb-icon' }, '🔗'), h('div', { class: 'wb-label' }, h('div', { class: 'wb-text-body' }, item.text || item.url), h('small', {}, item.url)));
    } else if (item.type === 'file') {
      node.append(h('span', { class: 'wb-icon' }, '📄'), h('div', { class: 'wb-label' }, h('div', { class: 'wb-text-body' }, item.path.split('/').pop()), h('small', {}, item.path)));
    } else if (item.type === 'frame') {
      node.append(h('div', { class: 'wb-frame-title wb-text-body' }, item.text || t('Marco')));
    } else {
      node.append(h('div', { class: 'wb-text-body' }, item.text ?? ''));
    }
    if (item.author && item.author !== 'user') node.append(h('span', { class: 'wb-author' }, `✨ ${item.author}`));
    if (this.selected.has(item.id) && this.selected.size === 1) node.append(h('div', { class: 'wb-handle', 'data-handle': 'resize' }));
    return node;
  }

  imageUrl(item) {
    if (item.path) return `office-asset://folder/${encodeURIComponent(this.key)}/${item.path.split('/').map(encodeURIComponent).join('/')}`;
    return `office-asset://board/${encodeURIComponent(this.key)}/${encodeURIComponent(item.src)}`;
  }

  // An arrow runs between the edges of two items (or free points).
  endPoint(id, point, toward) {
    const item = id && this.item(id);
    if (!item) return point ?? toward;
    const c = { x: item.x + item.w / 2, y: item.y + item.h / 2 };
    const dx = toward.x - c.x;
    const dy = toward.y - c.y;
    if (!dx && !dy) return c;
    const ratio = Math.min(Math.abs(item.w / 2 / (dx || 1e-9)), Math.abs(item.h / 2 / (dy || 1e-9)));
    return { x: c.x + dx * Math.min(ratio, 1), y: c.y + dy * Math.min(ratio, 1) };
  }

  arrowEnds(arrow) {
    const centerOf = (id, point) => {
      const item = id && this.item(id);
      return item ? { x: item.x + item.w / 2, y: item.y + item.h / 2 } : point;
    };
    const a = centerOf(arrow.from, arrow.fromPoint);
    const b = centerOf(arrow.to, arrow.toPoint);
    if (!a || !b) return null;
    return { a: this.endPoint(arrow.from, arrow.fromPoint, b), b: this.endPoint(arrow.to, arrow.toPoint, a) };
  }

  drawArrow(svg, arrow) {
    const ends = this.arrowEnds(arrow);
    if (!ends) return;
    const color = arrow.color || '#1f2937';
    const selected = this.selected.has(arrow.id);
    const group = this.svg('g', { class: `wb-arrow${selected ? ' selected' : ''}`, 'data-id': arrow.id, 'data-test': 'wb-item-arrow' });
    group.append(this.svg('line', { x1: ends.a.x, y1: ends.a.y, x2: ends.b.x, y2: ends.b.y, stroke: 'transparent', 'stroke-width': 14 }));
    group.append(this.svg('line', { x1: ends.a.x, y1: ends.a.y, x2: ends.b.x, y2: ends.b.y, stroke: selected ? '#2563eb' : color, 'stroke-width': 3, 'marker-end': `url(#head-${color.slice(1)})` }));
    if (arrow.text) {
      const label = this.svg('text', { x: (ends.a.x + ends.b.x) / 2, y: (ends.a.y + ends.b.y) / 2 - 6, 'text-anchor': 'middle', class: 'wb-arrow-label' });
      label.textContent = arrow.text;
      group.append(label);
    }
    svg.append(group);
  }

  // ---------- Input ----------
  hit(target) {
    const node = target.closest?.('[data-id]');
    return node ? this.item(node.dataset.id) : null;
  }

  itemAt(point, except) {
    const candidates = this.board.items.filter((i) => i.type !== 'arrow' && i.id !== except && point.x >= i.x && point.x <= i.x + i.w && point.y >= i.y && point.y <= i.y + i.h);
    return candidates.find((i) => i.type !== 'frame') ?? candidates[0] ?? null;
  }

  bindEvents() {
    const vp = this.viewport;
    vp.addEventListener('pointerdown', (event) => this.pointerDown(event));
    vp.addEventListener('dblclick', (event) => this.doubleClick(event));
    vp.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const mouseWheel = event.deltaMode === 1 || (event.deltaX === 0 && Math.abs(event.wheelDeltaY) >= 120 && event.wheelDeltaY % 120 === 0);
        if (event.ctrlKey) this.zoomAt(Math.exp(-event.deltaY / 100), event.clientX, event.clientY);
        else if (mouseWheel) this.zoomAt(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX, event.clientY);
        else {
          this.view.x -= event.deltaX;
          this.view.y -= event.deltaY;
          this.applyView();
        }
      },
      { passive: false },
    );
    vp.addEventListener('dragover', (event) => event.preventDefault());
    vp.addEventListener('drop', (event) => {
      event.preventDefault();
      const at = this.toWorld(event.clientX, event.clientY);
      for (const file of event.dataTransfer.files) this.addImageFile(file, at);
      const url = event.dataTransfer.getData('text/uri-list');
      if (!event.dataTransfer.files.length && url) this.addLink(url, '', at);
    });
    vp.addEventListener('paste', (event) => this.paste(event));
    this.onKey = (event) => this.keyDown(event);
    document.addEventListener('keydown', this.onKey);
  }

  pointerDown(event) {
    if (this.editing && event.target.closest('[contenteditable]')) return;
    this.finishEditing();
    this.viewport.focus();
    const start = this.toWorld(event.clientX, event.clientY);
    const screenStart = { x: event.clientX, y: event.clientY };
    const panOnly = event.button === 1 || (event.button === 0 && event.altKey);
    let move = null;
    let up = null;

    if (panOnly || (this.tool === 'select' && !this.hit(event.target))) {
      if (!event.shiftKey) this.selected.clear();
      this.render();
      const origin = { ...this.view };
      move = (e) => {
        this.view.x = origin.x + e.clientX - screenStart.x;
        this.view.y = origin.y + e.clientY - screenStart.y;
        this.applyView();
      };
    } else if (this.tool === 'select') {
      const item = this.hit(event.target);
      if (event.target.dataset.handle === 'resize') {
        const before = JSON.stringify(this.board.items);
        const original = { w: item.w, h: item.h };
        let changed = false;
        move = (e) => {
          const p = this.toWorld(e.clientX, e.clientY);
          item.w = Math.max(40, Math.round(original.w + p.x - start.x));
          item.h = Math.max(30, Math.round(original.h + p.y - start.y));
          changed = true;
          this.render();
        };
        up = () => changed && this.pushHistory(before);
      } else {
        if (event.shiftKey) this.selected.has(item.id) ? this.selected.delete(item.id) : this.selected.add(item.id);
        else if (!this.selected.has(item.id)) this.selected = new Set([item.id]);
        this.render();
        const moving = this.movingSet();
        const origins = new Map(moving.map((i) => [i.id, { x: i.x, y: i.y }]));
        const before = JSON.stringify(this.board.items);
        let changed = false;
        move = (e) => {
          const p = this.toWorld(e.clientX, e.clientY);
          for (const i of moving) {
            i.x = Math.round(origins.get(i.id).x + p.x - start.x);
            i.y = Math.round(origins.get(i.id).y + p.y - start.y);
          }
          changed = true;
          this.render();
        };
        up = () => changed && this.pushHistory(before);
      }
    } else if (['note', 'text', 'rect', 'ellipse', 'frame'].includes(this.tool)) {
      const type = this.tool;
      const [w, hh] = DEFAULT_SIZE[type];
      const color = type === 'frame' || type === 'text' ? (this.color === COLORS[0] ? '#1f2937' : this.color) : this.color;
      let box = null;
      move = (e) => {
        const p = this.toWorld(e.clientX, e.clientY);
        if (Math.abs(p.x - start.x) + Math.abs(p.y - start.y) < 8) return;
        box = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
        this.preview = this.svg('rect', { ...box, x: box.x, y: box.y, width: box.w, height: box.h, fill: 'none', stroke: '#2563eb', 'stroke-dasharray': '6 4', 'stroke-width': 2 });
        this.render();
      };
      up = () => {
        this.preview = null;
        const geometry = box && box.w > 30 && box.h > 24 ? box : { x: start.x - w / 2, y: start.y - hh / 2, w, h: hh };
        const created = this.add({ type, ...this.round(geometry), color, text: type === 'frame' ? t('Marco') : '' });
        this.pickTool('select');
        if (type !== 'frame') this.startEditing(created);
      };
    } else if (this.tool === 'arrow') {
      const from = this.itemAt(start);
      move = (e) => {
        const p = this.toWorld(e.clientX, e.clientY);
        const a = from ? this.endPoint(from.id, null, p) : start;
        this.preview = this.svg('line', { x1: a.x, y1: a.y, x2: p.x, y2: p.y, stroke: '#2563eb', 'stroke-width': 3, 'stroke-dasharray': '6 4' });
        this.render();
      };
      up = (e) => {
        this.preview = null;
        const p = this.toWorld(e.clientX, e.clientY);
        if (Math.hypot(p.x - start.x, p.y - start.y) < 12) return this.render();
        const to = this.itemAt(p, from?.id);
        this.add({ type: 'arrow', x: 0, y: 0, w: 0, h: 0, from: from?.id ?? null, to: to?.id ?? null, fromPoint: from ? null : this.round(start), toPoint: to ? null : this.round(p), color: this.color === COLORS[0] ? '#1f2937' : this.color, text: '' });
      };
    } else if (this.tool === 'pencil') {
      const points = [[start.x, start.y]];
      move = (e) => {
        const p = this.toWorld(e.clientX, e.clientY);
        points.push([p.x, p.y]);
        this.preview = this.svg('polyline', { points: points.map(([x, y]) => `${x},${y}`).join(' '), fill: 'none', stroke: this.sketchColor(), 'stroke-width': 3, 'stroke-linecap': 'round' });
        this.render();
      };
      up = () => {
        this.preview = null;
        if (points.length < 2) return this.render();
        const minX = Math.min(...points.map((p) => p[0])) - 4;
        const minY = Math.min(...points.map((p) => p[1])) - 4;
        const maxX = Math.max(...points.map((p) => p[0])) + 4;
        const maxY = Math.max(...points.map((p) => p[1])) + 4;
        this.add({ type: 'sketch', x: Math.round(minX), y: Math.round(minY), w: Math.round(maxX - minX), h: Math.round(maxY - minY), color: this.sketchColor(), points: points.map(([x, y]) => [Math.round(x - minX), Math.round(y - minY)]) });
        this.selected.clear();
        this.render();
      };
    }

    const onMove = (e) => move?.(e);
    const onUp = (e) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      up?.(e);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  sketchColor() {
    return this.color === COLORS[0] || this.color === '#ffffff' ? '#1f2937' : this.color;
  }

  round(box) {
    return Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Math.round(v)]));
  }

  // Moving a frame carries what is inside it.
  movingSet() {
    const set = new Map(this.selectedItems().filter((i) => i.type !== 'arrow').map((i) => [i.id, i]));
    for (const frame of [...set.values()].filter((i) => i.type === 'frame')) {
      for (const item of this.board.items) {
        if (item.type === 'arrow' || item.id === frame.id) continue;
        const cx = item.x + item.w / 2;
        const cy = item.y + item.h / 2;
        if (cx >= frame.x && cx <= frame.x + frame.w && cy >= frame.y && cy <= frame.y + frame.h) set.set(item.id, item);
      }
    }
    return [...set.values()];
  }

  pushHistory(before) {
    this.undoStack.push(before);
    this.redoStack = [];
    this.scheduleSave();
  }

  doubleClick(event) {
    const item = this.hit(event.target);
    if (!item) {
      if (this.tool === 'select') {
        const at = this.toWorld(event.clientX, event.clientY);
        const [w, hh] = DEFAULT_SIZE.note;
        this.startEditing(this.add({ type: 'note', x: Math.round(at.x - w / 2), y: Math.round(at.y - hh / 2), w, h: hh, color: this.color === '#1f2937' ? COLORS[0] : this.color, text: '' }));
      }
      return;
    }
    if (item.type === 'file') return this.onOpenFile?.(item.path);
    if (item.type === 'link' && !event.altKey) return this.onOpenUrl?.(item.url);
    if (item.type === 'arrow' || TEXT_TYPES.has(item.type)) this.startEditing(item);
  }

  startEditing(item) {
    this.render();
    if (item.type === 'arrow') {
      return this.askText(t('Texto de la flecha'), item.text, (text) => this.commit(() => (item.text = text)));
    }
    const body = this.world.querySelector(`[data-id="${item.id}"] .wb-text-body`);
    if (!body) return;
    this.editing = { item, body, before: item.text ?? '' };
    body.contentEditable = 'plaintext-only';
    body.focus();
    const range = document.createRange();
    range.selectNodeContents(body);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  finishEditing() {
    if (!this.editing) return;
    const { item, body, before } = this.editing;
    this.editing = null;
    const text = body.innerText.replace(/\n$/, '');
    body.contentEditable = 'false';
    if (text !== before) {
      this.undoStack.push(JSON.stringify(this.board.items.map((i) => (i.id === item.id ? { ...i, text: before } : i))));
      item.text = text;
      this.scheduleSave();
    }
    if (!text && (item.type === 'note' || item.type === 'text')) this.remove(new Set([item.id]));
    else this.render();
  }

  keyDown(event) {
    if (!this.root.isConnected || document.querySelector('.modal-backdrop')) return;
    if (this.editing) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.finishEditing();
      }
      return;
    }
    if (event.target.closest?.('textarea, input')) return;
    const meta = event.metaKey || event.ctrlKey;
    if (meta && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      return event.shiftKey ? this.redo() : this.undo();
    }
    if (meta && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      this.selected = new Set(this.board.items.map((i) => i.id));
      return this.render();
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.selected.size) {
      event.preventDefault();
      return this.remove(new Set(this.selected));
    }
    if (event.key === 'Escape') {
      if (this.selected.size) {
        this.selected.clear();
        return this.render();
      }
      return this.close();
    }
    if (event.key === 'Enter' && this.selected.size === 1) {
      event.preventDefault();
      return this.startEditing(this.selectedItems()[0]);
    }
    if (!meta && !event.altKey) {
      const tool = TOOLS.find((entry) => entry.key === event.key.toLowerCase());
      if (tool) this.pickTool(tool.id);
    }
  }

  // ---------- Images, links, files ----------
  async addImageFile(file, at = this.viewCenter()) {
    if (!IMAGE_EXT.test(file.name) && !file.type.startsWith('image/')) return toast(t('Solo se pueden soltar imágenes PNG, JPG, GIF o WebP.'), 'warn');
    const ext = (file.name.match(/\.\w+$/)?.[0] ?? `.${file.type.split('/')[1] || 'png'}`).toLowerCase();
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    try {
      const src = await window.office.addBoardAsset({ key: this.key, name: `image${ext}`, data });
      const size = await this.imageSize(URL.createObjectURL(file));
      this.add({ type: 'image', ...size, x: Math.round(at.x - size.w / 2), y: Math.round(at.y - size.h / 2), src, text: file.name });
    } catch (error) {
      toast(error.message, 'warn');
    }
  }

  imageSize(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 320 / img.width, 240 / img.height);
        resolve({ w: Math.round(img.width * scale), h: Math.round(img.height * scale) });
        URL.revokeObjectURL(url);
      };
      img.onerror = () => resolve({ w: 260, h: 180 });
      img.src = url;
    });
  }

  pickImage() {
    const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', multiple: true });
    input.addEventListener('change', () => [...input.files].forEach((file, i) => this.addImageFile(file, { x: this.viewCenter().x + i * 30, y: this.viewCenter().y + i * 30 })));
    input.click();
  }

  addLink(url, text, at = this.viewCenter()) {
    const [w, hh] = DEFAULT_SIZE.link;
    this.add({ type: 'link', x: Math.round(at.x - w / 2), y: Math.round(at.y - hh / 2), w, h: hh, url, text: text || '', color: '#ffffff' });
  }

  askLink() {
    const url = h('input', { type: 'url', placeholder: 'https://…', 'data-test': 'wb-link-url' });
    const text = h('input', { type: 'text', placeholder: t('Título (opcional)') });
    const submit = () => {
      let value = url.value.trim();
      if (!value) return;
      if (!/^https?:\/\//.test(value)) value = `https://${value}`;
      closeModal();
      this.addLink(value, text.value.trim());
    };
    openModal(
      h(
        'form',
        { class: 'form', onsubmit: (e) => (e.preventDefault(), submit()) },
        h('h2', {}, `🔗 ${t('Agregar link')}`),
        h('label', {}, t('Dirección'), url),
        h('label', {}, t('Título'), text),
        h('div', { class: 'form-actions' }, h('button', { type: 'button', class: 'pixel-btn', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary', 'data-test': 'wb-link-add' }, t('Agregar'))),
      ),
    );
  }

  askText(title, value, onDone) {
    const input = h('input', { type: 'text', value: value ?? '' });
    openModal(
      h(
        'form',
        { class: 'form', onsubmit: (e) => (e.preventDefault(), closeModal(), onDone(input.value.trim())) },
        h('h2', {}, title),
        input,
        h('div', { class: 'form-actions' }, h('button', { type: 'button', class: 'pixel-btn', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary' }, t('Listo'))),
      ),
    );
  }

  async pickFile(relativePath = '') {
    let listing;
    try {
      listing = await window.office.listRoomFiles({ key: this.key, path: relativePath });
    } catch (error) {
      return toast(t('No se pudo abrir la carpeta: {error}', { error: error.message }), 'warn');
    }
    const up = relativePath ? relativePath.split('/').slice(0, -1).join('/') : null;
    openModal(
      h(
        'div',
        { class: 'form' },
        h('h2', {}, `📄 ${t('Agregar un archivo de la carpeta')}`),
        h('p', { class: 'muted' }, relativePath ? `/${relativePath}` : t('Raíz de la carpeta')),
        h(
          'div',
          { class: 'wb-file-list' },
          up !== null ? h('button', { class: 'file-row', onclick: () => this.pickFile(up) }, h('span', { class: 'file-icon' }, '⬆'), h('span', { class: 'file-name' }, '..')) : null,
          listing.entries.map((entry) =>
            h(
              'button',
              {
                class: 'file-row',
                'data-test': 'wb-file-row',
                onclick: () => {
                  if (entry.isDir) return this.pickFile(entry.path);
                  closeModal();
                  this.addFolderFile(entry.path.split(/[\\/]/).join('/'));
                },
              },
              h('span', { class: 'file-icon' }, entry.isDir ? '📁' : IMAGE_EXT.test(entry.name) ? '🏞' : '📄'),
              h('span', { class: 'file-name' }, entry.name),
            ),
          ),
        ),
        h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', onclick: closeModal }, t('Cerrar'))),
      ),
      { wide: true },
    );
  }

  async addFolderFile(path, at = this.viewCenter()) {
    if (IMAGE_EXT.test(path)) {
      const item = { type: 'image', path, text: path.split('/').pop() };
      const size = await this.imageSize(this.imageUrl(item));
      return this.add({ ...item, ...size, x: Math.round(at.x - size.w / 2), y: Math.round(at.y - size.h / 2) });
    }
    const [w, hh] = DEFAULT_SIZE.file;
    this.add({ type: 'file', path, x: Math.round(at.x - w / 2), y: Math.round(at.y - hh / 2), w, h: hh, color: '#ffffff' });
  }

  paste(event) {
    if (this.editing) return;
    const files = [...event.clipboardData.files];
    if (files.length) {
      event.preventDefault();
      files.forEach((file) => this.addImageFile(file));
      return;
    }
    const text = event.clipboardData.getData('text/plain').trim();
    if (!text) return;
    event.preventDefault();
    if (/^https?:\/\/\S+$/.test(text)) return this.addLink(text, '');
    const at = this.viewCenter();
    const [w, hh] = DEFAULT_SIZE.note;
    this.add({ type: 'note', x: Math.round(at.x - w / 2), y: Math.round(at.y - hh / 2), w, h: hh, color: this.color === '#1f2937' ? COLORS[0] : this.color, text: text.slice(0, 2000) });
  }

  // ---------- Send to the agent ----------
  toggleSend() {
    if (!this.sendBar.classList.contains('hidden')) return this.sendBar.classList.add('hidden');
    const input = h('textarea', { rows: 2, placeholder: t('¿Qué quieres que {agent} haga con la pizarra? Ej.: «Arma la presentación con lo del marco Ideas»', { agent: this.agentName }), 'data-test': 'wb-send-text' });
    const submit = () => {
      const goal = input.value.trim();
      if (!goal) return input.focus();
      this.flushSave();
      this.sendBar.classList.add('hidden');
      this.onSend?.(goal);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submit();
      }
    });
    this.sendBar.replaceChildren(
      h('div', { class: 'wb-send-intro' }, t('{agent} leerá la pizarra completa (notas, flechas, marcos, imágenes, links y archivos), te dirá lo que entendió y esperará tu visto bueno antes de empezar.', { agent: this.agentName })),
      h('div', { class: 'wb-send-row' }, input, h('button', { class: 'pixel-btn primary', 'data-test': 'wb-send-go', onclick: submit }, t('Enviar'))),
    );
    this.sendBar.classList.remove('hidden');
    input.focus();
  }
}
