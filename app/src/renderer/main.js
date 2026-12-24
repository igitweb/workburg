// Workburg renderer: app state, navigation between city, building and office,
// and the side panel (chat, board, file cabinet).
import { MEETING_SPOT, SceneManager, buildBuilding, buildCity, buildOffice, floorsOf, officeSpot } from './iso/scenes.js';
import { freePlots, mapBounds } from '../main/cityMap.js';
import { SKIN_LIST, setSkin, skin } from './iso/skins.js';
import { renderBoard } from './ui/board.js';
import { Builder, streetPath } from './ui/builder.js';
import { Decorator } from './ui/decorator.js';
import { ParkLife } from './iso/parklife.js';
import { openFeedback } from './ui/feedback.js';
import { ensureClaudeSession } from './ui/claudeLogin.js';
import { defaultLayout } from './iso/rooms.js';
import { activatePack, activePackId, exportTemplate } from './iso/packs.js';
import { ChatStore, renderChat } from './ui/chat.js';
import { openProviders, providerLabel, setProviderInfo } from './ui/providers.js';
import { closeModal, h, openModal, toast } from './ui/dom.js';
import { renderFiles } from './ui/files.js';
import { agentEditor, buildingEditor, buildingForm, meetingForm, officeForm, runOnboarding, trustDialog } from './ui/forms.js';
import { closeScreen, currentScreen, openScreen, showOnScreen, trackTerminal } from './ui/screen.js';
import { boardChanged, boardIsOpen, closeWhiteboard, currentWhiteboard, openWhiteboard } from './ui/whiteboard.js';
import { languageSelect, t } from './i18n.js';
import { openSettings } from './ui/settings.js';
import { UpdatesUi } from './ui/updates.js';

const state = {
  snapshot: null,
  view: { type: 'city' },
  panel: null, // { type: 'chat'|'board'|'files', agentId?, officeId? }
  trust: new Map(), // folder -> boolean
};
const scenes = new SceneManager();
const chats = new ChatStore(() => renderScene());

const city = () => state.snapshot.city;
const findBuilding = (id) => city().buildings.find((b) => b.id === id);
function findOffice(id) {
  for (const building of city().buildings) {
    const office = building.offices.find((o) => o.id === id);
    if (office) return { office, building };
  }
  return null;
}

// ---------- Scene ----------
function showProviders(focus) {
  openProviders({
    focus,
    onChange: ({ providers, defaultProvider }) => {
      state.snapshot.providers = providers;
      city().settings = { ...city().settings, defaultProvider };
      setProviderInfo(providers, defaultProvider);
    },
  });
}

function renderScene() {
  setProviderInfo(state.snapshot.providers, city().settings?.defaultProvider);
  const status = chats.statusMap();
  const view = state.view;
  if (view.type !== 'city') parkLife.stop();
  if (view.type === 'city') {
    scenes.show((world) =>
      buildCity(world, {
        city: city(),
        bounds: mapBounds(city(), builder.active ? 3 : 1),
        status,
        build: builder.active ? { tool: builder.tool, freePlots: freePlots(city()) } : null,
      }, {
        openHall: () => navigate({ type: 'hall' }),
        openBuilding: (id) => navigate({ type: 'building', buildingId: id }),
      }), { key: 'city' });
    parkLife.sync(city(), status, { enabled: !builder.active });
  } else if (view.type === 'building') {
    const building = findBuilding(view.buildingId);
    scenes.show((world) =>
      buildBuilding(world, { building, floor: view.floor ?? 0, status }, {
        openOffice: (id) => navigate({ type: 'office', officeId: id }),
        addOffice: () => openOfficeForm(building),
        openMeeting: () => navigate({ type: 'meeting', buildingId: building.id }),
      }), { zoom: 1.5, key: `b:${building.id}:${view.floor ?? 0}` });
  } else if (view.type === 'meeting') {
    const building = findBuilding(view.buildingId);
    scenes.show((world) =>
      buildOffice(world, { kind: 'meeting', title: t('Sala de juntas'), agent: building.director, color: building.color, tasks: buildingTasks(building), status: status[building.director.id], ...roomLook(building.id, 'meeting') }, {
        openChat: () => openChat(building.director.id),
        openBoard: () => openPanel({ type: 'board', buildingId: building.id }),
        ...roomHandlers(),
      }), { zoom: 1.5, key: `m:${building.id}` });
  } else if (view.type === 'office') {
    const { office } = findOffice(view.officeId);
    scenes.show((world) =>
      buildOffice(world, { kind: 'office', title: office.name, agent: office.agent, color: office.color, tasks: city().tasks[office.id] ?? [], status: status[office.agent.id], ...roomLook(office.id, 'office') }, {
        openChat: () => openChat(office.agent.id),
        openBoard: () => openPanel({ type: 'board', officeId: office.id }),
        openFiles: () => openPanel({ type: 'files', officeId: office.id }),
        ...roomHandlers(),
      }), { zoom: 1.5, key: `o:${office.id}` });
  } else if (view.type === 'hall') {
    scenes.show((world) =>
      buildOffice(world, { kind: 'hall', title: t('ALCALDÍA'), agent: city().assistant, color: '#d8cfbf', tasks: allTasks(), status: status.mayor, ...roomLook('hall', 'hall') }, {
        openChat: () => openChat('mayor'),
        openBoard: () => openPanel({ type: 'board', hall: true }),
        ...roomHandlers(),
      }), { zoom: 1.5, key: 'hall' });
  }
  renderHud();
}

