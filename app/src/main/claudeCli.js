// The Claude Code that ships inside Workburg (the Agent SDK's own binary) and
// its sign-in. Workburg never sees the password: `claude auth login` opens
// Anthropic's own page in the browser and stores the session like the CLI does.
import { execFile, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { cleanEnvironment } from './agentSession.js';
import { t } from './i18n.js';

const binaryName = `claude${process.platform === 'win32' ? '.exe' : ''}`;
let resolved;

function resolveBinary() {
  if (resolved !== undefined) return resolved;
  resolved = null;
  try {
    resolved = createRequire(import.meta.url).resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/${binaryName}`);
  } catch {}
  return resolved;
}

// Only when packaged: the binary is unpacked next to app.asar (a binary inside
// the archive cannot be spawned). In development the SDK finds it by itself.
export function packagedClaudePath() {
  const path = resolveBinary();
  return path && /app\.asar[\\/]/.test(path) ? path.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1') : null;
}

export const claudePath = () => process.env.OFFICE_CLAUDE_PATH ?? packagedClaudePath() ?? resolveBinary();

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
