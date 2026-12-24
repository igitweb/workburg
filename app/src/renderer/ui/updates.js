// "New version" button and dialog. The download and the install happen in the
// main process (updates.js); this shows how they are going.
import { closeModal, h, openModal } from './dom.js';
import { t } from '../i18n.js';

// GitHub sends the notes as HTML: only their text is shown, never the markup.
function notesText(html) {
  const doc = new DOMParser().parseFromString(html ?? '', 'text/html');
  for (const item of doc.querySelectorAll('li')) item.prepend('• ');
  return doc.body.textContent.replace(/\n{3,}/g, '\n\n').trim();
}

export class UpdatesUi {
  // workingAgents() tells how many agents are busy: they are never cut off without asking.
  constructor({ onChange, workingAgents }) {
    this.status = { phase: 'idle' };
    this.onChange = onChange;
    this.workingAgents = workingAgents;
    this.view = null;
    window.office.onUpdateStatus((status) => this.receive(status));
    window.office.updateStatus().then((status) => this.receive(status));
  }

  receive(status) {
    const finished = this.status.phase === 'downloading' && status.phase === 'ready';
    this.status = status;
    this.onChange();
    this.render();
    if (finished && !this.workingAgents()) window.office.installUpdate();
  }

  button() {
    const { phase, version, percent } = this.status;
    if (phase === 'idle') return null;
    const label = { available: t('Versión {version}', { version }), downloading: `${percent ?? 0}%`, ready: t('Reiniciar para actualizar'), installing: t('Actualizando…') }[phase];
    return h('button', { class: 'pixel-btn small primary', title: t('Hay una versión nueva de Workburg'), 'data-test': 'update-button', onclick: () => this.open() }, `⬆ ${label}`);
  }

  open() {
    this.view = h('div', { class: 'form update-dialog', 'data-test': 'update-dialog' });
    this.render();
    openModal(this.view, { onClose: () => {} });
  }

  render() {
    if (!this.view) return;
    const { phase, version, current, notes, percent, canInstall, error } = this.status;
    if (phase === 'idle') return;
    const busy = this.workingAgents();
    const later = h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, phase === 'downloading' ? t('Seguir trabajando') : t('Después'));
    const main = {
      available: canInstall
        ? h('button', { class: 'pixel-btn primary', type: 'button', 'data-test': 'update-now', onclick: () => window.office.downloadUpdate() }, t('Actualizar ahora'))
        : h('button', { class: 'pixel-btn primary', type: 'button', 'data-test': 'update-page', onclick: () => window.office.openUpdatePage() }, t('Abrir la descarga')),
      ready: h('button', { class: 'pixel-btn primary', type: 'button', 'data-test': 'update-install', onclick: () => window.office.installUpdate() }, busy ? t('Detenerlos y reiniciar') : t('Reiniciar e instalar')),
    }[phase];
    const text = notesText(notes);
    this.view.replaceChildren(
      h('h2', {}, t('⬆ Workburg {version}', { version })),
      h('p', { class: 'muted' }, t('Tienes la {current}. Tu ciudad y tus conversaciones se conservan.', { current })),
      ...(text ? [h('pre', { class: 'update-notes' }, text)] : []),
      h('button', { class: 'link-btn', type: 'button', onclick: () => window.office.openUpdatePage() }, t('Ver esta versión en GitHub')),
      ...(phase === 'available' && !canInstall ? [h('p', {}, t('En este sistema la instalación es manual: descarga la versión nueva y reemplaza la app.'))] : []),
      ...(phase === 'downloading' ? [h('progress', { class: 'update-progress', max: 100, value: String(percent ?? 0) }), h('p', {}, t('Descargando… {percent}%', { percent: percent ?? 0 }))] : []),
      ...(phase === 'ready' && busy ? [h('p', {}, t('La descarga está lista. Hay agentes trabajando ({n}); puedes esperar a que terminen.', { n: busy }))] : []),
      ...(phase === 'installing' ? [h('p', {}, t('Instalando… Workburg se abre solo en un momento.'))] : []),
      ...(error ? [h('p', { class: 'update-error', 'data-test': 'update-error' }, t('No se pudo descargar: {error}', { error }))] : []),
      ...(phase === 'installing' ? [] : [h('div', { class: 'form-actions' }, later, main)]),
    );
  }
}