// Every post-it of a building: its director's and its offices', colored and labeled by office.
function buildingTasks(building, prefix = '') {
  const director = (city().tasks[building.id] ?? []).map((task) => ({ ...task, color: '#d8cfbf', office: `${prefix}${t('Dirección · {name}', { name: building.director.name })}` }));
  const offices = building.offices.flatMap((o) => (city().tasks[o.id] ?? []).map((task) => ({ ...task, color: o.color, office: `${prefix}${o.name}` })));
  return [...director, ...offices];
}

function allTasks() {
  return city().buildings.flatMap((b) => buildingTasks(b, `${b.name} · `));
}

function teamLines(buildings, { withDirector }) {
  return buildings.flatMap((b) => [
    ...(withDirector ? [`🏢 ${t('{building} — director: {director}', { building: b.name, director: b.director.name })}`] : []),
    ...b.offices.map((o) => `   · ${o.name} — ${o.agent.name}`),
  ]);
}

function conveneMeeting(agentId, { title, heading, intro, team, scope }) {
  meetingForm({
    title,
    intro,
    team,
    onSubmit: async (goal) => {
      closeModal();
      await openChat(agentId);
      const text = `Junta ${scope}. Objetivo: ${goal}\n\nUsa list_team para ver al equipo y reparte el trabajo con assign_task (una tarea clara por oficina, solo a quien le toque). Cuando lleguen los reportes, resume los resultados.`;
      chats.push(agentId, { kind: 'user', text: `📣 ${heading}: ${goal}` });
      chats.setBusy(agentId, true);
      window.office.sendMessage({ agentId, text }).catch((error) => {
        chats.push(agentId, { kind: 'error', text: `Error: ${error.message}` });
        chats.setBusy(agentId, false);
      });
    },
  });
}

const parkLife = new ParkLife(scenes, streetPath);

// ---------- Decorate mode ----------
const roomLayout = (key, kind) => city().rooms?.[key] ?? defaultLayout(kind);
function roomLook(key, kind) {
  if (decorator.isDecorating(key)) return { layout: decorator.layout, decor: { selectedId: decorator.selectedId } };
  return { layout: roomLayout(key, kind) };
}
const roomKind = (view) => (view.type === 'hall' ? 'hall' : view.type === 'meeting' ? 'meeting' : 'office');
const decorator = new Decorator({
  scenes,
  getLayout: (room) => roomLayout(room.key, room.kind),
  onChange: async (layout, { save }) => {
    renderScene();
    if (save) {
      city().rooms ??= {};
      city().rooms[decorator.room.key] = await window.office.setRoom({ key: decorator.room.key, layout });
    }
  },
  onExit: () => renderScene(),
});

function startDecorating() {
  const room = roomOf();
  if (!room) return;
  closePanel();
  decorator.enter({ key: room.key, kind: roomKind(state.view) });
}

