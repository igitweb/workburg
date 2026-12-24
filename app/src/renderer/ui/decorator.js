// Decorate mode for a room: place furniture from the catalog, drag it around,
// remove it, and pick the floor and wall colors. Saved per room in city.json.
import { FURNITURE_CATALOG, defaultLayout, furnitureId } from '../iso/rooms.js';
import { h, toast } from './dom.js';
import { t } from '../i18n.js';

const MIN = 0.35;
const MAX = 5.65;
const snap = (value) => Math.round(value * 4) / 4;
const clamp = (value) => Math.max(MIN, Math.min(MAX, value));

export class Decorator {
  constructor({ scenes, getLayout, onChange, onExit }) {
    Object.assign(this, { scenes, getLayout, onChange, onExit });
    this.room = null; // { key, kind }
    this.layout = null;
    this.placing = null;
    this.selectedId = null;
    this.drag = null;
    this.onKey = (event) => {
      if (!this.active || event.target.closest?.('input, textarea, select')) return;
      if ((event.key === 'Delete' || event.key === 'Backspace') && this.selectedId) {
        event.preventDefault();
        this.removeSelected();
      }
      if (event.key === 'Escape') this.placing ? this.pick(null) : this.exit();
    };
  }

  get active() {
    return Boolean(this.room);
  }

  isDecorating(key) {
    return this.room?.key === key;
  }

  enter(room) {
    this.room = room;
    this.layout = structuredClone(this.getLayout(room));
    this.selectedId = null;
    this.placing = null;
    this.scenes.tileMode = {
      continuous: true,
      onDown: (p) => this.down(p),
      onMove: (p) => this.move(p),
      onUp: () => this.up(),
    };
    document.addEventListener('keydown', this.onKey);
    this.renderBar();
    this.onChange(this.layout, { save: false });
  }

  exit() {
    if (!this.room) return;
    this.room = null;
    this.scenes.tileMode = null;
    document.removeEventListener('keydown', this.onKey);
    document.getElementById('decobar')?.remove();
    this.onExit();
  }

  save() {
    this.onChange(this.layout, { save: true });
  }

  redraw() {
    this.onChange(this.layout, { save: false });
  }

  pick(type) {
    this.placing = type;
    this.renderBar();
  }

  // The closest piece within reach; a rug only when the point is on it and nothing else is near.
  nearest(p) {
    const pieces = this.layout.items
      .filter((i) => i.type !== 'rug')
      .map((i) => ({ item: i, distance: Math.hypot(i.x - p.x, i.y - p.y) }))
      .filter((c) => c.distance < 0.9)
      .sort((a, b) => a.distance - b.distance);
    if (pieces.length) return pieces[0].item;
    const rugs = this.layout.items.filter((i) => i.type === 'rug' && p.x >= i.x && p.x <= i.x + (i.w ?? 2.4) && p.y >= i.y && p.y <= i.y + (i.d ?? 2));
    return rugs.at(-1) ?? null;
  }

  down(p) {
    if (this.placing) {
      const item = { id: furnitureId(), type: this.placing, x: clamp(snap(p.x)), y: clamp(snap(p.y)) };
      if (item.type === 'rug') Object.assign(item, { w: 2.4, d: 2, x: clamp(snap(p.x - 1.2)), y: clamp(snap(p.y - 1)) });
      this.layout.items.push(item);
      this.selectedId = item.id;
      this.save();
      this.renderBar();
      return;
    }
    const item = this.nearest(p);
    this.selectedId = item?.id ?? null;
    this.drag = item ? { item, offset: { x: item.x - p.x, y: item.y - p.y }, moved: false } : null;
    this.renderBar();
    this.redraw();
  }

  move(p) {
    if (!this.drag) return;
    const { item, offset } = this.drag;
    const x = clamp(snap(p.x + offset.x));
    const y = clamp(snap(p.y + offset.y));
    if (x === item.x && y === item.y) return;
    item.x = x;
    item.y = y;
    this.drag.moved = true;
    this.redraw();
  }

  up() {
    if (this.drag?.moved) this.save();
    this.drag = null;
  }

  removeSelected() {
    if (!this.selectedId) return;
    this.layout.items = this.layout.items.filter((i) => i.id !== this.selectedId);
    this.selectedId = null;
    this.save();
    this.renderBar();
  }

  setColor(key, value) {
    this.layout[key] = value;
    this.save();
  }

  reset() {
    this.layout = defaultLayout(this.room.kind);
    this.selectedId = null;
    this.save();
    this.renderBar();
    toast(t('El cuarto volvió a como venía.'));
  }

  renderBar() {
    document.getElementById('decobar')?.remove();
    const colorField = (key, label, fallback) =>
      h(
        'label',
        { class: 'deco-color' },
        label,
        h('input', { type: 'color', value: this.layout[key] ?? fallback, 'data-test': `deco-${key}`, oninput: (e) => this.setColor(key, e.target.value) }),
        this.layout[key] ? h('button', { class: 'deco-clear', type: 'button', title: t('Color de la skin'), onclick: () => (this.setColor(key, null), this.renderBar()) }, '×') : null,
      );
    const hint = this.placing
      ? t('Toca el piso para poner: {item}. Esc para dejar de poner.', { item: FURNITURE_CATALOG.find((f) => f.id === this.placing).label })
      : this.selectedId
        ? t('Arrastra el mueble para moverlo · Supr o 🗑 para quitarlo.')
        : t('Elige un mueble para ponerlo, o toca uno del cuarto para moverlo.');
    const bar = h(
      'div',
      { id: 'decobar', class: 'buildbar', 'data-test': 'decobar' },
      h('div', { class: 'build-hint' }, hint),
      FURNITURE_CATALOG.map((item) =>
        h(
          'button',
          { class: `build-tool${this.placing === item.id ? ' active' : ''}`, 'data-test': `deco-${item.id}`, onclick: () => this.pick(this.placing === item.id ? null : item.id) },
          h('span', { class: 'build-icon' }, item.icon),
          h('span', {}, item.label),
        ),
      ),
      h('button', { class: 'build-tool', disabled: !this.selectedId, 'data-test': 'deco-remove', onclick: () => this.removeSelected() }, h('span', { class: 'build-icon' }, '🗑'), h('span', {}, t('Quitar'))),
      colorField('floorColor', t('Piso'), '#a47148'),
      colorField('wallColor', t('Muros'), '#e9c46a'),
      h('button', { class: 'pixel-btn small', 'data-test': 'deco-reset', onclick: () => this.reset() }, t('↺ Como venía')),
      h('button', { class: 'pixel-btn primary small', 'data-test': 'deco-done', onclick: () => this.exit() }, t('Listo')),
    );
    document.body.append(bar);
  }
}
