// Keeps Claude Code up to date without a new Workburg: downloads the package
// Anthropic publishes on npm for this system (the same one Workburg ships),
// checks it, and uses it for the conversations opened from then on.
// Open conversations keep the version they started with.
import { app, net } from 'electron';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { cleanEnvironment, listModels } from './agentSession.js';
import { activeClaude, binaryName, binaryPackage, bundledClaude, claudeUpdatesEnabled, compareVersions, downloadedClaude, downloadsDir, fitsSdk, setDownloadedClaude } from './claudeBinary.js';
import { t } from './i18n.js';
import { readPreferences, savePreferences } from './preferences.js';

const FIRST_CHECK_MS = 20000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const CHECK_TIMEOUT_MS = 30000;
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000;
const TRY_TIMEOUT_MS = 60000;

const testRegistry = process.env.OFFICE_CLAUDE_REGISTRY;
const registry = testRegistry ?? 'https://registry.npmjs.org';

let hooks = { onChange: () => {}, pathsInUse: () => [] };
let running = null;
let status = { phase: 'idle' }; // idle | checking | downloading | testing

export function claudeCodeStatus() {
  const active = activeClaude();
  return { ...status, enabled: claudeUpdatesEnabled(), version: active?.cliVersion ?? active?.version ?? null };
}

function setStatus(next) {
  status = next;
  hooks.onChange();
}

// Writes one file of a tar stream to `target`; returns its size, or 0 if it was not there.
async function extractFile(source, wanted, target) {
  const file = await fs.promises.open(target, 'w', 0o755);
  let header = Buffer.alloc(0);
  let left = 0; // bytes of the current entry still to come
  let padding = 0;
  let writing = false;
  let size = 0;
  try {
    for await (let chunk of source) {
      while (chunk.length) {
        if (left) {
          const part = chunk.subarray(0, left);
          if (writing) await file.writeFile(part);
          left -= part.length;
          chunk = chunk.subarray(part.length);
        } else if (padding) {
          const skipped = Math.min(padding, chunk.length);
          padding -= skipped;
          chunk = chunk.subarray(skipped);
        } else {
          const part = chunk.subarray(0, 512 - header.length);
          header = Buffer.concat([header, part]);
          chunk = chunk.subarray(part.length);
          if (header.length < 512) continue;
          const text = (from, to) => header.toString('utf8', from, to).split('\0')[0].trim();
          left = parseInt(text(124, 136), 8) || 0;
          padding = (512 - (left % 512)) % 512;
          writing = text(0, 100) === wanted;
          if (writing) size = left;
          header = Buffer.alloc(0);
        }
      }
    }
  } finally {
    await file.close();
  }
  return left ? 0 : size;
}

async function download({ version, dist }) {
  if (!dist.tarball.startsWith(`${registry}/`) || !dist.integrity?.startsWith('sha512-')) throw new Error('Unexpected package');
  const folder = path.join(downloadsDir, version);
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, binaryName);
  const response = await net.fetch(dist.tarball, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  const hash = createHash('sha512');
  let received = 0;
  let percent = 0;
  let size = 0;
  await pipeline(
    async function* () {
      for await (const chunk of response.body) {
        hash.update(chunk);
        received += chunk.length;
        const next = total ? Math.floor((received / total) * 100) : 0;
        if (next >= percent + 5) setStatus({ phase: 'downloading', percent: (percent = next) });
        yield chunk;
      }
    },
    createGunzip(),
    async (source) => {
      size = await extractFile(source, `package/${binaryName}`, file);
    },
  );
  if (`sha512-${hash.digest('base64')}` !== dist.integrity) throw new Error('The download does not match its checksum');
  if (!size) throw new Error('The package has no Claude Code');
  return { file, size };
}

const within = (promise, ms) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => (timer = setTimeout(() => reject(new Error('Timed out')), ms)))]).finally(() => clearTimeout(timer));
};

// It must start, and the SDK must be able to open a session with it. No message
// is sent, so it uses none of the user's limits.
async function tryOut(file) {
  const output = await new Promise((resolve, reject) =>
    execFile(file, ['--version'], { env: cleanEnvironment(), timeout: TRY_TIMEOUT_MS }, (error, stdout) => (error ? reject(error) : resolve(stdout))),
  );
  const cliVersion = output.match(/\d+\.\d+\.\d+/)?.[0];
  if (!cliVersion) throw new Error('Claude Code did not say its version');
  const models = await within(listModels({ claudePath: file }), TRY_TIMEOUT_MS);
  if (!models.length) throw new Error('Claude Code listed no models');
  return cliVersion;
}

// Removes the versions nobody uses: each one takes more than 300 MB.
function cleanUp() {
  const keep = [downloadedClaude()?.path, ...hooks.pathsInUse()];
  let names = [];
  try {
    names = fs.readdirSync(downloadsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch {}
  for (const name of names) {
    if (keep.includes(path.join(downloadsDir, name, binaryName))) continue;
    try {
      fs.rmSync(path.join(downloadsDir, name), { recursive: true, force: true });
    } catch {} // Windows does not delete a running program: next time.
  }
}

async function update() {
  const bundled = bundledClaude();
  if (!bundled || !claudeUpdatesEnabled()) return;
  setStatus({ phase: 'checking' });
  try {
    const response = await net.fetch(`${registry}/${binaryPackage}/latest`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const latest = await response.json();
    const isNew = compareVersions(latest.version, (downloadedClaude() ?? bundled).version) > 0;
    if (!isNew || !fitsSdk(latest.version)) return setStatus({ phase: 'idle', checked: true });
    // One that failed here before: wait for the next version.
    if (readPreferences().claudeRejected === latest.version) return setStatus({ phase: 'idle', error: t('La versión más nueva no funcionó aquí; se probará la siguiente.') });

    setStatus({ phase: 'downloading', percent: 0 });
    const { file, size } = await download(latest);
    setStatus({ phase: 'testing' });
    let cliVersion;
    try {
      cliVersion = await tryOut(file);
    } catch (error) {
      savePreferences({ claudeRejected: latest.version });
      throw error;
    }
    setDownloadedClaude({ version: latest.version, cliVersion, size });
    setStatus({ phase: 'idle', checked: true, updated: true });
  } catch (error) {
    // Offline, no space, a bad download…: Workburg keeps the one it was using.
    const message = String(error?.message ?? error).split('\n')[0];
    console.warn('Claude Code update failed:', message);
    setStatus({ phase: 'idle', error: message });
  } finally {
    cleanUp();
  }
}

export function updateClaudeCode() {
  running ??= update().finally(() => (running = null));
  return running;
}

// onChange: something to show changed. pathsInUse: binaries of the open conversations.
export function startClaudeUpdates(options) {
  hooks = options;
  if ((!app.isPackaged || process.env.OFFICE_SELFTEST) && !testRegistry) return;
  cleanUp();
  if (process.env.OFFICE_SELFTEST) return; // the test starts it
  setTimeout(updateClaudeCode, FIRST_CHECK_MS);
  setInterval(updateClaudeCode, CHECK_EVERY_MS).unref();
}
