// Build mode, SimCity-style: a toolbar to lay streets, place buildings, parks
// and decoration, move things and demolish. The left button builds (drag to
// lay a street); the right button pans the camera.
import { canPlaceBuilding, occupant } from '../../main/cityMap.js';
import { closeModal, h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

export const TOOLS = [
  { id: 'road', icon: '🛣', label: t('Calle'), hint: t('Arrastra para trazar calles.') },
  { id: 'building', icon: '🏢', label: t('Edificio'), hint: t('Elige un terreno junto a una calle.') },
  { id: 'tree', icon: '🌳', label: t('Árbol'), decor: true },
  { id: 'pine', icon: '🌲', label: t('Pino'), decor: true },
  { id: 'bush', icon: '🌿', label: t('Arbusto'), decor: true },
  { id: 'park', icon: '🏞', label: t('Parque'), decor: true },
  { id: 'pond', icon: '💧', label: t('Lago'), decor: true },
  { id: 'flowers', icon: '🌷', label: t('Flores'), decor: true },
  { id: 'plaza', icon: '🟫', label: t('Plaza'), decor: true },
  { id: 'fountain', icon: '⛲', label: t('Fuente'), decor: true },
  { id: 'bench', icon: '🪑', label: t('Banca'), decor: true },
  { id: 'lamp', icon: '💡', label: t('Farola'), decor: true },
  { id: 'statue', icon: '🗿', label: t('Estatua'), decor: true },
  { id: 'parking', icon: '🅿', label: t('Estacionamiento'), decor: true },
  { id: 'move', icon: '✋', label: t('Mover'), hint: t('Toca un edificio o la alcaldía y luego su nuevo lugar.') },
  { id: 'clear', icon: '🧹', label: t('Demoler'), hint: t('Quita calles y decoración. Los edificios se quitan de la ciudad sin tocar su carpeta.') },
];

export class Builder {
  constructor({ scenes, getCity, applySnapshot, onPlaceBuilding, onExit }) {
    this.scenes = scenes;
    this.getCity = getCity;
    this.applySnapshot = applySnapshot;
    this.onPlaceBuilding = onPlaceBuilding;
    this.onExit = onExit;
    this.tool = null;
    this.moving = null; // { kind: 'building'|'hall', buildingId? }
    this.painted = new Set();
  }

  get active() {
    return Boolean(this.tool);
  }

  enter(tool = 'road') {
    this.setTool(tool);
  }

  exit() {
    this.tool = null;
    this.moving = null;
    this.scenes.tileMode = null;
    this.scenes.drawCursor(null);
    document.getElementById('buildbar')?.remove();
    this.onExit();
  }

  setTool(tool) {
    this.tool = tool;
    this.moving = null;
    this.scenes.tileMode = {
      validate: (tile) => this.isValid(tile),
      onDown: (tile) => this.down(tile),
      onMove: (tile) => this.tool === 'road' && this.paint(tile),
      onUp: () => this.painted.clear(),
    };
    this.renderBar();
  }

  // Short instructions live in the toolbar, so they never pile up as toasts.
  say(text) {
    const hint = document.querySelector('#buildbar .build-hint');
    if (hint) hint.textContent = text;
  }

  isValid(tile) {
    const city = this.getCity();
    const here = occupant(city, tile.x, tile.y);
    switch (this.tool) {
      case 'road':
        return !here;
      case 'building':
        return canPlaceBuilding(city, tile.x, tile.y).ok;
      case 'move':
        if (!this.moving) return here?.kind === 'building' || here?.kind === 'hall';
        return this.moving.kind === 'hall' ? !here || here.kind === 'hall' : canPlaceBuilding(city, tile.x, tile.y, { ignoreBuildingId: this.moving.buildingId }).ok;
      case 'clear':
        return Boolean(here) && here.kind !== 'hall';
      default:
        return !here;
    }
  }

  async edit(edit, { quiet } = {}) {
    const result = await window.office.editMap(edit);
    this.applySnapshot(result.snapshot);
    if (!result.ok && !quiet) toast(t(result.reason), 'warn');
    return result;
  }

  async paint(tile) {
    const key = `${tile.x},${tile.y}`;
    if (this.painted.has(key)) return;
    this.painted.add(key);
    if (!this.isValid(tile)) return;
    await this.edit({ op: 'road', tiles: [tile] }, { quiet: true });
  }

  async down(tile) {
    const city = this.getCity();
    const here = occupant(city, tile.x, tile.y);
    const tool = TOOLS.find((entry) => entry.id === this.tool);
    if (this.tool === 'road') return this.paint(tile);
    if (tool?.decor) return this.edit({ op: 'decor', type: this.tool, x: tile.x, y: tile.y });
    if (this.tool === 'building') {
      const check = canPlaceBuilding(city, tile.x, tile.y);
      if (!check.ok) return toast(t(check.reason), 'warn');
      return this.onPlaceBuilding(tile);
    }
    if (this.tool === 'move') {
      if (!this.moving) {
        if (here?.kind === 'building') this.moving = { kind: 'building', buildingId: here.building.id, name: here.building.name };
        else if (here?.kind === 'hall') this.moving = { kind: 'hall', name: t('la alcaldía') };
        else return this.say(t('Toca un edificio o la alcaldía para moverlo.'));
        return this.say(t('¿A dónde llevamos {name}? Toca su nuevo terreno.', { name: this.moving.name }));
      }
      const moving = this.moving;
      this.moving = null;
      const result = await this.edit(moving.kind === 'hall' ? { op: 'moveHall', x: tile.x, y: tile.y } : { op: 'moveBuilding', buildingId: moving.buildingId, x: tile.x, y: tile.y });
      if (result.ok) this.say(t('Listo: {name} cambió de lugar.', { name: moving.name }));
      return;
    }
    if (this.tool === 'clear') {
      if (here?.kind === 'building') return this.confirmArchive(here.building);
      return this.edit({ op: 'clear', x: tile.x, y: tile.y });
    }
  }

  confirmArchive(building) {
    openModal(
      h(
        'div',
        { class: 'form' },
        h('h2', {}, t('¿Quitar {name} de la ciudad?', { name: building.name })),
        h('p', {}, t('El edificio desaparece del mapa junto con sus oficinas.')),
        h('p', { class: 'muted' }, t('Su carpeta ({folder}) y sus archivos no se tocan. Workburg guarda sus datos por si lo quieres de vuelta.', { folder: building.folder })),
        h(
          'div',
          { class: 'form-actions' },
          h('button', { class: 'pixel-btn', onclick: closeModal }, t('Cancelar')),
          h(
            'button',
            {
              class: 'pixel-btn danger',
              'data-test': 'archive-yes',
              onclick: async () => {
                closeModal();
                const result = await this.edit({ op: 'archiveBuilding', buildingId: building.id });
                if (result.ok) toast(t('{name} ya no está en la ciudad.', { name: building.name }));
              },
            },
            t('Quitar de la ciudad'),
          ),
        ),
      ),
    );
  }

  renderBar() {
    document.getElementById('buildbar')?.remove();
    const info = TOOLS.find((entry) => entry.id === this.tool);
    const bar = h(
      'div',
      { id: 'buildbar', class: 'buildbar', 'data-test': 'buildbar' },
      h('div', { class: 'build-hint' }, info?.hint ?? t('Toca un terreno libre para poner: {item}. Clic derecho y arrastrar mueve la cámara.', { item: info?.label ?? '' })),
      TOOLS.map((tool) =>
        h(
          'button',
          {
            class: `build-tool${tool.id === this.tool ? ' active' : ''}`,
            title: tool.hint ?? tool.label,
            'data-test': `tool-${tool.id}`,
            onclick: () => this.setTool(tool.id),
          },
          h('span', { class: 'build-icon' }, tool.icon),
          h('span', {}, tool.label),
        ),
      ),
      h('button', { class: 'pixel-btn primary small', 'data-test': 'build-done', onclick: () => this.exit() }, t('Listo')),
    );
    document.body.append(bar);
  }
}

// Shortest walk along the streets between two tiles (buildings stand next to a street).
export function streetPath(city, from, to) {
  const roads = new Set(city.map.roads);
  const near = (tile) => [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => ({ x: tile.x + dx, y: tile.y + dy })).filter((t) => roads.has(`${t.x},${t.y}`));
  const starts = near(from);
  const goals = new Set(near(to).map((t) => `${t.x},${t.y}`));
  if (!starts.length || !goals.size) return [from, to];
  const previous = new Map(starts.map((t) => [`${t.x},${t.y}`, null]));
  const queue = [...starts];
  while (queue.length) {
    const current = queue.shift();
    const key = `${current.x},${current.y}`;
    if (goals.has(key)) {
      const path = [];
      for (let k = key; k; k = previous.get(k)) {
        const [x, y] = k.split(',').map(Number);
        path.unshift({ x, y });
      }
      return [from, ...path, to];
    }
    for (const next of near(current)) {
      const nextKey = `${next.x},${next.y}`;
      if (previous.has(nextKey)) continue;
      previous.set(nextKey, key);
      queue.push(next);
    }
  }
  return [from, to];
}
