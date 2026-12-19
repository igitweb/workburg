// The interface language for the main process. It is read once at start-up
// from ~/.office/preferences.json (or OFFICE_LANG, or the system locale);
// changing it saves the preference and reloads the window. Call t() where a
// string is produced, never at module top level, so it uses the current language.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { isLanguage, matchLanguage, translate } from '../locales/index.js';
import { dataDir } from './paths.js';

const prefsFile = path.join(dataDir, 'preferences.json');

function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
  } catch {
    return {};
  }
}

function initialLanguage() {
  if (isLanguage(process.env.OFFICE_LANG)) return process.env.OFFICE_LANG;
  const saved = readPrefs().language;
  if (isLanguage(saved)) return saved;
  // Self-tests check Spanish texts unless OFFICE_LANG says otherwise.
  if (process.env.OFFICE_SELFTEST) return 'es';
  return matchLanguage(app.getLocale?.() || Intl.DateTimeFormat().resolvedOptions().locale);
}

let language = null;

export function currentLanguage() {
  language ??= initialLanguage();
  return language;
}

export function setLanguage(next) {
  if (!isLanguage(next)) throw new Error(`Unknown language: ${next}`);
  language = next;
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(prefsFile, JSON.stringify({ ...readPrefs(), language: next }, null, 2));
  return language;
}

export const t = (text, vars) => translate(currentLanguage(), text, vars);
