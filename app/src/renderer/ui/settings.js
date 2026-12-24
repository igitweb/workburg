// ⚙️ Settings of this computer: keeping it awake, Claude Code's version and Remote Control.
import { closeModal, h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

// Updates the open window as agents connect.
let refresh = () => {};
window.office.onSettingsChanged((settings) => refresh(settings));

export async function openSettings({ agentName }) {
  let settings = await window.office.getSettings();
  const view = h('div', { class: 'form settings', 'data-test': 'settings' });

  const change = async (changes) => {
    try {
      settings = await window.office.changeSettings(changes);
    } catch (error) {
      toast(t('Error: {error}', { error: error.message }), 'warn');
    }
    render();
  };

  const awakeOption = (mode, label) =>
    h('label', { class: 'check-row' }, h('input', { type: 'radio', name: 'keep-awake', checked: settings.keepAwake === mode, 'data-test': `awake-${mode}`, onchange: () => change({ keepAwake: mode }) }), label);

  const remoteRow = ({ agentId, state, url, error }) => {
    const text = { connecting: t('conectando…'), connected: t('conectado'), untrusted: t('primero abre su chat y confía en su carpeta'), error }[state];
    return h(
      'li',
      { 'data-state': state },
      `${{ connected: '🟢', connecting: '🟡' }[state] ?? '🔴'} ${agentName(agentId)}: ${text} `,
      url ? h('button', { class: 'link-btn', type: 'button', onclick: () => window.office.openExternal({ url }) }, t('Abrir')) : null,
    );
  };

  const remoteSection = () => [
    h('div', { class: 'picker-title' }, t('Remote Control')),
    h('label', { class: 'check-row' }, h('input', { type: 'checkbox', checked: settings.remoteControl, 'data-test': 'remote-control', onchange: (event) => change({ remoteControl: event.target.checked }) }), t('Activarlo para todos los agentes de Claude')),
    h('p', { class: 'muted' }, t('Sigue sus conversaciones desde claude.ai/code o la app de Claude en tu celular. Quien entre a tu cuenta de Claude podrá darles órdenes y aprobar permisos en esta computadora. Workburg debe seguir abierto, y cada agente conectado usa memoria.')),
    settings.remoteControl && settings.remoteAgents.length ? h('ul', { class: 'remote-list', 'data-test': 'remote-list' }, ...settings.remoteAgents.map(remoteRow)) : null,
  ];

  const claudeState = ({ phase, percent, updated, checked, error }) => {
    if (phase === 'checking') return t('Buscando una versión nueva…');
    if (phase === 'downloading') return t('Descargando la versión nueva: {percent}%', { percent });
    if (phase === 'testing') return t('Probando la versión nueva…');
    if (error) return t('No se pudo actualizar: {error}', { error });
    if (updated) return t('Recién actualizado. Se usa en las conversaciones que se abran desde ahora; para usarlo en todas, cierra y abre Workburg.');
    return checked ? t('Está al día.') : '';
  };

  const claudeSection = () => {
    const { enabled, version, phase } = settings.claudeCode;
    const lookNow = async () => {
      settings = await window.office.updateClaudeCode();
      render();
    };
    return [
      h('div', { class: 'picker-title' }, 'Claude Code'),
      h('label', { class: 'check-row' }, h('input', { type: 'checkbox', checked: enabled, 'data-test': 'claude-updates', onchange: (event) => change({ claudeUpdates: event.target.checked }) }), t('Actualizarlo automáticamente')),
      h('p', { 'data-test': 'claude-version' }, t('Versión {version}.', { version: version ?? '?' }), ' ', enabled ? claudeState(settings.claudeCode) : t('Se usa la que trae Workburg.')),
      enabled ? h('button', { class: 'pixel-btn small', type: 'button', disabled: phase !== 'idle', 'data-test': 'claude-check', onclick: lookNow }, t('Buscar ahora')) : null,
      h('p', { class: 'muted' }, t('Workburg descarga la versión oficial de Anthropic, la prueba y la usa sin que instales nada. Cada una pesa entre 100 y 200 MB.')),
    ];
  };

  function render() {
    view.replaceChildren(
      h('h2', {}, t('⚙️ Ajustes')),
      h('div', { class: 'picker-title' }, t('Que la computadora no se duerma')),
      awakeOption('off', t('Desactivado')),
      awakeOption('working', t('Solo mientras trabajan los agentes')),
      awakeOption('always', t('Siempre que Workburg esté abierto')),
      h('p', { class: 'muted' }, t('La pantalla se queda prendida, como al ver un video. Si cierras la tapa de una laptop, se duerme de todos modos.')),
      ...claudeSection().filter(Boolean),
      // Hidden with an API key: Anthropic only offers it to Claude accounts.
      ...(settings.remoteAvailable ? remoteSection().filter(Boolean) : []),
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn primary', type: 'button', onclick: closeModal }, t('Listo'))),
    );
  }

  render();
  refresh = (next) => {
    if (!view.isConnected) return;
    settings = next;
    render();
  };
  openModal(view, { onClose: () => {} });
}
