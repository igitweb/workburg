// Preferences of this computer (not of the city): ~/.office/preferences.json.
import fs from 'node:fs';
import path from 'node:path';
import { dataDir } from './paths.js';

const prefsFile = path.join(dataDir, 'preferences.json');

export function readPreferences() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
  } catch {
    return {};
  }
}

export function savePreferences(changes) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(prefsFile, JSON.stringify({ ...readPreferences(), ...changes }, null, 2));
}
