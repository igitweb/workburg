// Chat with one agent, with the cards Claude Code shows in the terminal:
// permission requests, Claude's questions (AskUserQuestion) and plan approval.
import { renderMarkdown } from './screen.js';
import { h } from './dom.js';
import { portraitCanvas } from './forms.js';

// Claude Code's modes. Other providers list their own when the conversation starts.
const MODES = [
  { id: 'default', label: 'Preguntar antes de actuar' },
  { id: 'acceptEdits', label: 'Aceptar ediciones solo' },
  { id: 'plan', label: 'Solo planear' },
  { id: 'auto', label: 'Automático (clasificador)' },
];

const ACP_KINDS = {
  read: 'leer un archivo',
  edit: 'editar un archivo',
  delete: 'borrar un archivo',
  move: 'mover un archivo',
  search: 'buscar en los archivos',
  execute: 'correr un comando',
  fetch: 'abrir una página web',
  think: 'pensar un paso',
  switch_mode: 'cambiar de modo',
  other: 'usar una herramienta',
};

export function describeTool(toolName, input = {}) {
  const file = input.file_path || input.notebook_path || input.path;
  switch (toolName) {
    case 'Write':
      return { action: 'crear o reescribir un archivo', detail: `${file}\n\n${String(input.content ?? '').slice(0, 1500)}` };
    case 'Edit':
    case 'MultiEdit':
      return { action: 'editar un archivo', detail: `${file}\n\n- ${String(input.old_string ?? '').slice(0, 600)}\n+ ${String(input.new_string ?? '').slice(0, 600)}` };
    case 'NotebookEdit':
      return { action: 'editar un notebook', detail: file };
    case 'Bash':
    case 'PowerShell':
      return { action: 'correr un comando', detail: `${input.command ?? ''}${input.description ? `\n\n${input.description}` : ''}` };
    case 'Read':
      return { action: 'leer un archivo', detail: file };
    case 'WebFetch':
      return { action: 'abrir una página web', detail: input.url };
    case 'WebSearch':
      return { action: 'buscar en internet', detail: input.query };
    case 'TaskCreate':
      return { action: `anotar la tarea «${input.subject ?? ''}»`, detail: input.description };
    case 'TaskUpdate':
      return { action: 'actualizar una tarea del tablero', detail: JSON.stringify(input) };
    case 'TaskList':
    case 'TaskGet':
      return { action: 'revisar sus tareas', detail: '' };
    case 'ToolSearch':
      return { action: 'buscar una herramienta', detail: input.query };
    case 'Glob':
    case 'Grep':
      return { action: 'buscar en los archivos', detail: input.pattern };
    case 'Agent':
    case 'Task':
      return { action: 'mandar a un ayudante', detail: input.description ?? input.prompt };
    case 'mcp__office__assign_task':
      return { action: `asignar la tarea «${input.task ?? ''}»`, detail: input.details };
    case 'mcp__office__list_team':
      return { action: 'revisar quién trabaja en la ciudad', detail: '' };
    case 'mcp__office__read_whiteboard':
      return { action: 'leer la pizarra', detail: '' };
    case 'mcp__office__add_to_whiteboard':
      return { action: 'escribir en la pizarra', detail: [...(input.notes ?? []).map((n) => `🗒 ${n.text}`), ...(input.arrows ?? []).map((a) => `➡ ${a.from} → ${a.to}`)].join('\n') };
    case 'mcp__office__show_on_screen':
      return { action: 'mostrar algo en la pantalla', detail: input.url ?? input.path ?? '' };
    case 'AcpTool':
      // A tool of a non-Claude agent: its kind and the title the agent gave it.
      return { action: `${ACP_KINDS[input.kind] ?? ACP_KINDS.other}${input.title ? `: ${String(input.title).slice(0, 160)}` : ''}`, detail: input.title };
    case 'Skill':
      return { action: `usar la habilidad ${input.skill ?? ''}`, detail: input.args };
    default:
      return { action: `usar la herramienta ${toolName}`, detail: JSON.stringify(input, null, 2).slice(0, 1500) };
  }
}

