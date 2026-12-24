// Which Claude Code Workburg runs: the one it ships (the Agent SDK's own
// binary) or a newer one that claudeUpdates.js downloaded to ~/.office.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { dataDir } from './paths.js';
import { readPreferences } from './preferences.js';

export const binaryName = `claude${process.platform === 'win32' ? '.exe' : ''}`;
export const binaryPackage = `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}`;
export const downloadsDir = path.join(dataDir, 'claude-code');
const currentFile = path.join(downloadsDir, 'current.json');

let bundled;

// { path, version (of the SDK package), cliVersion }, or null if it is missing.
export function bundledClaude() {
  if (bundled !== undefined) return bundled;
  bundled = null;
  try {
    const manifest = createRequire(import.meta.url).resolve(`${binaryPackage}/package.json`);
    const folder = path.dirname(manifest);
    const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
    bundled = {
      // When packaged, the binary is unpacked next to app.asar (a binary inside
      // the archive cannot be spawned).
      path: path.join(folder, binaryName).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1'),
      version: read(manifest).version,
      cliVersion: read(path.join(folder, '..', 'claude-agent-sdk', 'package.json')).claudeCodeVersion ?? null,
    };
  } catch {}
  return bundled;
}

// Positive when `a` is newer than `b`. NaN (never true) if either is not x.y.z.
export function compareVersions(a, b) {
  const parts = (version) => (/^\d+\.\d+\.\d+$/.test(version ?? '') ? version.split('.').map(Number) : [NaN]);
  const [left, right] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i += 1) if (left[i] !== right[i]) return left[i] - right[i];
  return 0;
}

// The SDK inside Workburg talks to this binary: only the same 0.x series fits.
export const fitsSdk = (version) => {
  const series = (value) => value?.split('.').slice(0, 2).join('.');
  return Boolean(bundledClaude()) && series(version) === series(bundledClaude().version);
};

export const claudeUpdatesEnabled = () => readPreferences().claudeUpdates !== false;

// The downloaded one, while it is still there and newer than the bundled one.
export function downloadedClaude() {
  try {
    const { version, cliVersion, size } = JSON.parse(fs.readFileSync(currentFile, 'utf8'));
    if (!(compareVersions(version, bundledClaude()?.version) > 0) || !fitsSdk(version)) return null;
    const file = path.join(downloadsDir, version, binaryName);
    // An antivirus may remove or cut it: then the bundled one takes over.
    return fs.statSync(file).size === size ? { path: file, version, cliVersion } : null;
  } catch {
    return null;
  }
}

export function setDownloadedClaude(current) {
  const partial = `${currentFile}.partial`;
  fs.writeFileSync(partial, JSON.stringify(current, null, 2));
  fs.renameSync(partial, currentFile);
}

export const activeClaude = () => (claudeUpdatesEnabled() && downloadedClaude()) || bundledClaude();

export const claudePath = () => process.env.OFFICE_CLAUDE_PATH ?? activeClaude()?.path;