// ---------- Whiteboard and screen of the current room ----------
function roomOf(view = state.view) {
  if (view.type === 'hall') return { key: 'hall', title: t('Alcaldía'), agentId: 'mayor', agent: city().assistant };
  if (view.type === 'meeting') {
    const building = findBuilding(view.buildingId);
    return { key: building.id, title: t('Sala de juntas · {name}', { name: building.name }), agentId: building.director.id, agent: building.director };
  }
  if (view.type === 'office') {
    const { office } = findOffice(view.officeId);
    return { key: office.id, title: office.name, agentId: office.agent.id, agent: office.agent };
  }
  return null;
}

function roomHandlers() {
  return { openWhiteboard: () => openRoomWhiteboard(), openScreen: () => openRoomScreen() };
}

function openRoomScreen(show) {
  const room = roomOf();
  if (!room) return;
  if (show) showOnScreen({ key: room.key, ...show });
  return openScreen({ key: room.key, title: room.title, agentId: room.agentId, agentName: room.agent.name });
}

async function openRoomWhiteboard() {
  const room = roomOf();
  if (!room) return;
  closePanel();
  return openWhiteboard({
    key: room.key,
    title: room.title,
    agentName: room.agent.name,
    onOpenUrl: (url) => openRoomScreen({ url }),
    onOpenFile: (path) => openRoomScreen({ path }),
    onSend: async (goal) => {
      closeWhiteboard();
      await openChat(room.agentId);
      chats.push(room.agentId, { kind: 'user', text: `🧑‍🏫 ${t('Pizarra: {goal}', { goal })}` });
      chats.setBusy(room.agentId, true);
      const text = `Te comparto la pizarra de este cuarto. Lo que quiero: ${goal}\n\nLéela completa con read_whiteboard (notas, flechas, marcos, imágenes, links y archivos). Antes de empezar, dime en pocas líneas qué entendiste y qué vas a hacer, y espera mi confirmación.`;
      window.office.sendMessage({ agentId: room.agentId, text }).catch((error) => {
        chats.push(room.agentId, { kind: 'error', text: `Error: ${error.message}` });
        chats.setBusy(room.agentId, false);
      });
    },
  });
}

function navigate(view) {
  if (builder.active && view.type !== 'city') builder.exit();
  decorator.exit();
  closeWhiteboard();
  closeScreen();
  state.view = view;
  closePanel();
  renderScene();
}

let updates = null;