// Keeps every agent's conversation in memory so panels can be reopened.
export class ChatStore {
  constructor(onStatusChange) {
    this.chats = new Map();
    this.onStatusChange = onStatusChange;
  }

  get(agentId) {
    if (!this.chats.has(agentId)) this.chats.set(agentId, { entries: [], busy: false, mode: 'default', pending: new Map(), listeners: new Set() });
    return this.chats.get(agentId);
  }

  status(agentId) {
    const chat = this.chats.get(agentId);
    if (!chat) return null;
    if (chat.pending.size) return 'permission';
    return chat.busy ? 'working' : null;
  }

  statusMap() {
    const map = {};
    for (const agentId of this.chats.keys()) map[agentId] = this.status(agentId);
    return map;
  }

  push(agentId, entry) {
    const chat = this.get(agentId);
    chat.entries.push(entry);
    chat.listeners.forEach((listener) => listener(entry));
  }

  setBusy(agentId, busy) {
    this.get(agentId).busy = busy;
    this.onStatusChange();
  }

  pushAssistant(agentId, message) {
    if (message.silent) return;
    for (const block of message.message?.content ?? []) {
      if (block.type === 'text' && block.text.trim()) this.push(agentId, { kind: 'assistant', text: block.text });
      if (block.type === 'tool_use' && !['AskUserQuestion', 'ExitPlanMode'].includes(block.name)) {
        this.push(agentId, { kind: 'tool', text: `▶ ${describeTool(block.name, block.input).action}` });
      }
    }
  }

  // Fills an empty chat with the saved conversation (after a restart).
  loadHistory(agentId, messages) {
    const chat = this.get(agentId);
    if (chat.historyLoaded) return;
    chat.historyLoaded = true;
    if (chat.entries.length || !messages.length) return;
    for (const message of messages) {
      if (message.type === 'assistant') this.pushAssistant(agentId, message);
      if (message.type === 'user') {
        const content = message.message?.content;
        const text = typeof content === 'string' ? content : Array.isArray(content) ? content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : '';
        if (text.trim() && !text.startsWith('<')) this.push(agentId, { kind: text.startsWith('Encargo de') || text.startsWith('Reporte de') ? 'note' : 'user', text });
      }
    }
    this.push(agentId, { kind: 'system', text: '— Conversación retomada —' });
  }

  handleMessage(agentId, message) {
    const chat = this.get(agentId);
    switch (message.type) {
      case 'assistant':
        this.pushAssistant(agentId, message);
        break;
      case 'office_note':
        this.push(agentId, { kind: 'note', text: message.text });
        if (message.busy) this.setBusy(agentId, true);
        break;
      case 'office_modes':
        // A non-Claude agent told us its own modes.
        chat.modes = message.modes;
        chat.mode = message.current;
        chat.onModes?.();
        break;
      case 'office_auth_required':
        this.push(agentId, { kind: 'connect', provider: message.provider, label: message.label, reason: message.reason });
        this.setBusy(agentId, false);
        break;
      case 'result':
        if (message.subtype === 'interrupted') this.push(agentId, { kind: 'system', text: 'Turno detenido.' });
        else if (message.subtype !== 'success' && !message.quiet) this.push(agentId, { kind: 'error', text: `El turno terminó con error (${message.subtype}).` });
        for (const denial of message.permission_denials ?? []) this.push(agentId, { kind: 'denied', text: `✕ No se permitió: ${describeTool(denial.tool_name, denial.tool_input).action}` });
        this.setBusy(agentId, false);
        break;
      case 'office_error':
        this.push(agentId, { kind: 'error', text: `Error: ${message.error}` });
        this.setBusy(agentId, false);
        break;
      case 'office_session_closed':
        chat.pending.clear();
        this.setBusy(agentId, false);
        break;
    }
  }

  addPermission(request) {
    const chat = this.get(request.agentId);
    chat.pending.set(request.id, request);
    this.push(request.agentId, { kind: 'card', request });
    this.onStatusChange();
  }

