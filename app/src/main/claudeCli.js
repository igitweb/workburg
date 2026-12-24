// Signing in to the Claude Code that Workburg runs. Workburg never sees the password: `claude auth login` opens
// Anthropic's own page in the browser and stores the session like the CLI does.
import { execFile, spawn } from 'node:child_process';
import { cleanEnvironment } from './agentSession.js';
import { claudePath } from './claudeBinary.js';
import { t } from './i18n.js';

export function authStatus() {
  return new Promise((resolve) => {
    const bin = claudePath();
    if (!bin) return resolve({ loggedIn: false, error: t('No se encontró Claude Code dentro de Workburg.') });
    // `auth status` exits with 1 when signed out, but still prints its JSON.
    execFile(bin, ['auth', 'status', '--json'], { env: cleanEnvironment(), timeout: 20000 }, (error, stdout) => {
      try {
        const data = JSON.parse(stdout);
        resolve({ loggedIn: Boolean(data.loggedIn), claudeAccount: data.authMethod === 'claude.ai' && Boolean(data.subscriptionType), method: data.authMethod, plan: data.subscriptionType ?? null, email: data.email ?? null });
      } catch {
        resolve({ loggedIn: false, error: error?.message ?? t('No se pudo revisar la sesión.') });
      }
    });
  });
}

let login = null; // the running `claude auth login`

// mode: 'claudeai' (Claude subscription) or 'console' (API billing).
export function startLogin(mode, onEvent) {
  cancelLogin();
  const bin = claudePath();
  if (!bin) return onEvent({ type: 'error', message: t('No se encontró Claude Code dentro de Workburg.') });
  const child = spawn(bin, ['auth', 'login', mode === 'console' ? '--console' : '--claudeai'], { env: cleanEnvironment(), stdio: ['pipe', 'pipe', 'pipe'] });
  login = child;
  let output = '';
  const read = (chunk) => {
    output += chunk.toString();
    const url = output.match(/https:\/\/\S+/)?.[0];
    if (url) onEvent({ type: 'url', url });
    // What Claude Code says after the prompt (for example, a code that is incomplete).
    const after = output.split(/Paste code here if prompted >/).slice(1).join(' ').trim();
    if (after) onEvent({ type: 'message', text: after.split('\n').filter(Boolean).at(-1) });
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.on('error', (error) => onEvent({ type: 'error', message: error.message }));
  child.on('exit', (code) => {
    if (login === child) login = null;
    onEvent({ type: 'exit', ok: code === 0, message: code === 0 ? null : output.split('\n').filter(Boolean).slice(-2).join(' ') });
  });
}

export function sendLoginCode(code) {
  if (!login) return false;
  login.stdin.write(`${String(code).trim()}\n`);
  return true;
}

export function cancelLogin() {
  if (login) login.kill();
  login = null;
}
