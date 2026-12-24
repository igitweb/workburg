// "Connect your Claude account": for people who never used Claude Code. Workburg
// runs the official `claude auth login`; the browser opens Anthropic's page and
// Workburg waits until the session exists. Workburg never sees the password.
import { h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

let handler = null;
window.office.onClaudeLoginEvent((event) => handler?.(event));

// Claude Code speaks English here; the common messages, in Spanish.
const translate = (text) =>
  /full code/i.test(text) ? t('Ese código está incompleto. Cópialo completo, incluido el # de en medio.') : /invalid|expired/i.test(text) ? t('Ese código no funcionó o ya caducó. Intenta de nuevo.') : text;

const SIGNUP_URL = 'https://claude.ai/upgrade';
const DOWNLOAD_URL = 'https://claude.ai/download';

// Resolves when Claude has a session (or right away if it already had one).
export async function ensureClaudeSession({ guided, onSkip } = {}) {
  const status = await window.office.claudeAuthStatus();
  if (status.loggedIn) return status;
  return new Promise((resolve) => showConnect({ guided, resolve, onSkip }));
}

function showConnect({ guided, resolve, onSkip }) {
  const state = { phase: 'choose', url: null, error: null, mode: 'claudeai' };
  let poll = null;
  const root = h('div', { class: 'onboarding claude-connect', 'data-test': 'claude-connect' });

  const finish = (status) => {
    clearInterval(poll);
    handler = null;
    toast(status.email ? t('Listo: conectado como {email}.', { email: status.email }) : t('¡Listo! Tu cuenta de Claude quedó conectada.'));
    resolve(status);
  };
  const check = async () => {
    const status = await window.office.claudeAuthStatus();
    if (status.loggedIn) finish(status);
    return status;
  };
  const start = async (mode) => {
    state.mode = mode;
    state.phase = 'waiting';
    state.error = null;
    state.url = null;
    state.message = null;
    draw();
    handler = (event) => {
      if (event.type === 'message' && event.text !== state.message) {
        state.message = event.text;
        draw();
      }
      if (event.type === 'url' && event.url !== state.url) {
        state.url = event.url;
        draw();
      }
      if (event.type === 'exit') {
        if (event.ok) check();
        else if (state.phase === 'waiting') {
          state.phase = 'choose';
          state.error = event.message || t('No se completó el inicio de sesión. Intenta de nuevo.');
          draw();
        }
      }
      if (event.type === 'error') {
        state.phase = 'choose';
        state.error = event.message;
        draw();
      }
    };
    await window.office.startClaudeLogin({ mode });
    clearInterval(poll);
    poll = setInterval(check, 2500);
  };
  const cancel = () => {
    clearInterval(poll);
    handler = null;
    window.office.cancelClaudeLogin();
    state.phase = 'choose';
    draw();
  };

  const draw = () => {
    const parts = [h('h2', {}, t('🔌 Conecta tu cuenta de Claude'))];
    if (!guided) {
      parts.push(
        h('p', {}, t('Workburg trabaja con tu propio Claude Code, y todavía no tiene una sesión iniciada en esta computadora.')),
        h('p', {}, t('Abre Claude Code (la app de escritorio o la terminal) e inicia sesión. Después regresa aquí y dale «Ya inicié sesión».')),
        h(
          'div',
          { class: 'form-actions' },
          h('button', { class: 'pixel-btn', onclick: () => window.office.openExternal({ url: DOWNLOAD_URL }) }, t('📥 Descargar Claude')),
          h('button', { class: 'pixel-btn primary', 'data-test': 'claude-recheck', onclick: async () => !(await check()).loggedIn && toast(t('Todavía no veo la sesión.'), 'warn') }, t('Ya inicié sesión')),
        ),
      );
    } else if (state.phase === 'choose') {
      parts.push(
        h('p', {}, t('Workburg usa tu cuenta de Claude para que los agentes trabajen. Inicias sesión en la página oficial de Anthropic: Workburg nunca ve tu contraseña.')),
        h('p', { class: 'muted' }, t('Necesitas una suscripción de Claude (Pro o Max), o una cuenta de Anthropic Console con saldo para la API.')),
        state.error ? h('p', { class: 'form-error', 'data-test': 'claude-error' }, state.error) : null,
        h('button', { class: 'pixel-btn primary big', 'data-test': 'claude-login', onclick: () => start('claudeai') }, t('Iniciar sesión con Claude')),
        h(
          'div',
          { class: 'connect-links' },
          h('button', { class: 'link-btn', 'data-test': 'claude-login-console', onclick: () => start('console') }, t('Uso una cuenta de Anthropic Console (API)')),
          h('button', { class: 'link-btn', onclick: () => window.office.openExternal({ url: SIGNUP_URL }) }, t('¿No tienes cuenta? Crear una')),
          onSkip ? h('button', { class: 'link-btn', 'data-test': 'claude-skip', onclick: () => (clearInterval(poll), (handler = null), onSkip()) }, t('Lo hago después')) : null,
        ),
      );
    } else {
      const codeInput = h('input', { class: 'text-input', placeholder: t('Pega aquí el código'), 'data-test': 'claude-code', autocomplete: 'off', spellcheck: false });
      parts.push(
        h('p', {}, t('🌐 Se abrió tu navegador en la página de Anthropic. Inicia sesión y dale «Autorizar».')),
        h('p', { class: 'muted waiting-dots', 'data-test': 'claude-waiting' }, t('Esperando a que termines')),
        state.url
          ? h('button', { class: 'pixel-btn', 'data-test': 'claude-reopen', onclick: () => window.office.openExternal({ url: state.url }) }, t('¿No se abrió? Abrir la página'))
          : null,
        h('div', { class: 'picker-title' }, t('¿La página te mostró un código?')),
        state.message ? h('p', { class: 'form-error', 'data-test': 'claude-message' }, translate(state.message)) : null,
        h(
          'form',
          {
            class: 'code-row',
            onsubmit: async (event) => {
              event.preventDefault();
              if (!codeInput.value.trim()) return;
              await window.office.sendClaudeLoginCode({ code: codeInput.value });
              codeInput.value = '';
              toast(t('Código enviado. Revisando…'));
            },
          },
          codeInput,
          h('button', { class: 'pixel-btn', type: 'submit', 'data-test': 'claude-code-send' }, t('Enviar')),
        ),
        h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', 'data-test': 'claude-cancel', onclick: cancel }, t('Cancelar'))),
      );
    }
    root.replaceChildren(...parts.flat().filter(Boolean));
  };
  draw();
  openModal(root, { testId: 'claude-connect-modal' });
}
