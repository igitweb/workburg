// Runs one Agent SDK session per city agent, routes their messages and
// permission requests to the window and keeps each office's post-its in sync
// with the agent's own task list (TodoWrite / TaskCreate / TaskUpdate).
import { randomUUID } from 'node:crypto';
import { createAgentSession } from './agentSession.js';
import { findAgent, saveCity } from './store.js';

export class AgentManager {
  constructor({ getCity, send }) {
    this.getCity = getCity;
    this.send = send;
    this.sessions = new Map();
    this.pendingPermissions = new Map();
    this.pendingTaskCreates = new Map();
  }

  systemPromptFor(found) {
    const city = this.getCity();
    if (!found.office) {
      return [
        `In this app (Office, a visual interface for Claude Code shaped like a city) you are "${found.agent.name}", the user's general assistant, working from the town hall.`,
        'The user may not know how to use a terminal: explain things simply and in the language the user writes in.',
        `The city has these buildings (companies or big projects): ${city.buildings.map((b) => `${b.name} (${b.folder})`).join('; ') || 'none yet'}.`,
      ].join('\n');
    }
    return [
      `In this app (Office, a visual interface for Claude Code shaped like a city) you are "${found.agent.name}", the agent of the office "${found.office.name}" in the building "${found.building.name}".`,
      'The user may not know how to use a terminal: explain things simply and in the language the user writes in.',
      "Track multi-step work with your task list tool: those tasks appear as post-its on the office board.",
    ].join('\n');
  }

  ensureSession(agentId, permissionMode = 'default') {
    if (this.sessions.has(agentId)) return this.sessions.get(agentId);
    const city = this.getCity();
    const found = findAgent(city, agentId);
    if (!found) throw new Error(`Unknown agent ${agentId}`);

    const session = createAgentSession({
      cwd: found.cwd,
      permissionMode,
      resumeSessionId: city.sessions[agentId],
      appendSystemPrompt: this.systemPromptFor(found),
      claudePath: process.env.OFFICE_CLAUDE_PATH,
      onPermissionRequest: (request) =>
        new Promise((resolve) => {
          const id = randomUUID();
          this.pendingPermissions.set(id, { agentId, resolve });
          this.send('permission-request', { id, agentId, ...request });
        }),
      onMessage: (message) => this.handleMessage(agentId, found.office?.id, message),
    });
    this.sessions.set(agentId, session);
    return session;
  }

  handleMessage(agentId, officeId, message) {
    const city = this.getCity();
    if (message.type === 'system' && message.subtype === 'init' && message.session_id) {
      city.sessions[agentId] = message.session_id;
      saveCity(city);
    }
    if (message.type === 'office_session_closed') {
      this.sessions.delete(agentId);
      this.denyPendingFor(agentId, 'Session closed.');
    }
    if (officeId) this.trackTasks(officeId, message);
    this.send('agent-message', { agentId, message });
  }

  trackTasks(officeId, message) {
    const city = this.getCity();
    const tasks = (city.tasks[officeId] ??= []);
    let changed = false;

    if (message.type === 'assistant') {
      for (const block of message.message?.content ?? []) {
        if (block.type !== 'tool_use') continue;
        if (block.name === 'TodoWrite' && Array.isArray(block.input?.todos)) {
          const userTasks = tasks.filter((t) => t.source === 'user');
          const agentTasks = block.input.todos.map((todo, index) => ({
            id: `todo-${index}`,
            text: todo.content,
            status: todo.status,
            source: 'agent',
          }));
          city.tasks[officeId] = [...agentTasks, ...userTasks];
          changed = true;
        }
        if (block.name === 'TaskCreate' && block.input?.subject) {
          this.pendingTaskCreates.set(block.id, { officeId, text: block.input.subject });
        }
        if (block.name === 'TaskUpdate' && block.input?.taskId) {
          const task = tasks.find((t) => t.id === `task-${block.input.taskId}`);
          if (task) {
            if (block.input.status === 'deleted') city.tasks[officeId] = tasks.filter((t) => t !== task);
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
        city.tasks[pending.officeId] ??= [];
        city.tasks[pending.officeId].push({ id: `task-${taskNumber}`, text: pending.text, status: 'pending', source: 'agent' });
        changed = true;
      }
    }

    if (changed) {
      saveCity(city);
      this.send('tasks-changed', { officeId, tasks: city.tasks[officeId] });
    }
  }

  sendMessage(agentId, text) {
    this.ensureSession(agentId).send(text);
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
    return this.ensureSession(agentId, mode).setPermissionMode(mode);
  }

  async interrupt(agentId) {
    return this.sessions.get(agentId)?.interrupt();
  }

  resetConversation(agentId) {
    this.sessions.get(agentId)?.close();
    this.sessions.delete(agentId);
    this.denyPendingFor(agentId, 'Conversation reset.');
    const city = this.getCity();
    delete city.sessions[agentId];
    saveCity(city);
  }

  closeAll() {
    for (const session of this.sessions.values()) session.close();
    this.sessions.clear();
  }
}
