// The AI providers an agent can run on. Claude goes through the Claude Agent
// SDK (agentSession.js). The others are the vendors' own coding agents, spoken
// to over the Agent Client Protocol (acpSession.js): Codex for a ChatGPT
// subscription and Gemini CLI for a Google account. Workburg never sees a
// password: each agent runs its vendor's own sign-in in the browser.
//
// The other agents are not bundled (about 290 MB more per platform). Workburg
// uses the one the user already has, or downloads a pinned version from the
// npm registry into ~/.office/providers/ and checks its hash before unpacking.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { dataDir } from './store.js';
import { t } from './i18n.js';

const providersDir = path.join(dataDir, 'providers');
const exe = (name) => `${name}${process.platform === 'win32' ? '.exe' : ''}`;

const CODEX_ACP_VERSION = '0.16.0';
const CODEX_ACP_HASHES = {
  'darwin-arm64': 'sha512-2AmbWsc/+Mpn6U8UOIlPLvgwGsGOr/LFpgcvrnjcCT9V1yY92MLrqzjMX82+VjTrRLRuXvc25SB5Z1++4Pw29g==',
  'darwin-x64': 'sha512-QCWggk0s4GTPLCR7eznyx29Dls4gzUKvp4MjZ4nzPX5gDL/02PGY+oCV1WsQOsnzWRK0RxM+GlK19rG1qzqplw==',
  'linux-arm64': 'sha512-8HaZGWVPVs1N6yqImLCKlnlcYTYc9BMCEhaVJk0ON9lyofhK9mOBBAHQndKC4Scqq5JLUHQIOyb8+jwHUe3hSQ==',
  'linux-x64': 'sha512-xs5zZBLpJuciEbZNx6ZSNL0qCa9h3i/zWpj40sp6QtF+L4Ow/7qzHdBzboGhHdcz1jrLedfZeRFDA2Elj8TLMA==',
  'win32-arm64': 'sha512-4V3pDJvEyNkgVqWqlm0bLYEZ8liGXXp8InuHzCy5cgr+SFur6BuasA29tisN8NUrLus/ZvMhXCrOsNKurYAWQw==',
  'win32-x64': 'sha512-ZriI/ay5E3DCg8s22LZykIRI2XzQL6sZg/t81K+6qc86ldscaSWQSOT6KSnRcv31QJCMfBlFxMj22pZiGSVjQA==',
};
const GEMINI_CLI_VERSION = '0.74.0';

export const PROVIDERS = {
  claude: {
    id: 'claude',
    label: 'Claude',
    company: 'Anthropic',
    account: 'tu cuenta de Claude (Pro o Max) o Anthropic Console',
    engine: 'sdk',
  },
  codex: {
    id: 'codex',
    label: 'ChatGPT',
    company: 'OpenAI',
    account: 'tu suscripción de ChatGPT (de paga)',
    engine: 'acp',
    agentName: 'Codex',
    authMethod: 'chatgpt',
    envPath: 'OFFICE_CODEX_ACP_PATH',
    pathNames: ['codex-acp'],
    args: [],
    download() {
      const target = `${process.platform}-${process.arch}`;
      const integrity = CODEX_ACP_HASHES[target];
      if (!integrity) return null;
      return {
        version: CODEX_ACP_VERSION,
        url: `https://registry.npmjs.org/@zed-industries/codex-acp-${target}/-/codex-acp-${target}-${CODEX_ACP_VERSION}.tgz`,
        integrity,
        megabytes: 70, // rough size, only for the progress bar when the server sends no length
        entry: path.join('bin', exe('codex-acp')),
        runWithNode: false,
      };
    },
  },
  gemini: {
    id: 'gemini',
    label: 'Gemini',
    company: 'Google',
    account: 'tu cuenta de Google',
    engine: 'acp',
    agentName: 'Gemini CLI',
    authMethod: 'oauth-personal',
    envPath: 'OFFICE_GEMINI_PATH',
    pathNames: ['gemini'],
    args: ['--acp'],
    download() {
      return {
        version: GEMINI_CLI_VERSION,
        url: `https://registry.npmjs.org/@google/gemini-cli/-/gemini-cli-${GEMINI_CLI_VERSION}.tgz`,
        integrity: 'sha512-n/7qpoqgjdYHF3sgkldiYnkUy0Q6HbhcUJXQdxJ55X/luV8OsrIr+aEXP12+bp45tAw6iGprIU9WToTVE+LVaA==',
        megabytes: 25,
        entry: path.join('bundle', 'gemini.js'),
        // A JavaScript bundle: it runs on the Node that ships inside Workburg.
        runWithNode: true,
      };
    },
  },
};

// Test double (test/fakeAcpAgent.mjs): a scripted ACP agent, so the whole path
// can be tested without any account. Only exists when the variable is set.
if (process.env.OFFICE_FAKE_PROVIDER) {
  PROVIDERS.fake = {
    id: 'fake',
    label: 'Proveedor de prueba',
    company: 'Workburg',
    account: 'una cuenta de mentiras',
    engine: 'acp',
    agentName: 'Fake agent',
    authMethod: 'fake-login',
    envPath: 'OFFICE_FAKE_PROVIDER',
    pathNames: [],
    args: [],
    envIsScript: true,
    download: () => null,
  };
}

export const providerIds = () => Object.keys(PROVIDERS);
export const isProvider = (id) => Object.hasOwn(PROVIDERS, id);
export const providerOf = (agent) => (isProvider(agent?.provider) ? agent.provider : 'claude');

const nodeLaunch = (script, args) => ({ command: process.execPath, args: [script, ...args], env: { ELECTRON_RUN_AS_NODE: '1' }, shell: false });