  async answer(request, result, summary) {
    const chat = this.get(request.agentId);
    if (!chat.pending.has(request.id)) return;
    chat.pending.delete(request.id);
    await window.office.answerPermission({ id: request.id, result });
    this.push(request.agentId, { kind: result.behavior === 'allow' ? 'system' : 'denied', text: summary });
    this.onStatusChange();
  }
}

export function renderChat(container, { store, agent, subtitle, trusted, onTrust, onModeChange, onEdit, onConnect }) {
  const chat = store.get(agent.id);
  const ownModes = (agent.provider ?? 'claude') !== 'claude';
  const log = h('div', { class: 'chat-log', 'data-test': 'chat-log' });
  const textarea = h('textarea', { class: 'chat-input', rows: 2, placeholder: trusted ? `Escríbele a ${agent.name}…` : 'Primero confía en la carpeta', disabled: !trusted, 'data-test': 'chat-input' });
  const modeSelect = h('select', { class: 'mode-select', 'data-test': 'mode-select' });
  const modeList = () => (ownModes ? chat.modes ?? [] : MODES);
  const fillModes = () => {
    const modes = modeList();
    modeSelect.replaceChildren(...(modes.length ? modes.map((m) => h('option', { value: m.id, title: m.description ?? '' }, m.label)) : [h('option', { value: '' }, 'Modo: el del proveedor')]));
    modeSelect.disabled = !modes.length;
    modeSelect.value = modes.length ? chat.mode : '';
  };
  if (ownModes && !chat.modes) chat.mode = '';
  fillModes();
  chat.onModes = fillModes;
  modeSelect.addEventListener('change', async () => {
    try {
      await window.office.setPermissionMode({ agentId: agent.id, mode: modeSelect.value });
      chat.mode = modeSelect.value;
      store.push(agent.id, { kind: 'system', text: `Modo: ${modeList().find((m) => m.id === modeSelect.value)?.label ?? modeSelect.value}` });
      onModeChange?.();
    } catch (error) {
      modeSelect.value = chat.mode;
      store.push(agent.id, { kind: 'error', text: `No se pudo cambiar el modo: ${error.message}` });
    }
  });

  const send = () => {
    const text = textarea.value.trim();
    if (!text || !trusted) return;
    textarea.value = '';
    store.push(agent.id, { kind: 'user', text });
    store.setBusy(agent.id, true);
    window.office.sendMessage({ agentId: agent.id, text }).catch((error) => {
      store.push(agent.id, { kind: 'error', text: `Error: ${error.message}` });
      store.setBusy(agent.id, false);
    });
  };
  textarea.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  });

  const appendEntry = (entry) => {
    if (entry.kind === 'card') log.append(renderCard(store, agent, entry.request));
    else if (entry.kind === 'connect') {
      const install = entry.reason === 'install';
      log.append(
        h(
          'div',
          { class: 'card permission', 'data-test': 'connect-card' },
          h('div', { class: 'card-title' }, install ? `Falta instalar el agente de ${entry.label}` : `Falta conectar tu cuenta de ${entry.label}`),
          h('div', { class: 'card-reason' }, `${agent.name} trabaja con ${entry.label}. ${install ? 'Instálalo' : 'Conecta tu cuenta'} y vuelve a mandar tu mensaje.`),
          h('div', { class: 'card-actions' }, h('button', { class: 'pixel-btn ok', 'data-test': 'connect-open', onclick: () => onConnect?.(entry.provider) }, install ? 'Instalar…' : 'Conectar cuenta…')),
        ),
      );
    }
    // The agents write Markdown: show it formatted (no raw HTML ever goes in).
    else if (entry.kind === 'assistant') log.append(h('div', { class: 'chat-entry assistant md' }, ...renderMarkdown(entry.text)));
    else log.append(h('div', { class: `chat-entry ${entry.kind}` }, entry.text));
    log.scrollTop = log.scrollHeight;
  };
  chat.entries.forEach(appendEntry);
  chat.listeners.clear();
  chat.listeners.add(appendEntry);

  container.replaceChildren(
    h(
      'div',
      { class: 'chat' },
      h(
        'div',
        { class: 'chat-header' },
        portraitCanvas(agent.body, 3),
        h('div', { class: 'chat-title' }, h('strong', {}, agent.name), h('span', { class: 'muted' }, subtitle)),
        onEdit ? h('button', { class: 'pixel-btn small chat-edit', title: 'Editar nombre y apariencia', 'data-test': 'edit-agent', onclick: onEdit }, '✏️') : null,
      ),
      h(
        'div',
        { class: 'chat-toolbar' },
        modeSelect,
        h('button', { class: 'pixel-btn small', onclick: () => window.office.interrupt({ agentId: agent.id }) }, 'Detener'),
        h(
          'button',
          {
            class: 'pixel-btn small',
            onclick: async () => {
              await window.office.resetConversation({ agentId: agent.id });
              chat.entries = [];
              chat.pending.clear();
              log.replaceChildren();
              store.setBusy(agent.id, false);
            },
          },
          'Nueva conversación',
        ),
      ),
      trusted ? null : h('div', { class: 'trust-banner' }, 'Esta carpeta no es de confianza.', h('button', { class: 'pixel-btn small primary', onclick: onTrust }, 'Confiar…')),
      log,
      h('div', { class: 'chat-composer' }, textarea, h('button', { class: 'pixel-btn primary', disabled: !trusted, onclick: send, 'data-test': 'chat-send' }, 'Enviar')),
    ),
  );
  log.scrollTop = log.scrollHeight;
  if (trusted) textarea.focus();
  return { modeSelect };
}

