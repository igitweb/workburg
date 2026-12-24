// A scripted Agent Client Protocol agent for the self-test
// (OFFICE_FAKE_PROVIDER points here). It behaves like Codex or Gemini CLI do
// on the wire, with no account and no network: sign-in is a file in
// OFFICE_FAKE_HOME, and every turn follows the same script:
//   plan → text → an edit that asks for permission → a call to Workburg's own
//   whiteboard tool over MCP → final text.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const home = process.env.OFFICE_FAKE_HOME ?? process.cwd();
const authFile = path.join(home, 'fake-auth');
const sessionsFile = path.join(home, 'fake-sessions.json');
const loadSessions = () => {
  try {
    return JSON.parse(fs.readFileSync(sessionsFile, 'utf8'));
  } catch {
    return {};
  }
};
const sessions = loadSessions(); // id -> { cwd, turns }
const live = new Map(); // id -> { mcpServers, mode, cancelled }
const MODES = [
  { id: 'ask', name: 'Preguntar siempre', description: 'Asks before every change.' },
  { id: 'auto', name: 'Automático', description: 'Never asks.' },
];

const write = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const pending = new Map();
let nextId = 1;
const request = (method, params) =>
  new Promise((resolve, reject) => {
    const id = `agent-${nextId++}`;
    pending.set(id, { resolve, reject });
    write({ id, method, params });
  });
const update = (sessionId, body) => write({ method: 'session/update', params: { sessionId, update: body } });
const fail = (code, message) => Object.assign(new Error(message), { code });

// Calls a tool of an MCP server over streamable HTTP, the way a real agent would.
async function callMcpTool(server, name, args) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  const post = async (body, extra = {}) => {
    const response = await fetch(server.url, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) });
    const text = await response.text();
    const data = text.startsWith('{') ? text : (text.split('\n').filter((line) => line.startsWith('data:')).at(-1) ?? '').slice(5);
    return { session: response.headers.get('mcp-session-id'), json: data.trim() ? JSON.parse(data) : null };
  };
  const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'fake-agent', version: '1' } } });
  const session = { 'mcp-session-id': init.session, 'mcp-protocol-version': init.json.result.protocolVersion };
  await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, session);
  const result = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }, session);
  return result.json.result;
}

