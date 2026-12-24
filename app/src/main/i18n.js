// The interface language for the main process. It is read once at start-up
// from ~/.office/preferences.json (or OFFICE_LANG, or the system locale);
// changing it saves the preference and reloads the window. Call t() where a
// string is produced, never at module top level, so it uses the current language.
import { app } from 'electron';
import { isLanguage, matchLanguage, translate } from '../locales/index.js';
import { readPreferences, savePreferences } from './preferences.js';

function initialLanguage() {
  if (isLanguage(process.env.OFFICE_LANG)) return process.env.OFFICE_LANG;
  const saved = readPreferences().language;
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
  savePreferences({ language: next });
  return language;
}

export const t = (text, vars) => translate(currentLanguage(), text, vars);
