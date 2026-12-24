// Runs one Agent SDK session per city agent (the mayor, each building's
// director and each office's agent), routes their messages and permission
// requests to the window, keeps post-its in sync with the agents' own task
// lists, and carries meeting assignments between agents.
import { randomUUID } from 'node:crypto';
import { createSdkMcpServer, getSessionMessages, tool } from '@anthropic-ai/claude-agent-sdk';

import { z } from 'zod';
import { createAgentSession, listModels } from './agentSession.js';
import { createAcpSession, readTranscript } from './acpSession.js';
import { startMcpBridge } from './mcpBridge.js';
import { isFolderTrusted } from './trust.js';
import { PROVIDERS, providerOf, resolveLaunch } from './providers.js';
import { claudePath } from './claudeBinary.js';
import { addFromAgent, describeBoard, loadBoard, saveBoard } from './boards.js';
import { absolutePath } from './files.js';
import { allAgents, dataDir, findAgent, findTarget, saveCity } from './store.js';
import { t } from './i18n.js';
import fs from 'node:fs';
import path from 'node:path';


const ASSIGN_TOOL = 'mcp__office__assign_task';
const TEAM_TOOL = 'mcp__office__list_team';
// Workburg's own tools that only touch Workburg itself (its whiteboard and screen): no permission card.
const ROOM_TOOLS = ['mcp__office__read_whiteboard', 'mcp__office__add_to_whiteboard', 'mcp__office__show_on_screen'];
const shortName = (tool) => tool.replace('mcp__office__', '');

// Agents that are not Claude keep their conversation in Workburg's own transcript.
const transcriptFile = (agentId) => path.join(dataDir, 'transcripts', `${agentId}.jsonl`);

// The room (whiteboard and screen) of an agent: the hall, its meeting room or its office.
export function roomKeyOf(found) {
  if (found.role === 'mayor') return 'hall';
  if (found.role === 'director') return found.building.id;
  return found.office.id;
}

export class AgentManager {
  constructor({ getCity, send, folderForKey, onWorkingChange = () => {}, onRemoteChange = () => {} }) {
    this.getCity = getCity;
    this.send = send;
    this.folderForKey = folderForKey;
    this.onWorkingChange = onWorkingChange;
    this.onRemoteChange = onRemoteChange;
    this.working = new Set(); // agents in the middle of a turn
    this.remoteEnabled = false;
    this.remote = new Map(); // agentId -> { state, url, error }
    this.sessions = new Map();
    this.pendingPermissions = new Map();
    this.pendingTaskCreates = new Map();
    // agentId -> assignments that agent is working on: [{ fromAgentId, taskKey, postitId }]
    this.openAssignments = new Map();
  }

