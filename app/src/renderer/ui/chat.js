// Chat with one agent, with the cards Claude Code shows in the terminal:
// permission requests, Claude's questions (AskUserQuestion) and plan approval.
import { renderMarkdown } from './screen.js';
import { h } from './dom.js';
import { portraitCanvas } from './forms.js';
import { t } from '../i18n.js';

// Claude Code's modes. Other providers list their own when the conversation starts.
const MODES = [
  { id: 'default', label: t('Preguntar antes de actuar') },
  { id: 'acceptEdits', label: t('Aceptar ediciones solo') },
  { id: 'plan', label: t('Solo planear') },
  { id: 'auto', label: t('Automático (clasificador)') },
];

const ACP_KINDS = {
  read: t('leer un archivo'),
  edit: t('editar un archivo'),
  delete: t('borrar un archivo'),
  move: t('mover un archivo'),
  search: t('buscar en los archivos'),
  execute: t('correr un comando'),
  fetch: t('abrir una página web'),
  think: t('pensar un paso'),
  switch_mode: t('cambiar de modo'),
  other: t('usar una herramienta'),
};

export function describeTool(toolName, input = {}) {
  const file = input.file_path || input.notebook_path || input.path;
  switch (toolName) {
    case 'Write':
      return { action: t('crear o reescribir un archivo'), detail: `${file}\n\n${String(input.content ?? '').slice(0, 1500)}` };
    case 'Edit':
    case 'MultiEdit':
      return { action: t('editar un archivo'), detail: `${file}\n\n- ${String(input.old_string ?? '').slice(0, 600)}\n+ ${String(input.new_string ?? '').slice(0, 600)}` };
    case 'NotebookEdit':
      return { action: t('editar un notebook'), detail: file };
    case 'Bash':
    case 'PowerShell':
      return { action: t('correr un comando'), detail: `${input.command ?? ''}${input.description ? `\n\n${input.description}` : ''}` };
    case 'Read':
      return { action: t('leer un archivo'), detail: file };
    case 'WebFetch':
      return { action: t('abrir una página web'), detail: input.url };
    case 'WebSearch':
      return { action: t('buscar en internet'), detail: input.query };
    case 'TaskCreate':
      return { action: t('anotar la tarea «{task}»', { task: input.subject ?? '' }), detail: input.description };
    case 'TaskUpdate':
      return { action: t('actualizar una tarea del tablero'), detail: JSON.stringify(input) };
    case 'TaskList':
    case 'TaskGet':
      return { action: t('revisar sus tareas'), detail: '' };
    case 'ToolSearch':
      return { action: t('buscar una herramienta'), detail: input.query };
    case 'Glob':
    case 'Grep':
      return { action: t('buscar en los archivos'), detail: input.pattern };
    case 'Agent':
    case 'Task':
      return { action: t('mandar a un ayudante'), detail: input.description ?? input.prompt };
    case 'mcp__office__assign_task':
      return { action: t('asignar la tarea «{task}»', { task: input.task ?? '' }), detail: input.details };
    case 'mcp__office__list_team':
      return { action: t('revisar quién trabaja en la ciudad'), detail: '' };
    case 'mcp__office__read_whiteboard':
      return { action: t('leer la pizarra'), detail: '' };
    case 'mcp__office__add_to_whiteboard':
      return { action: t('escribir en la pizarra'), detail: [...(input.notes ?? []).map((n) => `🗒 ${n.text}`), ...(input.arrows ?? []).map((a) => `➡ ${a.from} → ${a.to}`)].join('\n') };
    case 'mcp__office__show_on_screen':
      return { action: t('mostrar algo en la pantalla'), detail: input.url ?? input.path ?? '' };
    case 'AcpTool':
      // A tool of a non-Claude agent: its kind and the title the agent gave it.
      return { action: `${ACP_KINDS[input.kind] ?? ACP_KINDS.other}${input.title ? `: ${String(input.title).slice(0, 160)}` : ''}`, detail: input.title };
    case 'Skill':
      return { action: t('usar la habilidad {skill}', { skill: input.skill ?? '' }), detail: input.args };
    default:
      return { action: t('usar la herramienta {tool}', { tool: toolName }), detail: JSON.stringify(input, null, 2).slice(0, 1500) };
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
    this.push(agentId, { kind: 'system', text: t('— Conversación retomada —') });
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
      case 'office_remote_user':
        // Written from claude.ai or the phone (Remote Control).
        this.push(agentId, { kind: 'user', text: `📱 ${message.text}` });
        this.setBusy(agentId, true);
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
        if (message.subtype === 'interrupted') this.push(agentId, { kind: 'system', text: t('Turno detenido.') });
        else if (message.subtype !== 'success' && !message.quiet) this.push(agentId, { kind: 'error', text: t('El turno terminó con error ({reason}).', { reason: message.subtype }) });
        for (const denial of message.permission_denials ?? []) this.push(agentId, { kind: 'denied', text: t('✕ No se permitió: {action}', { action: describeTool(denial.tool_name, denial.tool_input).action }) });
        this.setBusy(agentId, false);
        break;
      case 'office_error':
        this.push(agentId, { kind: 'error', text: t('Error: {error}', { error: message.error }) });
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

  // Answered from another device, or the turn stopped before anyone answered.
  cancelPermission(agentId, id) {
    const chat = this.get(agentId);
    const request = chat.pending.get(id);
    if (!request) return;
    chat.pending.delete(id);
    request.closed = true;
    request.closeCard?.();
    this.push(agentId, { kind: 'system', text: t('Esa tarjeta ya no espera respuesta: se contestó desde otro dispositivo o el turno se detuvo.') });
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

export function renderChat(container, { store, agent, subtitle, trusted, onTrust, onModeChange, onEdit, onConnect, defaultModel, onModelChange }) {
  const chat = store.get(agent.id);
  const ownModes = (agent.provider ?? 'claude') !== 'claude';
  const log = h('div', { class: 'chat-log', 'data-test': 'chat-log' });
  const textarea = h('textarea', { class: 'chat-input', rows: 2, placeholder: trusted ? t('Escríbele a {name}…', { name: agent.name }) : t('Primero confía en la carpeta'), disabled: !trusted, 'data-test': 'chat-input' });
  const modeSelect = h('select', { class: 'mode-select', 'data-test': 'mode-select' });
  const modeList = () => (ownModes ? chat.modes ?? [] : MODES);
  const fillModes = () => {
    const modes = modeList();
    modeSelect.replaceChildren(...(modes.length ? modes.map((m) => h('option', { value: m.id, title: m.description ?? '' }, m.label)) : [h('option', { value: '' }, t('Modo: el del proveedor'))]));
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
      store.push(agent.id, { kind: 'system', text: t('Modo: {mode}', { mode: modeList().find((m) => m.id === modeSelect.value)?.label ?? modeSelect.value }) });
      onModeChange?.();
    } catch (error) {
      modeSelect.value = chat.mode;
      store.push(agent.id, { kind: 'error', text: t('No se pudo cambiar el modo: {error}', { error: error.message }) });
    }
  });

  const modelTools = ownModes ? [] : modelPicker(store, agent, { trusted, defaultModel, onModelChange });

  const send = () => {
    const text = textarea.value.trim();
    if (!text || !trusted) return;
    textarea.value = '';
    store.push(agent.id, { kind: 'user', text });
    store.setBusy(agent.id, true);
    window.office.sendMessage({ agentId: agent.id, text }).catch((error) => {
      store.push(agent.id, { kind: 'error', text: t('Error: {error}', { error: error.message }) });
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
          h('div', { class: 'card-title' }, install ? t('Falta instalar el agente de {provider}', { provider: entry.label }) : t('Falta conectar tu cuenta de {provider}', { provider: entry.label })),
          h('div', { class: 'card-reason' }, install ? t('{name} trabaja con {provider}. Instálalo y vuelve a mandar tu mensaje.', { name: agent.name, provider: entry.label }) : t('{name} trabaja con {provider}. Conecta tu cuenta y vuelve a mandar tu mensaje.', { name: agent.name, provider: entry.label })),
          h('div', { class: 'card-actions' }, h('button', { class: 'pixel-btn ok', 'data-test': 'connect-open', onclick: () => onConnect?.(entry.provider) }, install ? t('Instalar…') : t('Conectar cuenta…'))),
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
        onEdit ? h('button', { class: 'pixel-btn small chat-edit', title: t('Editar nombre y apariencia'), 'data-test': 'edit-agent', onclick: onEdit }, '✏️') : null,
      ),
      h(
        'div',
        { class: 'chat-toolbar' },
        modeSelect,
        ...modelTools,
        h('button', { class: 'pixel-btn small', onclick: () => window.office.interrupt({ agentId: agent.id }) }, t('Detener')),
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
          t('Nueva conversación'),
        ),
      ),
      trusted ? null : h('div', { class: 'trust-banner' }, t('Esta carpeta no es de confianza.'), h('button', { class: 'pixel-btn small primary', onclick: onTrust }, t('Confiar…'))),
      log,
      h('div', { class: 'chat-composer' }, textarea, h('button', { class: 'pixel-btn primary', disabled: !trusted, onclick: send, 'data-test': 'chat-send' }, t('Enviar'))),
    ),
  );
  log.scrollTop = log.scrollHeight;
  if (trusted) textarea.focus();
  return { modeSelect };
}