async function askPermission(sessionId, toolCall) {
  const response = await request('session/request_permission', {
    sessionId,
    toolCall,
    options: [
      { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
      { optionId: 'always', name: 'Always allow', kind: 'allow_always' },
      { optionId: 'no', name: 'Reject', kind: 'reject_once' },
    ],
  });
  return response.outcome?.outcome === 'selected' && ['yes', 'always'].includes(response.outcome.optionId) ? response.outcome.optionId : null;
}

async function prompt({ sessionId, prompt: blocks }) {
  const state = live.get(sessionId);
  if (!state) throw fail(-32602, 'Unknown session');
  state.cancelled = false;
  const text = blocks.map((b) => b.text ?? '').join('\n');
  const saved = (sessions[sessionId] ??= { cwd: state.cwd, turns: 0 });
  saved.turns += 1;
  fs.writeFileSync(sessionsFile, JSON.stringify(sessions));

  update(sessionId, { sessionUpdate: 'plan', entries: [{ content: 'Crear el archivo de prueba', priority: 'medium', status: 'in_progress' }, { content: 'Avisar en la pizarra', priority: 'medium', status: 'pending' }] });
  update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Voy a crear ' } });
  update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'el archivo.' } });

  const file = path.join(state.cwd, 'fake-provider.txt');
  const edit = { toolCallId: `edit-${saved.turns}`, title: 'Write fake-provider.txt', kind: 'edit', status: 'pending', locations: [{ path: file }], content: [{ type: 'diff', path: file, oldText: null, newText: 'hola desde otro proveedor' }] };
  update(sessionId, { sessionUpdate: 'tool_call', ...edit });
  const allowed = state.mode === 'auto' ? 'yes' : await askPermission(sessionId, edit);
  if (state.cancelled) return { stopReason: 'cancelled' };
  if (allowed) fs.writeFileSync(file, 'hola desde otro proveedor');
  update(sessionId, { sessionUpdate: 'tool_call_update', toolCallId: edit.toolCallId, status: allowed ? 'completed' : 'failed' });

  // Workburg's own tool: Workburg must let this one through without a card.
  let board = 'sin pizarra';
  const office = state.mcpServers.find((server) => server.name === 'office');
  if (office) {
    const call = { toolCallId: `board-${saved.turns}`, title: 'office.add_to_whiteboard', kind: 'other', status: 'pending', rawInput: { notes: [{ text: 'Nota del proveedor de prueba' }] } };
    update(sessionId, { sessionUpdate: 'tool_call', ...call });
    if (await askPermission(sessionId, call)) {
      const result = await callMcpTool(office, 'add_to_whiteboard', call.rawInput).catch((error) => ({ content: [{ text: `error: ${error.message}` }] }));
      board = result.content?.[0]?.text ?? 'sin respuesta';
    } else board = 'negado';
    update(sessionId, { sessionUpdate: 'tool_call_update', toolCallId: call.toolCallId, status: 'completed' });
  }

  update(sessionId, { sessionUpdate: 'plan', entries: [{ content: 'Crear el archivo de prueba', priority: 'medium', status: 'completed' }, { content: 'Avisar en la pizarra', priority: 'medium', status: 'completed' }] });
  const report = `Listo. turno=${saved.turns} archivo=${allowed ? 'creado' : 'negado'} instrucciones=${/you are "/.test(text) ? 'sí' : 'no'} pizarra=[${board}]`;
  update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: report } });
  return { stopReason: 'end_turn' };
}

const methods = {
  initialize: () => ({
    protocolVersion: 1,
    agentCapabilities: { loadSession: true, mcpCapabilities: { http: true, sse: false }, promptCapabilities: {} },
    authMethods: [{ id: 'fake-login', name: 'Fake login', description: 'Writes a file.' }],
    agentInfo: { name: 'fake-agent', title: 'Fake agent', version: '1.0.0' },
  }),
  authenticate: () => {
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(authFile, 'ok');
    return {};
  },
  'session/new': ({ cwd, mcpServers }) => {
    if (!fs.existsSync(authFile)) throw fail(-32000, 'Authentication required');
    const sessionId = `fake-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    live.set(sessionId, { cwd, mcpServers: mcpServers ?? [], mode: 'ask' });
    return { sessionId, modes: { currentModeId: 'ask', availableModes: MODES } };
  },
  'session/load': ({ sessionId, cwd, mcpServers }) => {
    if (!fs.existsSync(authFile)) throw fail(-32000, 'Authentication required');
    if (!sessions[sessionId]) throw fail(-32002, 'Session not found');
    live.set(sessionId, { cwd, mcpServers: mcpServers ?? [], mode: 'ask' });
    // Real agents replay the old conversation here; Workburg must ignore it.
    update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'REPLAY (must not show up)' } });
    return { modes: { currentModeId: 'ask', availableModes: MODES } };
  },
  'session/set_mode': ({ sessionId, modeId }) => {
    live.get(sessionId).mode = modeId;
    return {};
  },
  'session/prompt': prompt,
};

readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.method === undefined) {
    const waiter = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) waiter?.reject(fail(message.error.code, message.error.message));
    else waiter?.resolve(message.result);
    return;
  }
  if (message.method === 'session/cancel') {
    const state = live.get(message.params?.sessionId);
    if (state) state.cancelled = true;
    return;
  }
  if (message.id === undefined) return;
  try {
    const handler = methods[message.method];
    if (!handler) throw fail(-32601, `Method not found: ${message.method}`);
    write({ id: message.id, result: await handler(message.params ?? {}) });
  } catch (error) {
    write({ id: message.id, error: { code: error.code ?? -32603, message: String(error.message ?? error) } });
  }
});