function renderHud() {
  const crumbs = [h('button', { class: 'crumb', 'data-test': 'crumb-city', onclick: () => navigate({ type: 'city' }) }, `🏙 ${t('Ciudad')}`)];
  const view = state.view;
  if (view.type === 'hall') crumbs.push(h('span', { class: 'crumb current' }, `› ${t('Alcaldía')}`));
  if (view.type === 'building') crumbs.push(h('span', { class: 'crumb current' }, `› ${findBuilding(view.buildingId).name}`));
  if (view.type === 'meeting') {
    const building = findBuilding(view.buildingId);
    crumbs.push(h('button', { class: 'crumb', onclick: () => navigate({ type: 'building', buildingId: building.id }) }, `› ${building.name}`));
    crumbs.push(h('span', { class: 'crumb current' }, `› ${t('Sala de juntas')}`));
  }
  if (view.type === 'office') {
    const { office, building } = findOffice(view.officeId);
    crumbs.push(h('button', { class: 'crumb', onclick: () => navigate({ type: 'building', buildingId: building.id }) }, `› ${building.name}`));
    crumbs.push(h('span', { class: 'crumb current' }, `› ${office.name}`));
  }
  const assistant = city().assistant;
  const extra = [];
  if (view.type === 'building') {
    const building = findBuilding(view.buildingId);
    const floors = floorsOf(building);
    const floor = view.floor ?? 0;
    if (floors > 1) {
      extra.push(
        h(
          'div',
          { class: 'floor-nav' },
          h('button', { class: 'pixel-btn small', disabled: floor === 0, 'data-test': 'floor-down', onclick: () => navigate({ ...view, floor: floor - 1 }) }, '▼'),
          t('Piso {floor} de {floors}', { floor: floor + 1, floors }),
          h('button', { class: 'pixel-btn small', disabled: floor >= floors - 1, 'data-test': 'floor-up', onclick: () => navigate({ ...view, floor: floor + 1 }) }, '▲'),
        ),
      );
    }
  }
  if (view.type === 'building') {
    const building = findBuilding(view.buildingId);
    extra.push(
      h(
        'button',
        {
          class: 'pixel-btn small',
          'data-test': 'edit-building',
          onclick: () =>
            buildingEditor(building, async (data) => {
              state.snapshot = await window.office.updateBuilding({ buildingId: building.id, ...data });
              closeModal();
              toast(t('{name} quedó como nuevo.', { name: data.name }));
              renderScene();
            }),
        },
        `✏️ ${t('Edificio')}`,
      ),
    );
  }
  if (view.type === 'meeting') {
    const building = findBuilding(view.buildingId);
    extra.push(
      h(
        'button',
        {
          class: 'pixel-btn small primary',
          'data-test': 'convene',
          onclick: () =>
            conveneMeeting(building.director.id, {
              title: t('Junta en {building}', { building: building.name }),
              heading: t('Junta de {building}', { building: building.name }),
              intro: t('{director} reparte el objetivo entre las oficinas del edificio. Cada encargo aparece como post-it y, al terminar, cada oficina le reporta.', { director: building.director.name }),
              team: teamLines([building], { withDirector: false }),
              scope: `de ${building.name}`,
            }),
        },
        `📣 ${t('Convocar junta')}`,
      ),
    );
  }
  if (view.type === 'hall' && assistant) {
    extra.push(
      h(
        'button',
        {
          class: 'pixel-btn small primary',
          'data-test': 'convene',
          onclick: () =>
            conveneMeeting('mayor', {
              title: t('Junta general'),
              heading: t('Junta general'),
              intro: t('{assistant} reparte el objetivo entre los edificios y sus oficinas. Verás a los mensajeros salir de la alcaldía, cada encargo como post-it y, al final, el resumen.', { assistant: assistant.name }),
              team: teamLines(city().buildings, { withDirector: true }),
              scope: 'general',
            }),
        },
        `📣 ${t('Convocar junta general')}`,
      ),
    );
  }
  document.getElementById('hud').replaceChildren(
    h('div', { class: 'hud-left' }, h('span', { class: 'logo' }, 'WORKBURG', h('small', { class: 'logo-by' }, 'by igitweb')), ...crumbs),
    h(
      'div',
      { class: 'hud-right' },
      updates?.button(),
      ...extra,
      ['office', 'meeting', 'hall'].includes(view.type) && !decorator.active ? h('button', { class: 'pixel-btn small', 'data-test': 'decorate', onclick: startDecorating }, `🛋 ${t('Decorar')}`) : null,
      skinSelect(),
      languageSelect(),
      view.type === 'city' && !builder.active ? h('button', { class: 'pixel-btn small', 'data-test': 'build-mode', onclick: () => enterBuildMode('road') }, `🏗 ${t('Construir')}`) : null,
      view.type === 'city' && !builder.active ? h('button', { class: 'pixel-btn small', 'data-test': 'build-button', onclick: () => enterBuildMode('building') }, `+ ${t('Edificio')}`) : null,
      assistant ? h('button', { class: 'pixel-btn small', 'data-test': 'talk-mayor', onclick: () => openChat('mayor') }, `💬 ${assistant.name}`) : null,
      h('button', { class: 'pixel-btn small icon-btn', title: t('Proveedores de IA: Claude, ChatGPT y Gemini'), 'data-test': 'providers-button', onclick: () => showProviders() }, '🧠'),
      h('button', { class: 'pixel-btn small icon-btn', title: t('Ajustes: no dormir la computadora, Claude Code y Remote Control'), 'data-test': 'settings-button', onclick: () => openSettings({ agentName: (id) => agentContext(id)?.agent.name ?? id }) }, '⚙️'),
      h('button', { class: 'pixel-btn small icon-btn', title: t('Mandar una sugerencia'), 'data-test': 'feedback', onclick: openFeedback }, '💡'),
    ),
  );
}

// ---------- Panel ----------
const panel = () => document.getElementById('panel');

function closePanel() {
  state.panel = null;
  panel().classList.add('hidden');
  panel().replaceChildren();
}

function panelFrame(content) {
  const body = h('div', { class: 'panel-body' });
  panel().replaceChildren(h('button', { class: 'panel-close', title: t('Cerrar'), onclick: closePanel }, '×'), body);
  panel().classList.remove('hidden');
  return body;
}

