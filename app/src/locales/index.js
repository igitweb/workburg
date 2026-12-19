// Translations shared by the main process and the renderer.
//
// The Spanish text written in the code is the key (gettext style): t('Hola')
// returns the English entry for 'Hola' when the language is English, and the
// key itself when a translation is missing. Variables use {name}:
//   t('Piso {n}', { n: 2 })
// To add a language: create src/locales/<id>/ with the same entries as en/,
// import it below and add it to LANGUAGES.
import en from './en/index.js';

export const SOURCE_LANGUAGE = 'es';

export const LANGUAGES = [
  { id: 'es', label: 'Español' },
  { id: 'en', label: 'English' },
];

const DICTIONARIES = { es: {}, en };

export const isLanguage = (id) => LANGUAGES.some((entry) => entry.id === id);

// Picks the closest supported language for a system locale such as 'es-MX'.
export function matchLanguage(locale) {
  const base = String(locale ?? '').toLowerCase().split(/[-_]/)[0];
  return isLanguage(base) ? base : 'en';
}

export function translate(language, text, vars) {
  const dictionary = DICTIONARIES[language] ?? {};
  let result = dictionary[text] ?? text;
  if (vars) result = result.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
  return result;
}