  // ---------- Prompts and meeting tools ----------
  systemPromptFor(found) {
    const intro = 'In this app (Workburg, a visual interface for Claude Code shaped like a city)';
    const plain = 'The user may not know how to use a terminal: explain things simply and in the language the user writes in.';
    const provider = providerOf(found.agent);
    // Claude gets these lines as its system prompt; other agents get them with their first message.
    const other =
      provider === 'claude'
        ? null
        : 'These are standing instructions from the Workburg app, not a request from the user. Your Workburg tools come from the MCP server named "office". If the folder has a CLAUDE.md file, read it and follow it as project instructions, together with your own instruction files.';
    const tasks = 'Track multi-step work with your task list tool: those tasks appear as post-its on your board.';
    const room = [
      'Your room has a whiteboard: the user lays out ideas there with notes, boxes, frames, arrows, sketches, images, links and files. Read it with read_whiteboard whenever the user mentions the whiteboard ("pizarra"). Arrows mean connections or order; frames group related items.',
      'When the user sends you the whiteboard with a request, first restate in a few short lines what you understood (goal, steps, materials you will use) and wait for their confirmation before doing the work.',
      'You can add notes and arrows to the whiteboard with add_to_whiteboard (for a plan, a diagram or questions), and show a web page (for example a local dev server) or a file on your room\'s screen with show_on_screen.',
    ].join(' ');
    if (found.role === 'mayor') {
      return [
        `${intro} you are "${found.agent.name}", the user's general assistant, working from the town hall.`,
        plain,
        'You can call a general meeting: use list_team to see every building (company), its director and its offices (projects), then assign_task to hand each piece of work to an office, or to a building to give it to its director.',
        'Each assignment shows up as a post-it in that office and the agent starts on it; when it finishes, its report comes back to you as a message. Then summarize the results for the user.',
        room,
        other,
      ].filter(Boolean).join('\n');
    }
    if (found.role === 'director') {
      return [
        `${intro} you are "${found.agent.name}", the general director of the building "${found.building.name}" (a company or big project in ${found.building.folder}).`,
        plain,
        "You run this building's meeting room: use list_team to see its offices (projects) and assign_task to hand work to them. Their reports come back to you as messages; then summarize for the user or for whoever assigned you the work.",
        tasks,
        room,
        other,
      ].filter(Boolean).join('\n');
    }
    return [
      `${intro} you are "${found.agent.name}", the agent of the office "${found.office.name}" in the building "${found.building.name}".`,
      plain,
      tasks,
      'Work assigned in a meeting arrives as a message starting with "Encargo de". When you finish it, end with a one- or two-sentence summary of what you did: it is sent back as your report.',
      room,
      other,
    ].filter(Boolean).join('\n');
  }

  teamFor(found) {
    const city = this.getCity();
    const buildings = found.role === 'director' ? [found.building] : city.buildings;
    return buildings.map((b) => ({
      building_id: b.id,
      building: b.name,
      folder: b.folder,
      director: found.role === 'mayor' ? b.director.name : undefined,
      offices: b.offices.map((o) => ({ office_id: o.id, office: o.name, agent: o.agent.name, folder: o.folder })),
    }));
  }

