// Headless check: asks the agent to write a file and logs every permission
// request it receives. Answers come from argv: "allow" (default) or "deny".
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAgentSession } from './agentSession.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const sandbox = path.resolve(here, '..', 'sandbox');
const answer = process.argv[2] ?? 'allow';
const permissionRequests = [];

const session = createAgentSession({
  cwd: sandbox,
  permissionMode: 'default',
  onPermissionRequest: async (request) => {
    permissionRequests.push({ toolName: request.toolName, input: request.input, suggestions: request.suggestions.length });
    console.log('[permission]', request.toolName, JSON.stringify(request.input).slice(0, 200));
    return answer === 'deny'
      ? { behavior: 'deny', message: 'Denied from the headless check.' }
      : { behavior: 'allow', updatedInput: request.input };
  },
  onMessage: (message) => {
    if (message.type === 'system' && message.subtype === 'init') {
      console.log('[init] model:', message.model, '| permissionMode:', message.permissionMode, '| cwd:', message.cwd);
    }
    if (message.type === 'assistant') {
      for (const block of message.message.content) {
        if (block.type === 'text') console.log('[assistant]', block.text.slice(0, 300));
        if (block.type === 'tool_use') console.log('[tool_use]', block.name);
      }
    }
    if (message.type === 'result') {
      console.log('[result]', message.subtype, '| denials:', JSON.stringify(message.permission_denials ?? []));
      console.log('[summary] permission requests seen by the host:', permissionRequests.length);
      session.close();
    }
    if (message.type === 'office_error') {
      console.error('[error]', message.error);
      process.exitCode = 1;
    }
  },
});

session.send('Create a file named hello.txt in the current directory containing exactly: hola desde Office. Use the Write tool. Then stop.');
