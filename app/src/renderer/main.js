// Office renderer: app state, navigation between city, building and office,
// and the side panel (chat, board, file cabinet).
import { SceneManager, buildBuilding, buildCity, buildOffice } from './iso/scenes.js';
import { renderBoard } from './ui/board.js';
import { ChatStore, renderChat } from './ui/chat.js';
import { closeModal, h, toast } from './ui/dom.js';
import { renderFiles } from './ui/files.js';
import { buildingForm, officeForm, runOnboarding, trustDialog } from './ui/forms.js';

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
function renderScene() {
  const status = chats.statusMap();
  const view = state.view;
  if (view.type === 'city') {
    scenes.show((world) =>
      buildCity(world, { city: city(), freePlots: state.snapshot.freePlots, status }, {
        openHall: () => navigate({ type: 'hall' }),
        openBuilding: (id) => navigate({ type: 'building', buildingId: id }),
        buildOnPlot: () => openBuildingForm(),
      }), { key: 'city' });
  } else if (view.type === 'building') {
    const building = findBuilding(view.buildingId);
    scenes.show((world) =>
      buildBuilding(world, { building, status }, {
        openOffice: (id) => navigate({ type: 'office', officeId: id }),
        addOffice: () => openOfficeForm(building),
      }), { zoom: 1.2, key: `b:${building.id}` });
  } else if (view.type === 'office') {
    const { office } = findOffice(view.officeId);
    scenes.show((world) =>
      buildOffice(world, { kind: 'office', title: office.name, agent: office.agent, color: office.color, tasks: city().tasks[office.id] ?? [], status: status[office.agent.id] }, {
        openChat: () => openChat(office.agent.id),
        openBoard: () => openPanel({ type: 'board', officeId: office.id }),
        openFiles: () => openPanel({ type: 'files', officeId: office.id }),
      }), { zoom: 1.5, key: `o:${office.id}` });
  } else if (view.type === 'hall') {
    scenes.show((world) =>
      buildOffice(world, { kind: 'hall', title: 'ALCALDÍA', agent: city().assistant, color: '#d8cfbf', tasks: allTasks(), status: status.mayor }, {
        openChat: () => openChat('mayor'),
        openBoard: () => openPanel({ type: 'board', hall: true }),
      }), { zoom: 1.5, key: 'hall' });
  }
  renderHud();
}

function allTasks() {
  return city().buildings.flatMap((b) => b.offices.flatMap((o) => (city().tasks[o.id] ?? []).map((t) => ({ ...t, color: o.color, office: `${b.name} · ${o.name}` }))));
}

function navigate(view) {
  state.view = view;
  closePanel();
  renderScene();
}

