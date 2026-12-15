// License: a trial period, then a key checked by a sales provider. The provider
// can be swapped (product.js → licenseProvider) once the sales channel is chosen:
// each provider implements activate(key, instanceName) and validate(key, instanceId),
// both resolving to { ok, instanceId?, error? }.
//
// Note: the trial start lives in ~/.office/license.json, so deleting it restarts
// the trial. That is acceptable for now; the real provider is the gate that matters.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PRODUCT } from './product.js';
import { dataDir } from './store.js';

const DAY = 24 * 60 * 60 * 1000;
const OFFLINE_GRACE_DAYS = 14;
const file = () => path.join(dataDir, 'license.json');

const PROVIDERS = {
  // Sales are not open yet: nothing can be activated.
  none: {
    label: 'Sin canal de venta',
    activate: async () => ({ ok: false, error: 'La venta de licencias todavía no está abierta. Mientras tanto, disfruta la prueba.' }),
    validate: async () => ({ ok: false, error: 'Sin canal de venta.' }),
  },
  // For tests only: accepts keys that start with OFFICE-TEST-.
  mock: {
    label: 'Prueba interna',
    activate: async (key) => (/^OFFICE-TEST-[A-Z0-9-]{4,}$/.test(key) ? { ok: true, instanceId: `mock-${randomUUID().slice(0, 8)}` } : { ok: false, error: 'Esa clave no es válida.' }),
    validate: async (key) => ({ ok: /^OFFICE-TEST-/.test(key) && !key.endsWith('-REVOKED') }),
  },
};

const provider = () => PROVIDERS[PRODUCT.licenseProvider] ?? PROVIDERS.none;

function load() {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    return {};
  }
}

function save(data) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(data, null, 2));
}

export function licenseStatus(now = Date.now()) {
  const data = load();
  if (!data.trialStartedAt) {
    data.trialStartedAt = new Date(now).toISOString();
    save(data);
  }
  const base = { provider: PRODUCT.licenseProvider, providerLabel: provider().label, buyUrl: PRODUCT.buyUrl, salesOpen: PRODUCT.licenseProvider !== 'none' };
  if (data.key && data.lastCheckedAt && now - Date.parse(data.lastCheckedAt) < OFFLINE_GRACE_DAYS * DAY) {
    return { ...base, state: 'licensed', key: `…${data.key.slice(-4)}` };
  }
  const daysLeft = Math.max(0, Math.ceil((Date.parse(data.trialStartedAt) + PRODUCT.trialDays * DAY - now) / DAY));
  return { ...base, state: daysLeft > 0 ? 'trial' : 'expired', daysLeft, needsCheck: Boolean(data.key) };
}

export const canUseAgents = () => licenseStatus().state !== 'expired';

export async function activateLicense(key) {
  const clean = String(key ?? '').trim().toUpperCase();
  if (!clean) return { ok: false, error: 'Escribe tu clave.' };
  const result = await provider().activate(clean, `${os.hostname()} (${process.platform})`);
  if (!result.ok) return { ok: false, error: result.error ?? 'No se pudo activar.' };
  const data = load();
  Object.assign(data, { key: clean, instanceId: result.instanceId ?? null, activatedAt: new Date().toISOString(), lastCheckedAt: new Date().toISOString() });
  save(data);
  return { ok: true, status: licenseStatus() };
}

// On start: re-check an activated key. Offline is fine for OFFLINE_GRACE_DAYS.
export async function refreshLicense() {
  const data = load();
  if (!data.key) return licenseStatus();
  try {
    const result = await provider().validate(data.key, data.instanceId);
    if (result.ok) data.lastCheckedAt = new Date().toISOString();
    else if (result.ok === false && !result.offline) delete data.lastCheckedAt;
    save(data);
  } catch {}
  return licenseStatus();
}

export function removeLicense() {
  const data = load();
  delete data.key;
  delete data.instanceId;
  delete data.lastCheckedAt;
  save(data);
  return licenseStatus();
}