  officeServer(agentId, found) {
    const text = (value) => ({ content: [{ type: 'text', text: value }] });
    const targets = found.role === 'mayor' ? 'an office_id, or a building_id to give it to that building\'s director' : 'an office_id of this building';
    const key = roomKeyOf(found);
    const roomTools = [
      tool('read_whiteboard', "Read your room's whiteboard: every note, box, frame, link, file and image, which frame holds what, and the arrows between items. Images come attached.", {}, async () => {
        const { text: description, images } = describeBoard(key, loadBoard(key), { folder: found.cwd });
        return {
          content: [
            { type: 'text', text: description },
            ...images.flatMap((image) => [{ type: 'text', text: `Image [${image.id}]:` }, { type: 'image', data: image.data, mimeType: image.mimeType }]),
          ],
        };
      }),
      tool(
        'add_to_whiteboard',
        "Add sticky notes and arrows to your room's whiteboard, for a plan, a diagram, questions or results. Notes without \"near\" go in a column next to the existing content. Arrows connect item ids (from read_whiteboard or from the notes you just added, which this tool returns).",
        {
          notes: z.array(z.object({ text: z.string(), near: z.string().optional().describe('id of an item to place the note next to'), color: z.string().optional() })).optional(),
          arrows: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional() })).optional(),
        },
        async ({ notes, arrows }) => {
          const board = loadBoard(key);
          const { added, errors } = addFromAgent(board, { notes, arrows }, found.agent.name);
          const saved = saveBoard(key, board);
          this.send('board-changed', { key, board: saved });
          return text(`Added: ${added.join(', ') || 'nothing'}.${errors.length ? ` Problems: ${errors.join(' ')}` : ''}`);
        },
      ),
      tool(
        'show_on_screen',
        "Show something on your room's screen in Workburg: a web page (url, for example http://localhost:3000) or a file of your folder (path, relative to it: video, PDF, image, or a Markdown presentation with slides separated by ---).",
        { url: z.string().optional(), path: z.string().optional(), title: z.string().optional() },
        async ({ url, path: relativePath, title }) => {
          if (url && !/^https?:\/\//.test(url)) return { ...text('Only http:// or https:// addresses.'), isError: true };
          if (relativePath) {
            try {
              if (!fs.statSync(absolutePath(found.cwd, relativePath)).isFile()) throw new Error();
            } catch {
              return { ...text(`No file "${relativePath}" inside ${found.cwd}.`), isError: true };
            }
          }
          if (!url && !relativePath) return { ...text('Give a url or a path.'), isError: true };
          this.send('screen-show', { key, agentId, url, path: relativePath, title });
          return text('It is on the screen now.');
        },
      ),
    ];
    if (found.role === 'office') return createSdkMcpServer({ name: 'office', version: '1.0.0', tools: roomTools });
    return createSdkMcpServer({
      name: 'office',
      version: '1.0.0',
      tools: [
        ...roomTools,
        tool('list_team', 'List the buildings (companies), their directors and their offices (projects) you can assign work to, with their ids and folders.', {}, async () =>
          text(JSON.stringify(this.teamFor(found), null, 2)),
        ),
        tool(
          'assign_task',
          `Assign a piece of work in a meeting. "to" is ${targets}. The work appears as a post-it on that board and its agent starts on it; its report comes back to you as a message.`,
          { to: z.string().describe('office_id or building_id from list_team'), task: z.string().describe('Short title for the post-it'), details: z.string().optional().describe('Everything the agent needs to know to do it') },
          async ({ to, task, details }) => {
            const result = this.assign(agentId, found, { to, task, details });
            return result.error ? { ...text(result.error), isError: true } : text(result.ok);
          },
        ),
      ],
    });
  }

  assign(fromAgentId, found, { to, task, details }) {
    const city = this.getCity();
    const target = findTarget(city, to);
    if (!target) return { error: `Unknown id "${to}". Use list_team to get valid ids.` };
    if (found.role === 'director' && target.building.id !== found.building.id) return { error: 'Directors can only assign work to offices of their own building.' };
    if (found.role === 'director' && !target.office) return { error: 'Assign to an office_id.' };
    if (target.agentId === fromAgentId) return { error: 'You cannot assign work to yourself.' };

    const postit = { id: `junta-${randomUUID().slice(0, 8)}`, text: task, status: 'in_progress', source: 'junta', from: found.agent.name };
    (city.tasks[target.taskKey] ??= []).push(postit);
    saveCity(city);
    this.send('tasks-changed', { officeId: target.taskKey, tasks: city.tasks[target.taskKey] });

    const list = this.openAssignments.get(target.agentId) ?? [];
    list.push({ fromAgentId, taskKey: target.taskKey, postitId: postit.id });
    this.openAssignments.set(target.agentId, list);

    const message = `Encargo de ${found.agent.name} (junta): ${task}${details ? `\n\n${details}` : ''}`;
    // The agent always gets the Spanish wording (the chat history recognizes it); the note is shown in the user's language.
    const note = `${t('Encargo de {from} (junta): {task}', { from: found.agent.name, task })}${details ? `\n\n${details}` : ''}`;
    this.send('agent-message', { agentId: target.agentId, message: { type: 'office_note', text: `📋 ${note}`, busy: true } });
    this.send('assignment', { fromAgentId, toAgentId: target.agentId, buildingId: target.building.id, task, toName: target.name });
    this.ensureSession(target.agentId).send(message);
    return { ok: `Assigned to ${target.name} (${target.place}). Their report will come back to you as a message.` };
  }

  // When an agent that had assignments ends its turn, close its post-its and
  // send its report back to whoever assigned the work.
  finishAssignments(agentId, message) {
    const open = this.openAssignments.get(agentId);
    if (!open?.length) return;
    // A director that handed the work down reports only once all its offices have reported.
    const waitingOnOthers = [...this.openAssignments.entries()].some(([other, list]) => other !== agentId && list.some((a) => a.fromAgentId === agentId));
    if (waitingOnOthers && message.subtype === 'success') return;
    this.openAssignments.delete(agentId);
    const city = this.getCity();
    const found = findAgent(city, agentId);
    const ok = message.subtype === 'success';
    for (const assignment of open) {
      const postit = (city.tasks[assignment.taskKey] ?? []).find((t) => t.id === assignment.postitId);
      if (postit && ok) postit.status = 'completed';
      this.send('tasks-changed', { officeId: assignment.taskKey, tasks: city.tasks[assignment.taskKey] ?? [] });
    }
    saveCity(city);
    const summary = ok ? String(message.result ?? '').trim().slice(0, 4000) || '(sin resumen)' : `No pudo terminar (${message.subtype}).`;
    for (const fromAgentId of new Set(open.map((a) => a.fromAgentId))) {
      if (!findAgent(city, fromAgentId)) continue;
      const report = `Reporte de ${found?.agent.name ?? 'un agente'}${found?.office ? ` (${found.office.name})` : ''}: ${summary}`;
      const shownSummary = ok ? String(message.result ?? '').trim().slice(0, 4000) || t('(sin resumen)') : t('No pudo terminar ({reason}).', { reason: message.subtype });
      const shownAgent = found?.agent.name ?? t('un agente');
      const note = found?.office
        ? t('Reporte de {agent} ({office}): {summary}', { agent: shownAgent, office: found.office.name, summary: shownSummary })
        : t('Reporte de {agent}: {summary}', { agent: shownAgent, summary: shownSummary });
      this.send('agent-message', { agentId: fromAgentId, message: { type: 'office_note', text: `📨 ${note}`, busy: true } });
      this.send('assignment', { fromAgentId: agentId, toAgentId: fromAgentId, report: true });
      this.ensureSession(fromAgentId).send(report);
    }
  }

  // ---------- Sessions ----------
  ensureSession(agentId, permissionMode = 'default') {
    if (this.sessions.has(agentId)) return this.sessions.get(agentId);
    const city = this.getCity();
    const found = findAgent(city, agentId);
    if (!found) throw new Error(`Unknown agent ${agentId}`);
    const leads = found.role !== 'office';
    let session = null;
    const onPermissionRequest = ({ signal, ...request }) =>
      new Promise((resolve) => {
        const id = randomUUID();
        this.pendingPermissions.set(id, { agentId, resolve });
        // Answered from another device, or the turn stopped: this card is over.
        signal?.addEventListener('abort', () => {
          if (!this.pendingPermissions.delete(id)) return;
          resolve({ behavior: 'deny', message: 'No longer needed.' });
          this.send('permission-cancelled', { id, agentId });
        }, { once: true });
        this.send('permission-request', { id, agentId, ...request, display: request.display ?? this.describeOfficeTool(request) });
      });
    const onMessage = (message) => {
      // A closed conversation says goodbye late: it must not take down the new one.
      if (this.sessions.has(agentId) && this.sessions.get(agentId) !== session) return;
      this.handleMessage(agentId, found.taskKey, message);
    };

    const providerId = providerOf(found.agent);
    if (providerId !== 'claude') {
      const provider = PROVIDERS[providerId];
      // Same as allowedTools below: Workburg's own room tools never need a card.
      const free = (leads ? [TEAM_TOOL, ...ROOM_TOOLS] : ROOM_TOOLS).map(shortName);
      session = this.trackWorking(agentId, createAcpSession({
        provider,
        cwd: found.cwd,
        resumeSessionId: city.sessions[agentId],
        preamble: this.systemPromptFor(found),
        transcriptFile: transcriptFile(agentId),
        autoAllow: (toolCall) => free.some((name) => `${toolCall.name ?? ''} ${toolCall.title ?? ''}`.includes(name)),
        prepare: async () => {
          const launch = resolveLaunch(providerId);
          if (!launch) throw Object.assign(new Error(t('{agent} no está instalado. Instálalo desde 🧠 Proveedores de IA.', { agent: provider.agentName })), { code: 'NOT_INSTALLED' });
          const bridge = await startMcpBridge('office', () => this.officeServer(agentId, found).instance);
          return { launch, mcpServers: [bridge.config], close: () => bridge.close() };
        },
        onPermissionRequest,
        onMessage,
      }));
      this.sessions.set(agentId, session);
      return session;
    }

    const binary = claudePath();
    session = this.trackWorking(agentId, createAgentSession({
      cwd: found.cwd,
      permissionMode,
      model: this.modelFor(found.agent),
      resumeSessionId: city.sessions[agentId],
      appendSystemPrompt: this.systemPromptFor(found),
      claudePath: binary,
      mcpServers: { office: this.officeServer(agentId, found) },
      allowedTools: leads ? [TEAM_TOOL, ...ROOM_TOOLS] : ROOM_TOOLS,
      onPermissionRequest,
      onMessage,
    }));
    session.claudePath = binary;
    this.sessions.set(agentId, session);
    if (this.remoteEnabled) this.connectRemote(agentId);
    return session;
  }

  // ---------- Who is working (to keep the computer awake) ----------
  trackWorking(agentId, session) {
    const send = session.send;
    session.send = (text) => {
      this.setWorking(agentId, true);
      return send(text);
    };
    return session;
  }

  setWorking(agentId, isWorking) {
    const before = this.working.size;
    if (isWorking) this.working.add(agentId);
    else this.working.delete(agentId);
    if (Boolean(before) !== Boolean(this.working.size)) this.onWorkingChange(this.working.size > 0);
  }

  // ---------- Remote Control (Claude agents) ----------
  // Every Claude agent gets its conversation opened, one by one, so all of them
  // can be reached from claude.ai. Folders the user has not trusted are skipped.
  async setRemoteControl(enabled) {
    this.remoteEnabled = enabled;
    if (!enabled) {
      const connected = [...this.remote.keys()];
      this.remote.clear();
      this.onRemoteChange();
      for (const agentId of connected) await this.sessions.get(agentId)?.setRemoteControl?.(false).catch(() => {});
      return;
    }
    for (const { id, agent } of allAgents(this.getCity())) {
      if (!this.remoteEnabled) return;
      if (providerOf(agent) !== 'claude') continue;
      if (!isFolderTrusted(findAgent(this.getCity(), id).cwd)) this.setRemote(id, { state: 'untrusted' });
      else if (this.sessions.has(id)) await this.connectRemote(id);
      else {
        this.ensureSession(id);
        await this.connectRemote(id);
      }
    }
  }

  setRemote(agentId, status) {
    if (status) this.remote.set(agentId, status);
    else this.remote.delete(agentId);
    this.onRemoteChange();
  }

  async connectRemote(agentId) {
    if (['connecting', 'connected'].includes(this.remote.get(agentId)?.state)) return this.remoteAttempts?.get(agentId);
    const session = this.sessions.get(agentId);
    const { agent, office, building } = findAgent(this.getCity(), agentId);
    const place = office?.name ?? building?.name;
    this.setRemote(agentId, { state: 'connecting' });
    const attempt = session
      .setRemoteControl(true, place ? `${agent.name} · ${place}` : agent.name)
      .then((url) => ({ state: 'connected', url }), (error) => ({ state: 'error', error: String(error?.message ?? error) }))
      .then((status) => {
        if (this.sessions.get(agentId) !== session) return;
        // Turned off while it was connecting: undo it.
        if (!this.remoteEnabled) return session.setRemoteControl(false).catch(() => {});
        this.setRemote(agentId, status);
      });
    (this.remoteAttempts ??= new Map()).set(agentId, attempt);
    return attempt;
  }

  remoteStatus() {
    return [...this.remote].map(([agentId, status]) => ({ agentId, ...status }));
  }

  // Human wording for Workburg's own tools on permission cards.
  describeOfficeTool({ toolName, input }) {
    if (toolName !== ASSIGN_TOOL) return undefined;
    const target = findTarget(this.getCity(), input?.to);
    return {
      action: t('asignarle a {target} la tarea «{task}»', { target: target ? `${target.name} · ${target.place}` : `«${input?.to}»`, task: input?.task ?? '' }),
      detail: input?.details ?? '',
    };
  }

  handleMessage(agentId, taskKey, message) {
    const city = this.getCity();
    if (message.type === 'system' && message.subtype === 'init' && message.session_id) {
      city.sessions[agentId] = message.session_id;
      saveCity(city);
    }
    if (message.type === 'office_remote_user') this.setWorking(agentId, true);
    if (['result', 'office_error', 'office_auth_required', 'office_session_closed'].includes(message.type)) this.setWorking(agentId, false);
    if (message.type === 'office_session_closed') {
      this.sessions.delete(agentId);
      if (this.remote.has(agentId)) this.setRemote(agentId, null);
      this.denyPendingFor(agentId, 'Session closed.');
    }
    if (taskKey) this.trackTasks(taskKey, message);
    this.send('agent-message', { agentId, message });
    if (message.type === 'result') this.finishAssignments(agentId, message);
  }

  trackTasks(taskKey, message) {
    const city = this.getCity();
    const tasks = (city.tasks[taskKey] ??= []);
    let changed = false;

    if (message.type === 'assistant') {
      for (const block of message.message?.content ?? []) {
        if (block.type !== 'tool_use') continue;
        if (block.name === 'TodoWrite' && Array.isArray(block.input?.todos)) {
          const kept = tasks.filter((t) => t.source !== 'agent');
          const agentTasks = block.input.todos.map((todo, index) => ({
            id: `todo-${index}`,
            text: todo.content,
            status: todo.status,
            source: 'agent',
          }));
          city.tasks[taskKey] = [...agentTasks, ...kept];
          changed = true;
        }
        if (block.name === 'TaskCreate' && block.input?.subject) {
          this.pendingTaskCreates.set(block.id, { taskKey, text: block.input.subject });
        }
        if (block.name === 'TaskUpdate' && block.input?.taskId) {
          const task = tasks.find((t) => t.id === `task-${block.input.taskId}`);
          if (task) {
            if (block.input.status === 'deleted') city.tasks[taskKey] = tasks.filter((t) => t !== task);
            else {
              if (block.input.status) task.status = block.input.status;
              if (block.input.subject) task.text = block.input.subject;
            }
            changed = true;
          }
        }
      }
    }

    if (message.type === 'user') {
      const content = Array.isArray(message.message?.content) ? message.message.content : [];
      for (const block of content) {
        if (block.type !== 'tool_result' || !this.pendingTaskCreates.has(block.tool_use_id)) continue;
        const pending = this.pendingTaskCreates.get(block.tool_use_id);
        this.pendingTaskCreates.delete(block.tool_use_id);
        const resultText = typeof block.content === 'string' ? block.content : JSON.stringify(block.content);
        const taskNumber = resultText.match(/#?(\d+)/)?.[1];
        if (!taskNumber || block.is_error) continue;
        const list = (city.tasks[pending.taskKey] ??= []);
        // Task numbers restart with each conversation: replace an old post-it with the same id.
        const id = `task-${taskNumber}`;
        city.tasks[pending.taskKey] = [...list.filter((t) => t.id !== id), { id, text: pending.text, status: 'pending', source: 'agent' }];
        changed = true;
      }
    }

    if (changed) {
      saveCity(city);
      this.send('tasks-changed', { officeId: taskKey, tasks: city.tasks[taskKey] });
    }
  }

  // Past messages of the saved conversation, so the chat is not empty after a restart.
  async history(agentId) {
    const city = this.getCity();
    const sessionId = city.sessions[agentId];
    const found = findAgent(city, agentId);
    if (!found) return [];
    if (providerOf(found.agent) !== 'claude') return readTranscript(transcriptFile(agentId));
    if (!sessionId) return [];
    try {
      const messages = await getSessionMessages(sessionId, { dir: found.cwd });
      return messages.filter((m) => !m.parent_tool_use_id).slice(-200);
    } catch {
      return [];
    }
  }

  sendMessage(agentId, text) {
    const newName = this.renamed?.get(agentId);
    if (newName) this.renamed.delete(agentId);
    this.ensureSession(agentId).send(newName ? `(Nota de Workburg: ahora te llamas «${newName}».)\n\n${text}` : text);
  }

  // A running conversation keeps its old system prompt: tell the agent with its next message.
  noteRename(agentId, name) {
    (this.renamed ??= new Map()).set(agentId, name);
  }

  answerPermission(id, result) {
    const pending = this.pendingPermissions.get(id);
    if (!pending) return false;
    this.pendingPermissions.delete(id);
    pending.resolve(result);
    return true;
  }

  denyPendingFor(agentId, message) {
    for (const [id, pending] of this.pendingPermissions) {
      if (pending.agentId !== agentId) continue;
      this.pendingPermissions.delete(id);
      pending.resolve({ behavior: 'deny', message });
    }
  }

  async setPermissionMode(agentId, mode) {
    const found = findAgent(this.getCity(), agentId);
    // Other agents have their own modes: the session starts in the agent's default one.
    if (found && providerOf(found.agent) !== 'claude') return this.ensureSession(agentId).setPermissionMode(mode);
    return this.ensureSession(agentId, mode).setPermissionMode(mode);
  }

  // ---------- Models (Claude agents) ----------
  // The agent's own choice, else the city's, else undefined: whatever Claude Code uses.
  modelFor(agent) {
    return agent.model || this.getCity().settings?.defaultModel || undefined;
  }

  // Claude Code was updated: it may know new models.
  forgetModels() {
    this.modelList = null;
  }

  claudePathsInUse() {
    return [...this.sessions.values()].map((session) => session.claudePath).filter(Boolean);
  }

  models() {
    // Kept for the whole run; a failure (no session yet, offline) is not remembered.
    this.modelList ??= listModels({ claudePath: claudePath() }).catch((error) => {
      this.modelList = null;
      throw error;
    });
    return this.modelList;
  }

  // With `all`, the model becomes the city's and every agent follows it. An empty
  // model goes back a step: the agent to the city's, the city to Claude Code's own.
  async setModel(agentId, model, all = false) {
    const city = this.getCity();
    const found = findAgent(city, agentId);
    if (!found) throw new Error('Unknown agent');
    const next = model ? String(model) : undefined;
    const affected = (all ? allAgents(city) : [{ id: agentId, agent: found.agent }]).filter(({ agent }) => providerOf(agent) === 'claude');
    const effective = next ?? (all ? undefined : city.settings?.defaultModel);
    // Running conversations first: if Claude Code refuses the model, nothing is saved.
    for (const { id } of affected) await this.sessions.get(id)?.setModel(effective);
    if (all) {
      city.settings = { ...city.settings, defaultModel: next };
      for (const { agent } of affected) delete agent.model;
    } else {
      found.agent.model = next;
    }
    saveCity(city);
  }

  async interrupt(agentId) {
    return this.sessions.get(agentId)?.interrupt();
  }

  resetConversation(agentId) {
    this.sessions.get(agentId)?.close();
    this.sessions.delete(agentId);
    this.setWorking(agentId, false);
    if (this.remote.has(agentId)) this.setRemote(agentId, null);
    this.openAssignments.delete(agentId);
    this.denyPendingFor(agentId, 'Conversation reset.');
    const city = this.getCity();
    delete city.sessions[agentId];
    saveCity(city);
    fs.rmSync(transcriptFile(agentId), { force: true });
    // Keep it reachable from claude.ai, now with the new conversation.
    if (this.remoteEnabled) setTimeout(() => this.setRemoteControl(this.remoteEnabled), 0);
  }

  closeAll() {
    for (const session of this.sessions.values()) session.close();
    this.sessions.clear();
  }
}