function renderCard(store, agent, request) {
  if (request.toolName === 'AskUserQuestion') return questionCard(store, agent, request);
  if (request.toolName === 'ExitPlanMode') return planCard(store, agent, request);
  return permissionCard(store, agent, request);
}

function resolvedCard(card) {
  card.classList.add('resolved');
  card.querySelectorAll('button, input, textarea').forEach((element) => (element.disabled = true));
}

function permissionCard(store, agent, request) {
  const { action, detail } = request.display ?? describeTool(request.toolName, request.input);
  const feedback = h('textarea', { class: 'card-feedback hidden', rows: 2, placeholder: '¿Qué debería hacer distinto?' });
  const card = h(
    'div',
    { class: 'card permission', 'data-test': 'permission-card' },
    h('div', { class: 'card-title' }, `${agent.name} quiere ${action}`),
    request.decisionReason ? h('div', { class: 'card-reason' }, request.decisionReason) : null,
    detail ? h('pre', { class: 'card-detail' }, detail) : null,
    feedback,
    h(
      'div',
      { class: 'card-actions' },
      h('button', { class: 'pixel-btn ok', 'data-test': 'permission-allow', onclick: () => { resolvedCard(card); store.answer(request, { behavior: 'allow', updatedInput: request.input }, `✓ Permitido una vez: ${action}`); } }, 'Permitir'),
      request.suggestions?.length
        ? h('button', { class: 'pixel-btn ok', 'data-test': 'permission-always', onclick: () => { resolvedCard(card); store.answer(request, { behavior: 'allow', updatedInput: request.input, updatedPermissions: request.suggestions }, `✓ Permitido y recordado: ${action}`); } }, 'Permitir y no volver a preguntar')
        : null,
      h(
        'button',
        {
          class: 'pixel-btn danger',
          'data-test': 'permission-deny',
          onclick: () => {
            if (feedback.classList.contains('hidden')) {
              feedback.classList.remove('hidden');
              feedback.focus();
              return;
            }
            resolvedCard(card);
            const note = feedback.value.trim();
            store.answer(request, { behavior: 'deny', message: note ? `The user denied this and said: ${note}` : 'The user denied this action.' }, `✕ Negado: ${action}`);
          },
        },
        'Negar',
      ),
    ),
  );
  return card;
}