async function folderTrusted(folder) {
  if (!state.trust.has(folder)) state.trust.set(folder, await window.office.isTrusted(folder));
  return state.trust.get(folder);
}

async function askTrust(folder) {
  const accepted = await trustDialog(folder);
  if (accepted) state.trust.set(folder, await window.office.trustFolder(folder));
  return state.trust.get(folder);
}

function agentContext(agentId) {
  if (agentId === 'mayor') return { agent: city().assistant, folder: null, subtitle: t('Asistente general · Alcaldía') };
  for (const building of city().buildings) {
    if (building.director.id === agentId) return { agent: building.director, folder: building.folder, subtitle: t('Director general · {building}', { building: building.name }) };
    const office = building.offices.find((o) => o.agent.id === agentId);
    if (office) return { agent: office.agent, folder: office.folder, subtitle: `${office.name} · ${building.name}` };
  }
  return null;
}

async function openChat(agentId) {
  const context = agentContext(agentId);
  // The town hall works from the home folder, the offices from their own folder.
  const folder = context.folder ?? state.snapshot.homeDir;
  let trusted = await folderTrusted(folder);
  if (!trusted) trusted = await askTrust(folder);
  // The main process knows the saved session; it returns nothing when there is none.
  if (!chats.get(agentId).historyLoaded) {
    chats.loadHistory(agentId, await window.office.getHistory({ agentId }).catch(() => []));
  }
  state.panel = { type: 'chat', agentId };
  const body = panelFrame();
  body.classList.add('chat-panel');
  renderChat(body, {
    store: chats,
    agent: context.agent,
    subtitle: `${context.subtitle} · ${providerLabel(context.agent.provider)}`,
    trusted,
    onConnect: (provider) => showProviders(provider),
    defaultModel: state.snapshot.city.settings?.defaultModel,
    onModelChange: (snapshot) => (state.snapshot = snapshot),
    onTrust: async () => {
      if (await askTrust(folder)) openChat(agentId);
    },
    onEdit: () =>
      agentEditor(context.agent, {
        roleLabel: context.subtitle,
        onSubmit: async ({ name, body, provider }) => {
          const switched = provider !== (context.agent.provider ?? 'claude');
          state.snapshot = await window.office.updateAgent({ agentId, name, body, provider });
          if (switched) {
            // The main process started a new conversation: clear this one too.
            const chat = chats.get(agentId);
            Object.assign(chat, { entries: [], modes: null, mode: provider === 'claude' ? 'default' : '', historyLoaded: true });
            chat.pending.clear();
          }
          closeModal();
          toast(switched ? t('Listo: {name} ahora trabaja con {provider}.', { name, provider: providerLabel(provider) }) : t('Listo: {name} estrenó look.', { name }));
          renderScene();
          openChat(agentId);
        },
      }),
  });
}

async function openPanel(target) {
  state.panel = target;
  const body = panelFrame();
  if (target.type === 'board') {
    if (target.hall) {
      renderBoard(body, { title: t('Todas las tareas de la ciudad'), tasks: allTasks(), editable: false });
      return;
    }
    if (target.buildingId) {
      const building = findBuilding(target.buildingId);
      renderBoard(body, { title: t('Sala de juntas · {name}', { name: building.name }), tasks: buildingTasks(building), editable: false });
      return;
    }
    const { office } = findOffice(target.officeId);
    const draw = () =>
      renderBoard(body, {
        title: t('Tablero · {name}', { name: office.name }),
        tasks: city().tasks[office.id] ?? [],
        editable: true,
        onChange: async (tasks) => {
          city().tasks[office.id] = await window.office.setTasks({ officeId: office.id, tasks });
          draw();
          renderScene();
        },
      });
    target.redraw = draw;
    draw();
  }
  if (target.type === 'files') {
    const { office } = findOffice(target.officeId);
    renderFiles(body, { scope: { officeId: office.id }, title: t('Archivero · {name}', { name: office.name }) });
  }
}

// ---------- Forms ----------
// ---------- Build mode and skins ----------
const builder = new Builder({
  scenes,
  getCity: () => city(),
  applySnapshot: (snapshot) => {
    state.snapshot = { ...state.snapshot, ...snapshot };
    renderScene();
  },
  onPlaceBuilding: (tile) => openBuildingForm(tile),
  onExit: () => renderScene(),
});

