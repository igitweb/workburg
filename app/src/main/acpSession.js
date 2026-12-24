// One session with a non-Claude agent (Codex, Gemini CLI) over the Agent Client
// Protocol: JSON-RPC, one message per line, on the agent's stdin and stdout.
// It has the same interface as agentSession.js and turns what the agent says
// into the message shapes the rest of Workburg already understands, so the chat,
// the permission cards, the post-its and the meetings work the same.
//
// Permissions are the agent's own: Workburg only shows the card when the agent
// asks, and offers the modes the agent itself lists. No rules are invented here.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { t } from './i18n.js';

// ---------- JSON-RPC over stdio ----------
export function connectAcp(launch, { cwd, onNotification, onRequest, onExit }) {
  const child = spawn(launch.command, launch.args, {
    cwd,
    env: { ...process.env, ...launch.env },
    shell: launch.shell,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const pending = new Map();
  let nextId = 1;
  let buffer = '';
  let stderr = '';
  let exited = false;

  const write = (message) => {
    if (!exited && child.stdin.writable) child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  };
  const handle = async (message) => {
    if (message.id !== undefined && message.method === undefined) {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.error) waiter.reject(Object.assign(new Error(message.error.message ?? 'Agent error'), { code: message.error.code, data: message.error.data }));
      else waiter.resolve(message.result);
      return;
    }
    if (message.id === undefined) return onNotification?.(message.method, message.params ?? {});
    try {
      write({ id: message.id, result: (await onRequest?.(message.method, message.params ?? {})) ?? {} });
    } catch (error) {
      write({ id: message.id, error: { code: error.code ?? -32603, message: String(error.message ?? error) } });
    }
  };
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    let end;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (!line.startsWith('{')) continue;
      try {
        handle(JSON.parse(line));
      } catch {}
    }
  });
  child.stderr.on('data', (chunk) => (stderr = (stderr + chunk.toString()).slice(-4000)));
  child.stdin.on('error', () => {});
  const finish = (error) => {
    if (exited) return;
    exited = true;
    const reason = error ?? new Error(stderr.trim().split('\n').filter(Boolean).slice(-2).join(' ') || 'The agent stopped.');
    for (const waiter of pending.values()) waiter.reject(reason);
    pending.clear();
    onExit?.(reason);
  };
  child.on('error', finish);
  child.on('exit', () => finish());

  return {
    request(method, params) {
      if (exited) return Promise.reject(new Error('The agent is not running.'));
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        write({ id, method, params });
      });
    },
    notify: (method, params) => write({ method, params }),
    kill: () => child.kill(),
  };
}

export const methodNotFound = (method) => Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });

const CLIENT = {
  protocolVersion: 1,
  // Workburg does not lend its file system or terminals: the agent uses its own, with its own rules.
  clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
  clientInfo: { name: 'workburg', title: 'Workburg by igitweb', version: '1' },
};

// Agents answer -32000 when nobody is signed in.
const needsSignIn = (error) => error?.code === -32000 || /auth|sign.?in|log.?in|api key|credential/i.test(String(error?.message ?? ''));

// ---------- Sign-in ----------
// Runs the agent's own sign-in (its `authenticate` method), which opens the
// vendor's page in the browser. Resolves when the agent says it is done.
let login = null;

export function startProviderLogin(launch, methodId, cwd) {
  cancelProviderLogin();
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      if (login === current) login = null;
      connection.kill();
      resolve(result);
    };
    const connection = connectAcp(launch, { cwd, onRequest: (method) => Promise.reject(methodNotFound(method)), onExit: (error) => done({ ok: false, error: error.message }) });
    const current = { cancel: () => done({ ok: false, cancelled: true }) };
    login = current;
    (async () => {
      const init = await connection.request('initialize', CLIENT);
      const method = (init.authMethods ?? []).find((m) => m.id === methodId) ?? (init.authMethods ?? [])[0];
      if (!method) return done({ ok: true });
      await connection.request('authenticate', { methodId: method.id });
      done({ ok: true });
    })().catch((error) => done({ ok: false, error: error.message }));
  });
}

