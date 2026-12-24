// The interface language for the renderer. The preload reads it synchronously,
// so it is known before any module builds its texts; changing it reloads the page.
import { LANGUAGES, translate } from '../locales/index.js';

export const language = window.office?.language ?? 'es';
export { LANGUAGES };

export const t = (text, vars) => translate(language, text, vars);

export async function changeLanguage(next) {
  if (next === language) return;
  await window.office.setLanguage(next);
  location.reload();
}

document.documentElement.lang = language;

// A small 🌐 picker; choosing another language saves it and reloads the page.
export function languageSelect() {
  const select = document.createElement('select');
  select.className = 'mode-select language-select';
  select.dataset.test = 'language';
  select.title = t('Idioma');
  for (const entry of LANGUAGES) {
    const option = document.createElement('option');
    option.value = entry.id;
    option.textContent = `🌐 ${entry.label}`;
    option.selected = entry.id === language;
    select.append(option);
  }
  select.addEventListener('change', () => changeLanguage(select.value));
  return select;
}