function enterBuildMode(tool) {
  if (state.view.type !== 'city') navigate({ type: 'city' });
  closePanel();
  builder.enter(tool);
  renderScene();
}

function applySkin(id) {
  setSkin(id);
  scenes.setBackground(skin.background);
  document.body.dataset.skin = skin.id;
}

// Skins: the 4 built in, plus the user's sprite packs (each sits on a base skin).
let packs = [];
async function usePack(packId) {
  const pack = packs.find((p) => p.id === packId) ?? null;
  if (pack) applySkin(pack.base);
  const { loaded } = await activatePack(pack);
  return loaded;
}

function skinSelect() {
  const select = h(
    'select',
    { class: 'mode-select skin-select', title: t('Estilo visual'), 'data-test': 'skin-select' },
    SKIN_LIST.map((entry) => h('option', { value: entry.id, title: entry.description }, `🎨 ${entry.label}`)),
    packs.map((pack) => h('option', { value: `pack:${pack.id}` }, `📦 ${pack.name}`)),
    h('option', { value: 'manage' }, `📦 ${t('Paquetes de sprites…')}`),
  );
  select.value = activePackId() ? `pack:${activePackId()}` : skin.id;
  select.addEventListener('change', async () => {
    const value = select.value;
    if (value === 'manage') {
      select.value = activePackId() ? `pack:${activePackId()}` : skin.id;
      return packsDialog();
    }
    if (value.startsWith('pack:')) {
      const id = value.slice(5);
      const loaded = await usePack(id);
      city().settings = await window.office.setSettings({ skin: skin.id, pack: id });
      toast(t('Paquete activo: {count} piezas dibujadas a mano.', { count: loaded }));
    } else {
      await activatePack(null);
      applySkin(value);
      city().settings = await window.office.setSettings({ skin: value, pack: null });
    }
    renderScene();
  });
  return select;
}

function packsDialog() {
  const nameInput = h('input', { class: 'text-input', value: t('Mi {skin}', { skin: skin.label }), maxlength: 40, 'data-test': 'pack-name' });
  openModal(
    h(
      'div',
      { class: 'form' },
      h('h2', {}, `📦 ${t('Paquetes de sprites')}`),
      h('p', {}, t('Un paquete reemplaza edificios, alcaldía, decoración y muebles por dibujos tuyos en PNG. Lo que no traiga se sigue dibujando con su skin base.')),
      h('p', { class: 'muted' }, t('Paquetes instalados: {list}.', { list: packs.length ? packs.map((p) => p.name).join(', ') : t('ninguno todavía') })),
      h('div', { class: 'picker-title' }, t('Empezar uno nuevo')),
      h('p', { class: 'muted' }, t('Workburg exporta la skin actual ({skin}) como plantilla: un PNG por pieza, listo para pintarle encima.', { skin: skin.label })),
      nameInput,
      h(
        'div',
        { class: 'form-actions' },
        h('button', { class: 'pixel-btn', type: 'button', onclick: () => window.office.openPacksFolder() }, `📂 ${t('Abrir carpeta')}`),
        h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, t('Cerrar')),
        h(
          'button',
          {
            class: 'pixel-btn primary',
            type: 'button',
            'data-test': 'pack-export',
            onclick: async () => {
              const sprites = await exportTemplate(scenes.app.renderer);
              const result = await window.office.exportPack({ name: nameInput.value.trim() || t('Mi skin'), base: skin.id, sprites });
              packs = result.packs;
              closeModal();
              toast(t('Plantilla lista en {path} ({count} piezas). Píntala y elígela en 🎨.', { path: `~/.office/custom/skins/${result.id}/`, count: sprites.length }));
              renderHud();
            },
          },
          t('Exportar plantilla'),
        ),
      ),
    ),
  );
}

function openBuildingForm(tile) {
  if (!tile && !freePlots(city()).length) return toast(t('No hay terrenos libres junto a una calle. Traza más calles en el modo construcción.'), 'warn');
  buildingForm(async (data) => {
    const { snapshot, buildingId } = await window.office.createBuilding({ ...data, tile });
    state.snapshot = { ...state.snapshot, ...snapshot };
    closeModal();
    toast(t('¡{name} construido! {director} ya dirige la sala de juntas.', { name: data.name, director: data.directorName }));
    navigate({ type: 'building', buildingId });
  });
}