function renderHud() {
  const crumbs = [h('button', { class: 'crumb', 'data-test': 'crumb-city', onclick: () => navigate({ type: 'city' }) }, '🏙 Ciudad')];
  const view = state.view;
  if (view.type === 'hall') crumbs.push(h('span', { class: 'crumb current' }, '› Alcaldía'));
  if (view.type === 'building') crumbs.push(h('span', { class: 'crumb current' }, `› ${findBuilding(view.buildingId).name}`));
  if (view.type === 'office') {
    const { office, building } = findOffice(view.officeId);
    crumbs.push(h('button', { class: 'crumb', onclick: () => navigate({ type: 'building', buildingId: building.id }) }, `› ${building.name}`));
    crumbs.push(h('span', { class: 'crumb current' }, `› ${office.name}`));
  }
  const assistant = city().assistant;
  document.getElementById('hud').replaceChildren(
    h('div', { class: 'hud-left' }, h('span', { class: 'logo' }, 'OFFICE'), ...crumbs),
    h(
      'div',
      { class: 'hud-right' },
      view.type === 'city' ? h('button', { class: 'pixel-btn small', 'data-test': 'build-button', onclick: openBuildingForm }, '+ Construir edificio') : null,
      assistant ? h('button', { class: 'pixel-btn small', 'data-test': 'talk-mayor', onclick: () => openChat('mayor') }, `💬 ${assistant.name}`) : null,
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
  panel().replaceChildren(h('button', { class: 'panel-close', title: 'Cerrar', onclick: closePanel }, '×'), body);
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
  if (agentId === 'mayor') return { agent: city().assistant, folder: null, subtitle: 'Asistente general · Alcaldía' };
  for (const building of city().buildings) {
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
  state.panel = { type: 'chat', agentId };
  const body = panelFrame();
  body.classList.add('chat-panel');
  renderChat(body, {
    store: chats,
    agent: context.agent,
    subtitle: context.subtitle,
    trusted,
    onTrust: async () => {
      if (await askTrust(folder)) openChat(agentId);
    },
  });
}

async function openPanel(target) {
  state.panel = target;
  const body = panelFrame();
  if (target.type === 'board') {
    if (target.hall) {
      renderBoard(body, { title: 'Todas las tareas de la ciudad', tasks: allTasks(), editable: false });
      return;
    }
    const { office } = findOffice(target.officeId);
    const draw = () =>
      renderBoard(body, {
        title: `Tablero · ${office.name}`,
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
    renderFiles(body, { scope: { officeId: office.id }, title: `Archivero · ${office.name}` });
  }
}

// ---------- Forms ----------
function openBuildingForm() {
  if (!state.snapshot.freePlots.length) return toast('Ya no hay terrenos libres en la ciudad.', 'warn');
  buildingForm(async ({ name, folder }) => {
    const { snapshot, buildingId } = await window.office.createBuilding({ name, folder });
    state.snapshot = { ...state.snapshot, ...snapshot };
    closeModal();
    toast(`¡${name} construido!`);
    navigate({ type: 'building', buildingId });
  });
}

function openOfficeForm(building) {
  officeForm(building, async (data) => {
    const { snapshot, officeId } = await window.office.createOffice({ buildingId: building.id, ...data });
    state.snapshot = { ...state.snapshot, ...snapshot };
    closeModal();
    toast(`Oficina ${data.name} lista. ${data.agentName} ya está en su escritorio.`);
    navigate({ type: 'office', officeId });
  });
}

// ---------- Events from the agents ----------
window.office.onAgentMessage(({ agentId, message }) => chats.handleMessage(agentId, message));
window.office.onPermissionRequest((request) => {
  chats.addPermission(request);
  if (!(state.panel?.type === 'chat' && state.panel.agentId === request.agentId)) {
    const context = agentContext(request.agentId);
    toast(`${context?.agent.name ?? 'Un agente'} te pide permiso. Abre su chat para responder.`, 'warn');
  }
});
window.office.onTasksChanged(({ officeId, tasks }) => {
  city().tasks[officeId] = tasks;
  if (state.panel?.type === 'board' && (state.panel.officeId === officeId || state.panel.hall)) openPanel(state.panel);
  renderScene();
});

// ---------- Start ----------
async function start() {
  state.snapshot = await window.office.getCity();
  if (state.snapshot.customTheme) document.getElementById('customTheme').textContent = state.snapshot.customTheme;
  await scenes.init(document.getElementById('stage'));
  window.addEventListener('resize', () => renderScene());
  if (!city().assistant) {
    renderScene();
    runOnboarding(async ({ name, body }) => {
      state.snapshot = await window.office.createAssistant({ name, body });
      closeModal();
      renderScene();
      buildingForm(async ({ name: buildingName, folder }) => {
        const { snapshot, buildingId } = await window.office.createBuilding({ name: buildingName, folder });
        state.snapshot = { ...state.snapshot, ...snapshot };
        closeModal();
        navigate({ type: 'building', buildingId });
      });
    });
  } else {
    renderScene();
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
    const node = scenes.world.children.find((child) => child.label === label);
    if (!node) return false;
    node.emit('pointertap', { stopPropagation() {} });
    return true;
  },
  labels: () => scenes.world.children.map((child) => child.label).filter(Boolean),
};

start().catch((error) => {
  document.body.append(h('pre', { class: 'fatal' }, `Office no pudo arrancar:\n${error.stack ?? error}`));
});