function findOnPath(names) {
  const extensions = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const name of names) {
      for (const extension of extensions) {
        const file = path.join(dir, name + extension);
        try {
          if (fs.statSync(file).isFile()) return file;
        } catch {}
      }
    }
  }
  return null;
}

function installedEntry(provider) {
  const download = provider.download?.();
  if (!download) return null;
  const entry = path.join(providersDir, provider.id, download.version, download.entry);
  return fs.existsSync(entry) ? { entry, download } : null;
}

// How to start a provider's agent: { command, args, env, shell, source } or null when it is not on this computer.
export function resolveLaunch(id) {
  const provider = PROVIDERS[id];
  if (!provider || provider.engine !== 'acp') return null;
  const override = process.env[provider.envPath];
  if (override) {
    return { ...(provider.envIsScript || override.endsWith('.js') || override.endsWith('.mjs') ? nodeLaunch(override, provider.args) : { command: override, args: provider.args, env: {}, shell: false }), source: 'override' };
  }
  const installed = installedEntry(provider);
  if (installed) {
    return { ...(installed.download.runWithNode ? nodeLaunch(installed.entry, provider.args) : { command: installed.entry, args: provider.args, env: {}, shell: false }), source: 'office' };
  }
  const onPath = findOnPath(provider.pathNames);
  // Windows runs .cmd and .bat launchers through the shell.
  if (onPath) return { command: onPath, args: provider.args, env: {}, shell: /\.(cmd|bat)$/i.test(onPath), source: 'system' };
  return null;
}

export function listProviders() {
  return Object.values(PROVIDERS).map((provider) => {
    const launch = provider.engine === 'acp' ? resolveLaunch(provider.id) : null;
    const download = provider.engine === 'acp' ? provider.download() : null;
    return {
      id: provider.id,
      label: t(provider.label),
      company: provider.company,
      account: t(provider.account),
      agentName: provider.agentName ?? 'Claude Code',
      builtIn: provider.engine === 'sdk',
      installed: provider.engine === 'sdk' || Boolean(launch),
      source: launch?.source ?? null,
      canInstall: Boolean(download),
    };
  });
}

// ---------- Install (download, verify, unpack) ----------
const gunzip = promisify(zlib.gunzip);

// Minimal tar reader for npm tarballs: files and folders, with the ustar
// prefix, pax and GNU long names. Entries that would leave the folder are refused.
export function untar(buffer, destination) {
  const text = (start, length) => buffer.toString('utf8', start, start + length).replace(/\0.*$/s, '');
  let offset = 0;
  let longName = null;
  while (offset + 512 <= buffer.length) {
    const name = text(offset, 100);
    if (!name && buffer[offset] === 0) break;
    const mode = parseInt(text(offset + 100, 8).trim() || '644', 8);
    const size = parseInt(text(offset + 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(buffer[offset + 156] || 48);
    const prefix = text(offset + 345, 155);
    const body = buffer.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;

    if (type === 'x') {
      longName = body.toString('utf8').match(/^\d+ path=(.*)$/m)?.[1] ?? longName;
      continue;
    }
    if (type === 'L') {
      longName = body.toString('utf8').replace(/\0.*$/s, '');
      continue;
    }
    const entryName = longName ?? (prefix ? `${prefix}/${name}` : name);
    longName = null;
    if (type !== '0' && type !== '5') continue;
    const target = path.resolve(destination, entryName);
    if (target !== path.resolve(destination) && !target.startsWith(path.resolve(destination) + path.sep)) throw new Error(`Unsafe path in archive: ${entryName}`);
    if (type === '5') fs.mkdirSync(target, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, body, { mode: mode & 0o111 ? 0o755 : 0o644 });
    }
  }
}

const installing = new Map();

export function installProvider(id, onProgress = () => {}) {
  if (installing.has(id)) return installing.get(id);
  const job = (async () => {
    const provider = PROVIDERS[id];
    const download = provider?.download?.();
    if (!download) throw new Error(t('Este proveedor no se puede instalar desde Workburg en esta computadora.'));
    const response = await fetch(download.url);
    if (!response.ok || !response.body) throw new Error(t('No se pudo descargar ({status}).', { status: response.status }));
    const total = Number(response.headers.get('content-length')) || download.megabytes * 1024 * 1024;
    const chunks = [];
    let received = 0;
    for await (const chunk of response.body) {
      chunks.push(chunk);
      received += chunk.length;
      onProgress({ id, phase: 'download', percent: Math.min(99, Math.round((received / total) * 100)) });
    }
    const archive = Buffer.concat(chunks);
    const [algorithm, expected] = download.integrity.split(/-(.*)/s);
    if (crypto.createHash(algorithm).update(archive).digest('base64') !== expected) throw new Error(t('La descarga no coincide con la versión verificada. No se instaló nada.'));
    onProgress({ id, phase: 'unpack', percent: 100 });
    const versionDir = path.join(providersDir, id, download.version);
    const tempDir = `${versionDir}.tmp-${process.pid}`;
    fs.rmSync(tempDir, { recursive: true, force: true });
    fs.mkdirSync(tempDir, { recursive: true });
    try {
      untar(await gunzip(archive), tempDir);
      // npm tarballs keep everything under package/.
      fs.rmSync(versionDir, { recursive: true, force: true });
      fs.renameSync(path.join(tempDir, 'package'), versionDir);
      // npm marks binaries as executable when it installs; the archive itself may not.
      if (!download.runWithNode) fs.chmodSync(path.join(versionDir, download.entry), 0o755);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    if (!resolveLaunch(id)) throw new Error(t('La instalación terminó, pero no se encontró el agente.'));
    return true;
  })().finally(() => installing.delete(id));
  installing.set(id, job);
  return job;
}
