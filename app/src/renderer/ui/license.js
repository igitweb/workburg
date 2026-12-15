// License screen: trial days left, activate a key, or remove it.
import { closeModal, h, openModal, toast } from './dom.js';

export function licenseChip(status, onClick) {
  if (!status || status.state === 'licensed') return null;
  const text = status.state === 'expired' ? '⏳ Prueba terminada' : `⏳ Prueba: ${status.daysLeft} ${status.daysLeft === 1 ? 'día' : 'días'}`;
  return h('button', { class: `pixel-btn small license-chip${status.state === 'expired' ? ' expired' : ''}`, 'data-test': 'license-chip', onclick: onClick }, text);
}

export function openLicense(status, onChange) {
  const keyInput = h('input', { class: 'text-input', placeholder: 'XXXX-XXXX-XXXX-XXXX', 'data-test': 'license-key', autocomplete: 'off', spellcheck: false });
  const error = h('p', { class: 'form-error', 'data-test': 'license-error' });
  const headline =
    status.state === 'licensed'
      ? `✅ Licencia activa (clave ${status.key}).`
      : status.state === 'expired'
        ? 'Tu prueba terminó. La ciudad sigue ahí, pero para hablar con los agentes necesitas una licencia.'
        : `Te quedan ${status.daysLeft} ${status.daysLeft === 1 ? 'día' : 'días'} de prueba, con todo incluido.`;
  const activate = async (event) => {
    event.preventDefault();
    error.textContent = '';
    const result = await window.office.activateLicense({ key: keyInput.value });
    if (!result.ok) return void (error.textContent = result.error);
    closeModal();
    toast('Licencia activada. ¡Gracias por apoyar Office!');
    onChange(result.status);
  };
  openModal(
    h(
      'form',
      { class: 'form', onsubmit: activate, 'data-test': 'license-dialog' },
      h('h2', {}, '🔑 Licencia de Office'),
      h('p', {}, headline),
      h('p', { class: 'muted' }, 'Office usa tu propio Claude Code: la licencia es solo de la interfaz y no toca tu cuenta de Claude.'),
      status.state === 'licensed'
        ? null
        : [
            h('div', { class: 'picker-title' }, '¿Ya tienes clave?'),
            keyInput,
            error,
            status.salesOpen ? null : h('p', { class: 'muted' }, 'La venta todavía no abre: por ahora no hay claves que activar.'),
          ],
      h(
        'div',
        { class: 'form-actions' },
        status.buyUrl && status.state !== 'licensed' ? h('button', { class: 'pixel-btn', type: 'button', onclick: () => window.office.openExternal({ url: status.buyUrl }) }, '🛒 Comprar') : null,
        status.state === 'licensed'
          ? h(
              'button',
              {
                class: 'pixel-btn',
                type: 'button',
                'data-test': 'license-remove',
                onclick: async () => {
                  const next = await window.office.removeLicense();
                  closeModal();
                  toast('Quitaste la licencia de esta computadora.');
                  onChange(next);
                },
              },
              'Quitar de esta computadora',
            )
          : null,
        h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, 'Cerrar'),
        status.state === 'licensed' ? null : h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'license-activate' }, 'Activar'),
      ),
    ),
  );
  if (status.state !== 'licensed') keyInput.focus();
}