function openOfficeForm(building) {
  officeForm(building, async (data) => {
    const { snapshot, officeId } = await window.office.createOffice({ buildingId: building.id, ...data });
    state.snapshot = { ...state.snapshot, ...snapshot };
    closeModal();
    toast(t('Oficina {name} lista. {agent} ya está en su escritorio.', { name: data.name, agent: data.agentName }));
    navigate({ type: 'office', officeId });
  });
}

// ---------- Events from the agents ----------
window.office.onAgentMessage(({ agentId, message }) => {
  trackTerminal(agentId, message);
  chats.handleMessage(agentId, message);
});
const roomName = (key) => (key === 'hall' ? t('la alcaldía') : findBuilding(key) ? t('la sala de juntas de {building}', { building: findBuilding(key).name }) : findOffice(key)?.office.name ?? t('su cuarto'));
window.office.onBoardChanged(({ key, board }) => {
  if (boardIsOpen(key)) boardChanged(key, board);
  else toast(`🧑‍🏫 ${t('Hay notas nuevas en la pizarra de {room}.', { room: roomName(key) })}`);
});
window.office.onScreenShow(({ key, agentId, url, path, title }) => {
  showOnScreen({ key, url, path, title });
  const room = roomOf();
  const who = agentContext(agentId)?.agent.name ?? t('Un agente');
  if (room?.key === key) {
    if (currentScreen()?.key !== key) openRoomScreen();
  } else toast(`📺 ${t('{who} puso algo en la pantalla de {room}: {item}', { who, room: roomName(key), item: title ?? url ?? path })}`);
});
window.office.onPermissionRequest((request) => {
  chats.addPermission(request);
  if (!(state.panel?.type === 'chat' && state.panel.agentId === request.agentId)) {
    const context = agentContext(request.agentId);
    toast(t('{name} te pide permiso. Abre su chat para responder.', { name: context?.agent.name ?? t('Un agente') }), 'warn');
  }
});
window.office.onPermissionCancelled(({ agentId, id }) => chats.cancelPermission(agentId, id));
window.office.onTasksChanged(({ officeId, tasks }) => {
  city().tasks[officeId] = tasks;
  const board = state.panel?.type === 'board' ? state.panel : null;
  const building = board?.buildingId && findBuilding(board.buildingId);
  const related = building && (building.id === officeId || building.offices.some((o) => o.id === officeId));
  if (board && (board.officeId === officeId || board.hall || related)) openPanel(board);
  renderScene();
});

// A meeting assignment or report: a messenger walks the streets and a toast says who got what.
function tileOfAgent(agentId) {
  const hall = city().map.hall;
  if (agentId === 'mayor') return hall;
  return city().buildings.find((b) => b.director.id === agentId || b.offices.some((o) => o.agent.id === agentId))?.tile ?? hall;
}
window.office.onAssignment(({ fromAgentId, toAgentId, task, toName, report }) => {
  const from = tileOfAgent(fromAgentId);
  const to = tileOfAgent(toAgentId);
  const sender = agentContext(fromAgentId)?.agent;
  const body = sender?.body ?? city().assistant.body;
  const text = report ? t('reporte') : task;
  if (from !== to) scenes.messenger({ path: streetPath(city(), from, to), body, text });
  else if (state.view.type === 'building') {
    // Inside one building: from the meeting room to an office, or back.
    const building = findBuilding(state.view.buildingId);
    const spotOf = (agentId) => {
      if (building.director.id === agentId) return { floor: 0, ...MEETING_SPOT };
      const index = building.offices.findIndex((o) => o.agent.id === agentId);
      return index >= 0 ? officeSpot(index) : null;
    };
    const a = spotOf(fromAgentId);
    const b = spotOf(toAgentId);
    const floor = state.view.floor ?? 0;
    if (a && b && a.floor === floor && b.floor === floor) scenes.messenger({ key: `b:${building.id}:${floor}`, path: [a, { x: b.x, y: a.y }, b], body, text });
  }
  if (!report) toast(`📋 ${t('{sender} le encargó a {recipient}: {task}', { sender: sender?.name ?? t('Alguien'), recipient: toName, task })}`);
  else toast(`📨 ${t('{sender} entregó su reporte a {recipient}', { sender: sender?.name ?? t('Un agente'), recipient: agentContext(toAgentId)?.agent.name ?? '?' })}`);
});

