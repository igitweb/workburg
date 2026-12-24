// One Claude Agent SDK session with streaming input. Permissions, settings,
// hooks and CLAUDE.md behave like the Claude Code CLI (validated in phase 0).
import os from 'node:os';
import { query } from '@anthropic-ai/claude-agent-sdk';

class MessageQueue {
  constructor() {
    this.items = [];
    this.waiters = [];
    this.closed = false;
  }
  push(item) {
    const waiter = this.waiters.shift();
    if (waiter) waiter({ value: item, done: false });
    else this.items.push(item);
  }
  close() {
    this.closed = true;
    for (const waiter of this.waiters.splice(0)) waiter({ value: undefined, done: true });
  }
  [Symbol.asyncIterator]() {
    return {
      next: () => {
        if (this.items.length) return Promise.resolve({ value: this.items.shift(), done: false });
        if (this.closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => this.waiters.push(resolve));
      },
    };
  }
}

// SDK sessions start with a smaller tool set than the interactive CLI: no task
// list, no AskUserQuestion, no plan-mode tools. This list restores the CLI's.
// ToolSearch must stay: some of these load deferred through it.
const CLI_TOOLS = [
  'Agent', 'Task', 'AskUserQuestion', 'Bash', 'CronCreate', 'CronDelete', 'CronList', 'Edit', 'EnterPlanMode',
  'ExitPlanMode', 'EnterWorktree', 'ExitWorktree', 'Glob', 'Grep', 'ListMcpResourcesTool', 'LSP', 'Monitor',
  'NotebookEdit', 'PowerShell', 'Read', 'ReadMcpResourceTool', 'Skill', 'TaskCreate', 'TaskGet', 'TaskList',
  'TaskStop', 'TaskUpdate', 'TodoWrite', 'ToolSearch', 'WebFetch', 'WebSearch', 'Write',
];

// When Workburg is started from inside a Claude Code session (a terminal in the
// desktop app, for instance), that session's variables would leak into the
// agents and change their tools or even where requests go. Drop them.
export function cleanEnvironment() {
  const env = {};
  const launchedFromClaude = Boolean(process.env.CLAUDECODE);
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_PREVIEW_|MCP_)/.test(key)) continue;
    if (launchedFromClaude && key === 'ANTHROPIC_BASE_URL') continue;
    env[key] = value;
  }
  return env;
}

export function createAgentSession({
  cwd,
  permissionMode = 'default',
  model,
  resumeSessionId,
  appendSystemPrompt,
  claudePath,
  mcpServers,
  allowedTools,
  onPermissionRequest,
  onMessage,
}) {
  const inputQueue = new MessageQueue();
  const agentQuery = query({
    prompt: inputQueue,
    options: {
      cwd,
      permissionMode,
      // Without a model, Claude Code picks the one in the user's settings.
      ...(model ? { model } : {}),
      settingSources: ['user', 'project', 'local'],
      tools: CLI_TOOLS,
      env: cleanEnvironment(),
      systemPrompt: { type: 'preset', preset: 'claude_code', ...(appendSystemPrompt ? { append: appendSystemPrompt } : {}) },
      ...(resumeSessionId ? { resume: resumeSessionId } : {}),
      ...(claudePath ? { pathToClaudeCodeExecutable: claudePath } : {}),
      // Workburg's own tools (the meeting tools). The user's MCP servers still load from their settings.
      ...(mcpServers ? { mcpServers } : {}),
      ...(allowedTools ? { allowedTools } : {}),
      canUseTool: (toolName, input, options) =>
        onPermissionRequest({
          toolName,
          input,
          suggestions: options.suggestions ?? [],
          blockedPath: options.blockedPath,
          decisionReason: options.decisionReason,
        }),
    },
  });

  let closed = false;
  (async () => {
    try {
      for await (const message of agentQuery) onMessage(message);
    } catch (error) {
      if (!closed) onMessage({ type: 'office_error', error: String(error?.message ?? error) });
    } finally {
      onMessage({ type: 'office_session_closed' });
    }
  })();

  return {
    send(text) {
      inputQueue.push({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null });
    },
    setPermissionMode: (mode) => agentQuery.setPermissionMode(mode),
    setModel: (next) => agentQuery.setModel(next),
    interrupt: () => agentQuery.interrupt(),
    close() {
      closed = true;
      inputQueue.close();
      // End its process too: on Windows a running one blocks updating Workburg.
      agentQuery.close();
    },
  };
}

// The models this account can use, as Claude Code lists them. Opens a session
// that never sends a message, so it uses none of the user's limits.
export async function listModels({ claudePath } = {}) {
  const inputQueue = new MessageQueue();
  const probe = query({
    prompt: inputQueue,
    options: {
      cwd: os.homedir(),
      settingSources: ['user'],
      env: cleanEnvironment(),
      ...(claudePath ? { pathToClaudeCodeExecutable: claudePath } : {}),
    },
  });
  try {
    const models = await probe.supportedModels();
    return models.map(({ value, displayName, description }) => ({ value, label: displayName, description }));
  } finally {
    inputQueue.close();
    probe.close();
  }
}