let modelsPromise = null;
// A newer Claude Code may know new models; the main process keeps the list.
window.office.onSettingsChanged(() => (modelsPromise = null));

// Which Claude model the agent works with, plus a button to give it to every agent.
function modelPicker(store, agent, { trusted, defaultModel, onModelChange }) {
  let current = agent.model ?? '';
  let models = [];
  const select = h('select', { class: 'mode-select', title: t('Modelo de Claude'), 'data-test': 'model-select' });
  const labelOf = (value) => models.find((m) => m.value === value)?.label ?? value;
  const fill = () => {
    const inherited = defaultModel ? t('Modelo: el de la ciudad ({model})', { model: labelOf(defaultModel) }) : t('Modelo: el de Claude Code');
    // A saved model the account no longer lists still shows, so the choice is never hidden.
    const extra = current && !models.some((m) => m.value === current) ? [{ value: current, label: current }] : [];
    select.replaceChildren(h('option', { value: '' }, inherited), ...[...extra, ...models].map((m) => h('option', { value: m.value, title: m.description ?? '' }, m.label)));
    select.value = current;
  };
  const apply = async (model, all) => {
    select.disabled = everyone.disabled = true;
    try {
      const snapshot = await window.office.setModel({ agentId: agent.id, model, all });
      const label = select.selectedOptions[0]?.textContent ?? model;
      store.push(agent.id, { kind: 'system', text: all ? t('Todos los agentes de Claude: {model}', { model: label }) : t('Modelo: {model}', { model: label }) });
      if (all) {
        defaultModel = model || undefined;
        current = '';
      } else current = model;
      onModelChange?.(snapshot);
    } catch (error) {
      store.push(agent.id, { kind: 'error', text: t('No se pudo cambiar el modelo: {error}', { error: error.message }) });
    } finally {
      select.disabled = everyone.disabled = false;
      fill();
    }
  };
  const everyone = h('button', { class: 'pixel-btn small', title: t('Usar este modelo en todos los agentes de Claude'), 'data-test': 'model-all', onclick: () => apply(select.value || defaultModel || '', true) }, t('Usar en todos'));
  select.addEventListener('change', () => apply(select.value, false));
  fill();
  if (trusted) {
    modelsPromise ??= window.office.listModels();
    modelsPromise
      .then((list) => {
        models = list;
        fill();
      })
      .catch((error) => {
        modelsPromise = null;
        select.title = t('No se pudo leer la lista de modelos: {error}', { error: error.message });
      });
  }
  return [select, everyone];
}