export function cancelProviderLogin() {
  login?.cancel();
  login = null;
}

// Whether the agent has a session: asks it to open a conversation and closes it.
export function providerSignedIn(launch, cwd) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      connection.kill();
      resolve(result);
    };
    const timer = setTimeout(() => done({ loggedIn: false, error: t('El agente tardó demasiado en contestar.') }), 45000);
    const connection = connectAcp(launch, { cwd, onRequest: (method) => Promise.reject(methodNotFound(method)), onExit: (error) => done({ loggedIn: false, error: error.message }) });
    (async () => {
      const init = await connection.request('initialize', CLIENT);
      await connection.request('session/new', { cwd, mcpServers: [] });
      done({ loggedIn: true, agent: init.agentInfo?.title ?? init.agentInfo?.name ?? null, version: init.agentInfo?.version ?? null });
    })().catch((error) => done(needsSignIn(error) ? { loggedIn: false } : { loggedIn: false, error: error.message }));
  });
}

// ---------- Session ----------
const KIND_ACTIONS = {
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

const commandOf = (rawInput) => {
  const command = rawInput?.command ?? rawInput?.cmd;
  return Array.isArray(command) ? command.join(' ') : typeof command === 'string' ? command : null;
};

function contentText(content = []) {
  return content
    .map((item) => {
      if (item.type === 'diff') return `${item.path}\n\n- ${String(item.oldText ?? '').slice(0, 600)}\n+ ${String(item.newText ?? '').slice(0, 600)}`;
      if (item.type === 'content' && item.content?.type === 'text') return item.content.text;
      return '';
    })
    .filter(Boolean)
    .join('\n')
    .slice(0, 20000);
}

// What a tool call is, in the words of a permission card.
export function describeToolCall(toolCall) {
  const kind = KIND_ACTIONS[toolCall.kind] ? toolCall.kind : 'other';
  const command = kind === 'execute' ? commandOf(toolCall.rawInput) : null;
  const paths = (toolCall.locations ?? []).map((l) => l.path).filter(Boolean);
  const extra = contentText(toolCall.content).slice(0, 1500);
  const detail = [command ?? toolCall.title, ...(command && toolCall.title !== command ? [toolCall.title] : []), ...paths.filter((p) => !String(toolCall.title).includes(p) && !extra.includes(p)), extra].filter(Boolean).join('\n\n');
  return { action: t(KIND_ACTIONS[kind]), detail };
}

function modesFrom(response) {
  if (response?.modes?.availableModes?.length) {
    return { via: 'mode', current: response.modes.currentModeId, modes: response.modes.availableModes.map((m) => ({ id: m.id, label: m.name, description: m.description ?? '' })) };
  }
  const option = (response?.configOptions ?? []).find((o) => o.category === 'mode' && o.type === 'select');
  if (option) {
    const flat = (option.options ?? []).flatMap((o) => (Array.isArray(o.options) ? o.options : [o]));
    return { via: 'config', configId: option.id, current: option.currentValue, modes: flat.map((o) => ({ id: o.value, label: o.name, description: o.description ?? '' })) };
  }
  return null;
}

export function createAcpSession({
  provider, // { id, label, authMethod }
  cwd,
  prepare, // async () => ({ launch, mcpServers, close })
  resumeSessionId,
  preamble, // Workburg's instructions, sent with the first message of a new conversation
  transcriptFile,
  autoAllow = () => false, // (toolCall) => true for Workburg's own harmless tools
  onPermissionRequest,
  onMessage,
}) {
  let connection = null;
  let resources = null;
  let sessionId = null;
  let closed = false;
  let firstPrompt = !resumeSessionId;
  let loading = false;
  let modeState = null;
  let text = '';
  let lastText = '';
  const tools = new Map();
  const openPermissions = new Set();

  const record = (role, value) => {
    if (!transcriptFile) return;
    try {
      fs.mkdirSync(path.dirname(transcriptFile), { recursive: true });
      fs.appendFileSync(transcriptFile, `${JSON.stringify({ role, text: value })}\n`);
    } catch {}
  };
  const emitModes = () => modeState && onMessage({ type: 'office_modes', modes: modeState.modes, current: modeState.current });
  const flushText = () => {
    if (!text.trim()) return (text = '');
    lastText = text;
    record('assistant', text);
    onMessage({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } });
    text = '';
  };

  const onNotification = (method, params) => {
    if (method !== 'session/update' || loading) return;
    const update = params.update ?? {};
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
        if (update.content?.type === 'text') text += update.content.text;
        break;
      case 'tool_call': {
        flushText();
        tools.set(update.toolCallId, update);
        const command = update.kind === 'execute' ? commandOf(update.rawInput) : null;
        const block = command
          ? { type: 'tool_use', id: update.toolCallId, name: 'Bash', input: { command, description: update.title === command ? '' : update.title } }
          : { type: 'tool_use', id: update.toolCallId, name: 'AcpTool', input: { title: update.title, kind: update.kind ?? 'other' } };
        onMessage({ type: 'assistant', message: { role: 'assistant', content: [block] } });
        break;
      }
      case 'tool_call_update': {
        const known = tools.get(update.toolCallId);
        if (!known || !['completed', 'failed'].includes(update.status)) break;
        tools.delete(update.toolCallId);
        const output = contentText(update.content ?? known.content) || (typeof update.rawOutput === 'string' ? update.rawOutput : '');
        onMessage({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: update.toolCallId, content: output, is_error: update.status === 'failed' }] } });
        break;
      }
      case 'plan':
        // The agent's plan is its task list: it becomes the post-its (not shown in the chat).
        onMessage({
          type: 'assistant',
          silent: true,
          message: { role: 'assistant', content: [{ type: 'tool_use', id: `plan-${randomUUID()}`, name: 'TodoWrite', input: { todos: (update.entries ?? []).map((e) => ({ content: e.content, status: e.status })) } }] },
        });
        break;
      case 'current_mode_update':
        if (modeState?.via === 'mode') {
          modeState.current = update.currentModeId;
          emitModes();
        }
        break;
      case 'config_option_update': {
        const next = modesFrom({ configOptions: update.configOptions });
        if (next && modeState?.via !== 'mode') {
          modeState = next;
          emitModes();
        }
        break;
      }
    }
  };

  const onRequest = async (method, params) => {
    if (method !== 'session/request_permission') throw methodNotFound(method);
    const toolCall = { ...(tools.get(params.toolCall?.toolCallId) ?? {}), ...(params.toolCall ?? {}) };
    const options = params.options ?? [];
    const pick = (...kinds) => kinds.map((kind) => options.find((o) => o.kind === kind)).find(Boolean);
    const selected = (option) => (option ? { outcome: { outcome: 'selected', optionId: option.optionId } } : { outcome: { outcome: 'cancelled' } });
    if (autoAllow(toolCall)) return selected(pick('allow_always', 'allow_once'));

    const always = pick('allow_always');
    const ticket = {};
    openPermissions.add(ticket);
    const result = await Promise.race([
      onPermissionRequest({
        toolName: 'AcpTool',
        input: { title: toolCall.title, kind: toolCall.kind ?? 'other' },
        suggestions: always ? [{ type: 'acpOption', optionId: always.optionId, label: always.name }] : [],
        display: describeToolCall(toolCall),
      }),
      new Promise((resolve) => (ticket.cancel = () => resolve(null))),
    ]);
    openPermissions.delete(ticket);
    if (!result) return { outcome: { outcome: 'cancelled' } };
    if (result.behavior === 'allow') return selected(result.updatedPermissions?.length ? always : pick('allow_once', 'allow_always'));
    return selected(pick('reject_once', 'reject_always'));
  };

  const fail = (error) => {
    if (closed) return;
    if (error?.code === 'NOT_INSTALLED') onMessage({ type: 'office_auth_required', provider: provider.id, label: provider.label, reason: 'install' });
    else if (needsSignIn(error)) onMessage({ type: 'office_auth_required', provider: provider.id, label: provider.label, reason: 'login' });
    else onMessage({ type: 'office_error', error: String(error?.message ?? error) });
  };

  const ready = (async () => {
    resources = await prepare();
    if (closed) return resources.close?.();
    connection = connectAcp(resources.launch, {
      cwd,
      onNotification,
      onRequest,
      onExit: () => {
        resources?.close?.();
        for (const ticket of openPermissions) ticket.cancel?.();
        onMessage({ type: 'office_session_closed' });
      },
    });
    const init = await connection.request('initialize', CLIENT);
    const mcpServers = init.agentCapabilities?.mcpCapabilities?.http ? resources.mcpServers : [];
    let response = null;
    if (resumeSessionId && init.agentCapabilities?.loadSession) {
      // Loading replays the old conversation as updates: Workburg keeps its own transcript, so skip them.
      loading = true;
      try {
        response = await connection.request('session/load', { sessionId: resumeSessionId, cwd, mcpServers });
        sessionId = resumeSessionId;
      } catch (error) {
        if (needsSignIn(error)) throw error;
      } finally {
        loading = false;
      }
    }
    if (!sessionId) {
      response = await connection.request('session/new', { cwd, mcpServers });
      sessionId = response.sessionId;
      firstPrompt = true;
    }
    modeState = modesFrom(response);
    onMessage({ type: 'system', subtype: 'init', session_id: sessionId });
    emitModes();
  })();
  ready.catch((error) => {
    fail(error);
    connection?.kill();
    if (!connection) {
      resources?.close?.();
      onMessage({ type: 'office_session_closed' });
    }
  });

  // One turn at a time, in the order the messages arrived.
  let queue = ready.catch(() => {});
  const runPrompt = async (message) => {
    await ready;
    const content = firstPrompt && preamble ? `${preamble}\n\n---\n\n${message}` : message;
    firstPrompt = false;
    lastText = '';
    const { stopReason } = await connection.request('session/prompt', { sessionId, prompt: [{ type: 'text', text: content }] });
    flushText();
    const subtype = stopReason === 'end_turn' ? 'success' : stopReason === 'cancelled' ? 'interrupted' : `error_${stopReason}`;
    onMessage({ type: 'result', subtype, result: lastText, session_id: sessionId });
  };

  return {
    send(message) {
      record('user', message);
      queue = queue.then(() =>
        runPrompt(message).catch((error) => {
          if (closed) return;
          flushText();
          // A failed start was already reported by `ready`.
          if (sessionId) fail(error);
          // quiet: the chat already showed why.
          onMessage({ type: 'result', subtype: 'error_during_execution', result: '', session_id: sessionId, quiet: true });
        }),
      );
    },
    async setPermissionMode(mode) {
      await ready;
      if (!modeState?.modes.some((m) => m.id === mode)) throw new Error(t('{provider} no tiene ese modo.', { provider: provider.label }));
      if (modeState.via === 'mode') await connection.request('session/set_mode', { sessionId, modeId: mode });
      else await connection.request('session/set_config_option', { sessionId, configId: modeState.configId, value: mode });
      modeState.current = mode;
      emitModes();
    },
    async interrupt() {
      if (!sessionId) return;
      for (const ticket of openPermissions) ticket.cancel?.();
      connection.notify('session/cancel', { sessionId });
    },
    close() {
      closed = true;
      connection?.kill();
      if (!connection) resources?.close?.();
    },
  };
}

// The saved conversation of an ACP agent, in the shape the chat history expects.
export function readTranscript(file) {
  try {
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .slice(-200)
      .map((line) => JSON.parse(line))
      .map(({ role, text: value }) => (role === 'user' ? { type: 'user', message: { role, content: value } } : { type: 'assistant', message: { role, content: [{ type: 'text', text: value }] } }));
  } catch {
    return [];
  }
}
