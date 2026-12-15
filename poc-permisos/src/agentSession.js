// Wraps one Claude Agent SDK session with streaming input, so the UI can keep
// sending messages and answer permission requests like the interactive CLI.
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

/**
 * @param {object} params
 * @param {string} params.cwd Folder the agent works in.
 * @param {string} [params.permissionMode] Starting mode; 'default' asks like the CLI.
 * @param {string} [params.claudePath] Optional path to the user's own Claude Code executable.
 * @param {(request: object) => Promise<object>} params.onPermissionRequest Must resolve to a PermissionResult.
 * @param {(message: object) => void} params.onMessage Receives every SDK message.
 */
export function createAgentSession({ cwd, permissionMode = 'default', claudePath, onPermissionRequest, onMessage }) {
  const inputQueue = new MessageQueue();

  const agentQuery = query({
    prompt: inputQueue,
    options: {
      cwd,
      permissionMode,
      // Same sources the CLI reads: ~/.claude, .claude/settings.json, .claude/settings.local.json and CLAUDE.md.
      settingSources: ['user', 'project', 'local'],
      systemPrompt: { type: 'preset', preset: 'claude_code' },
      includePartialMessages: false,
      ...(claudePath ? { pathToClaudeCodeExecutable: claudePath } : {}),
      canUseTool: async (toolName, input, options) => {
        return onPermissionRequest({
          toolName,
          input,
          suggestions: options.suggestions ?? [],
          blockedPath: options.blockedPath,
          decisionReason: options.decisionReason,
          toolUseID: options.toolUseID,
        });
      },
    },
  });

  (async () => {
    try {
      for await (const message of agentQuery) onMessage(message);
    } catch (error) {
      onMessage({ type: 'office_error', error: String(error?.message ?? error) });
    }
  })();

  return {
    send(text) {
      inputQueue.push({
        type: 'user',
        message: { role: 'user', content: text },
        parent_tool_use_id: null,
      });
    },
    setPermissionMode: (mode) => agentQuery.setPermissionMode(mode),
    interrupt: () => agentQuery.interrupt(),
    close() {
      inputQueue.close();
    },
  };
}