function renderCard(store, agent, request) {
  const cards = { AskUserQuestion: questionCard, ExitPlanMode: planCard };
  const card = (cards[request.toolName] ?? permissionCard)(store, agent, request);
  request.closeCard = () => resolvedCard(card);
  if (request.closed) request.closeCard();
  return card;
}

function resolvedCard(card) {
  card.classList.add('resolved');
  card.querySelectorAll('button, input, textarea').forEach((element) => (element.disabled = true));
}

function permissionCard(store, agent, request) {
  const { action, detail } = request.display ?? describeTool(request.toolName, request.input);
  const feedback = h('textarea', { class: 'card-feedback hidden', rows: 2, placeholder: t('¿Qué debería hacer distinto?') });
  const card = h(
    'div',
    { class: 'card permission', 'data-test': 'permission-card' },
    h('div', { class: 'card-title' }, t('{name} quiere {action}', { name: agent.name, action })),
    request.decisionReason ? h('div', { class: 'card-reason' }, request.decisionReason) : null,
    detail ? h('pre', { class: 'card-detail' }, detail) : null,
    feedback,
    h(
      'div',
      { class: 'card-actions' },
      h('button', { class: 'pixel-btn ok', 'data-test': 'permission-allow', onclick: () => { resolvedCard(card); store.answer(request, { behavior: 'allow', updatedInput: request.input }, t('✓ Permitido una vez: {action}', { action })); } }, t('Permitir')),
      request.suggestions?.length
        ? h('button', { class: 'pixel-btn ok', 'data-test': 'permission-always', onclick: () => { resolvedCard(card); store.answer(request, { behavior: 'allow', updatedInput: request.input, updatedPermissions: request.suggestions }, t('✓ Permitido y recordado: {action}', { action })); } }, t('Permitir y no volver a preguntar'))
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
            store.answer(request, { behavior: 'deny', message: note ? `The user denied this and said: ${note}` : 'The user denied this action.' }, t('✕ Negado: {action}', { action }));
          },
        },
        t('Negar'),
      ),
    ),
  );
  return card;
}