function questionCard(store, agent, request) {
  const questions = request.input?.questions ?? [];
  const selections = questions.map(() => new Set());
  const others = questions.map(() => h('input', { class: 'text-input small', placeholder: 'Otra respuesta…' }));
  const card = h(
    'div',
    { class: 'card question', 'data-test': 'question-card' },
    h('div', { class: 'card-title' }, `${agent.name} te pregunta`),
    questions.map((q, qi) =>
      h(
        'div',
        { class: 'question-block' },
        h('span', { class: 'chip' }, q.header),
        h('p', {}, q.question),
        h(
          'div',
          { class: 'question-options' },
          q.options.map((option) => {
            const button = h(
              'button',
              {
                class: 'option-btn',
                type: 'button',
                'data-test': 'question-option',
                onclick: () => {
                  if (!q.multiSelect) {
                    selections[qi].clear();
                    button.parentElement.querySelectorAll('.option-btn').forEach((b) => b.classList.remove('selected'));
                  }
                  if (selections[qi].has(option.label)) {
                    selections[qi].delete(option.label);
                    button.classList.remove('selected');
                  } else {
                    selections[qi].add(option.label);
                    button.classList.add('selected');
                  }
                },
              },
              h('strong', {}, option.label),
              option.description ? h('span', {}, option.description) : null,
            );
            return button;
          }),
        ),
        others[qi],
      ),
    ),
    h(
      'div',
      { class: 'card-actions' },
      h(
        'button',
        {
          class: 'pixel-btn ok',
          'data-test': 'question-submit',
          onclick: () => {
            const answers = {};
            questions.forEach((q, qi) => {
              const picked = [...selections[qi]];
              const other = others[qi].value.trim();
              if (other) picked.push(other);
              answers[q.question] = picked.length ? picked.join(', ') : '[No preference]';
            });
            resolvedCard(card);
            store.answer(request, { behavior: 'allow', updatedInput: { ...request.input, answers } }, `✓ Respondiste: ${Object.values(answers).join(' · ')}`);
          },
        },
        'Responder',
      ),
      h('button', { class: 'pixel-btn', onclick: () => { resolvedCard(card); store.answer(request, { behavior: 'deny', message: 'The user dismissed the questions.' }, '✕ Preguntas descartadas'); } }, 'Descartar'),
    ),
  );
  return card;
}

function planCard(store, agent, request) {
  const feedback = h('textarea', { class: 'card-feedback hidden', rows: 2, placeholder: '¿Qué le cambio al plan?' });
  const approve = (mode, summary) => {
    resolvedCard(card);
    store.get(agent.id).mode = mode;
    store.answer(request, { behavior: 'allow', updatedInput: request.input, updatedPermissions: [{ type: 'setMode', mode, destination: 'session' }] }, summary);
  };
  const card = h(
    'div',
    { class: 'card plan', 'data-test': 'plan-card' },
    h('div', { class: 'card-title' }, `${agent.name} terminó el plan. ¿Lo ejecuta?`),
    request.input?.plan ? h('pre', { class: 'card-detail' }, request.input.plan) : null,
    feedback,
    h(
      'div',
      { class: 'card-actions' },
      h('button', { class: 'pixel-btn ok', onclick: () => approve('acceptEdits', '✓ Plan aprobado (acepta ediciones solo)') }, 'Sí, y acepta ediciones solo'),
      h('button', { class: 'pixel-btn ok', onclick: () => approve('default', '✓ Plan aprobado (pregunta cada cambio)') }, 'Sí, pero pregúntame cada cambio'),
      h(
        'button',
        {
          class: 'pixel-btn danger',
          onclick: () => {
            if (feedback.classList.contains('hidden')) {
              feedback.classList.remove('hidden');
              feedback.focus();
              return;
            }
            resolvedCard(card);
            const note = feedback.value.trim();
            store.answer(request, { behavior: 'deny', message: note ? `Keep planning. The user said: ${note}` : 'Keep planning.' }, '✕ Sigue planeando');
          },
        },
        'No, sigue planeando',
      ),
    ),
  );
  return card;
}