// ---------- Start ----------
async function start() {
  state.snapshot = await window.office.getCity();
  setSkin(state.snapshot.city.settings?.skin);
  document.body.dataset.skin = skin.id;
  packs = await window.office.listPacks().catch(() => []);
  if (state.snapshot.customTheme) document.getElementById('customTheme').textContent = state.snapshot.customTheme;
  await scenes.init(document.getElementById('stage'));
  if (city().settings?.pack) await usePack(city().settings.pack);
  window.addEventListener('resize', () => renderScene());
  updates = new UpdatesUi({
    onChange: renderHud,
    workingAgents: () => Object.values(chats.statusMap()).filter(Boolean).length,
  });
  if (!city().assistant) {
    renderScene();
    runOnboarding(async ({ name, body, provider }) => {
      state.snapshot = await window.office.createAssistant({ name, body, provider });
      closeModal();
      renderScene();
      buildingForm(async (data) => {
        const { snapshot, buildingId } = await window.office.createBuilding(data);
        state.snapshot = { ...state.snapshot, ...snapshot };
        closeModal();
        navigate({ type: 'building', buildingId });
      });
    });
  } else {
    renderScene();
    // An existing city whose Claude session is gone (expired or signed out).
    window.office.claudeAuthStatus().then(async (status) => {
      if (status.loggedIn) return;
      const info = await window.office.productInfo();
      ensureClaudeSession({ guided: info.guidedLogin, onSkip: closeModal }).then(closeModal);
    });
  }
  window.__officeReady = true;
}

// Hooks for the automated self-test (OFFICE_SELFTEST). Taps go through the same
// Pixi handlers a real click uses.
window.__officeTest = {
  state,
  chats,
  navigate,
  openChat,
  tap(label) {
    const node = scenes.art.children.find((child) => child.label === label);
    if (!node) return false;
    node.emit('pointertap', { stopPropagation() {} });
    return true;
  },
  labels: () => scenes.art.children.map((child) => child.label).filter(Boolean),
  messengers: () => scenes.fx.children.length,
  walkToFirstBuilding: () => scenes.messenger({ path: streetPath(city(), city().map.hall, city().buildings[0].tile), body: city().assistant.body, text: 'Encargo de prueba' }),
  builder,
  enterBuildMode,
  openRoomWhiteboard,
  openRoomScreen,
  decorator,
  startDecorating,
  openFeedback,
  parkWalkers: () => parkLife.walkers(),
  rushToPark: () => parkLife.rush(),
  exportTemplate: () => exportTemplate(scenes.app.renderer),
  async reloadPacks() {
    packs = await window.office.listPacks();
    return packs.map((p) => ({ id: p.id, sprites: Object.keys(p.sprites).length }));
  },
  usePack: async (id) => {
    const loaded = await usePack(id);
    renderScene();
    return loaded;
  },
  whiteboard: () => currentWhiteboard(),
  trackTerminal,
  screen: () => currentScreen(),
  applySkin: (id) => {
    applySkin(id);
    renderScene();
  },
  // Simulates a build-mode click on a tile (same handler a real click uses).
  buildAt: (x, y) => builder.down({ x, y }),
  paintRoad: async (tiles) => {
    for (const tile of tiles) await builder.paint(tile);
    builder.painted.clear();
  },
  // Approves every pending permission card, of any agent.
  async approveAll() {
    let count = 0;
    for (const [, chat] of chats.chats) {
      for (const request of [...chat.pending.values()]) {
        await chats.answer(request, { behavior: 'allow', updatedInput: request.input }, '✓ Permitido (autoprueba)');
        count += 1;
      }
    }
    return count;
  },
  async refresh() {
    state.snapshot = await window.office.getCity();
    renderScene();
  },
};

start().catch((error) => {
  document.body.append(h('pre', { class: 'fatal' }, t('Workburg no pudo arrancar:\n{error}', { error: error.stack ?? error })));
});