function questionCard(store, agent, request) {
  const questions = request.input?.questions ?? [];
  const selections = questions.map(() => new Set());
  const others = questions.map(() => h('input', { class: 'text-input small', placeholder: t('Otra respuesta…') }));
  const card = h(
    'div',
    { class: 'card question', 'data-test': 'question-card' },
    h('div', { class: 'card-title' }, t('{name} te pregunta', { name: agent.name })),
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
            store.answer(request, { behavior: 'allow', updatedInput: { ...request.input, answers } }, t('✓ Respondiste: {answers}', { answers: Object.values(answers).join(' · ') }));
          },
        },
        t('Responder'),
      ),
      h('button', { class: 'pixel-btn', onclick: () => { resolvedCard(card); store.answer(request, { behavior: 'deny', message: 'The user dismissed the questions.' }, t('✕ Preguntas descartadas')); } }, t('Descartar')),
    ),
  );
  return card;
}

function planCard(store, agent, request) {
  const feedback = h('textarea', { class: 'card-feedback hidden', rows: 2, placeholder: t('¿Qué le cambio al plan?') });
  const approve = (mode, summary) => {
    resolvedCard(card);
    store.get(agent.id).mode = mode;
    store.answer(request, { behavior: 'allow', updatedInput: request.input, updatedPermissions: [{ type: 'setMode', mode, destination: 'session' }] }, summary);
  };
  const card = h(
    'div',
    { class: 'card plan', 'data-test': 'plan-card' },
    h('div', { class: 'card-title' }, t('{name} terminó el plan. ¿Lo ejecuta?', { name: agent.name })),
    request.input?.plan ? h('pre', { class: 'card-detail' }, request.input.plan) : null,
    feedback,
    h(
      'div',
      { class: 'card-actions' },
      h('button', { class: 'pixel-btn ok', onclick: () => approve('acceptEdits', t('✓ Plan aprobado (acepta ediciones solo)')) }, t('Sí, y acepta ediciones solo')),
      h('button', { class: 'pixel-btn ok', onclick: () => approve('default', t('✓ Plan aprobado (pregunta cada cambio)')) }, t('Sí, pero pregúntame cada cambio')),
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
            store.answer(request, { behavior: 'deny', message: note ? `Keep planning. The user said: ${note}` : 'Keep planning.' }, t('✕ Sigue planeando'));
          },
        },
        t('No, sigue planeando'),
      ),
    ),
  );
  return card;
}
