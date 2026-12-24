// File cabinet: the office folder exactly as it is on disk, with a folder-style
// preview window for each file.
import { closeModal, h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export async function renderFiles(container, { scope, title, relativePath = '' }) {
  let listing;
  try {
    listing = await window.office.listFiles({ scope, path: relativePath });
  } catch (error) {
    container.replaceChildren(h('div', { class: 'panel-title' }, title), h('p', { class: 'error' }, t('No se pudo abrir: {error}', { error: error.message })));
    return;
  }
  const crumbs = listing.path ? listing.path.split(/[\\/]/) : [];
  const breadcrumb = h(
    'div',
    { class: 'file-crumbs' },
    h('button', { class: 'crumb', onclick: () => renderFiles(container, { scope, title }) }, t('📁 raíz')),
    crumbs.map((part, index) =>
      h('button', { class: 'crumb', onclick: () => renderFiles(container, { scope, title, relativePath: crumbs.slice(0, index + 1).join('/') }) }, `/ ${part}`),
    ),
  );
  const rows = listing.entries.map((entry) =>
    h(
      'button',
      {
        class: 'file-row',
        'data-test': 'file-row',
        onclick: () => (entry.isDir ? renderFiles(container, { scope, title, relativePath: entry.path }) : openPreview(scope, entry)),
      },
      h('span', { class: 'file-icon' }, entry.isDir ? '📁' : '📄'),
      h('span', { class: 'file-name' }, entry.name),
      h('span', { class: 'file-size' }, entry.isDir ? '' : formatSize(entry.size)),
    ),
  );
  container.replaceChildren(
    h(
      'div',
      { class: 'files' },
      h('div', { class: 'panel-title' }, title),
      breadcrumb,
      h('div', { class: 'file-list' }, rows.length ? rows : h('p', { class: 'muted' }, t('Carpeta vacía.'))),
    ),
  );
}

async function openPreview(scope, entry) {
  let preview;
  try {
    preview = await window.office.previewFile({ scope, path: entry.path });
  } catch (error) {
    toast(t('No se pudo previsualizar: {error}', { error: error.message }), 'warn');
    return;
  }
  let body;
  if (preview.kind === 'image') body = h('img', { class: 'preview-image', src: preview.dataUrl, alt: entry.name });
  else if (preview.kind === 'text') body = h('pre', { class: 'preview-text' }, preview.text + (preview.truncated ? `\n\n${t('… (vista previa recortada)')}` : ''));
  else body = h('p', { class: 'muted' }, preview.message);

  openModal(
    h(
      'div',
      { class: 'folder-window', 'data-test': 'file-preview' },
      h('div', { class: 'folder-tab' }, `📄 ${entry.name}`),
      h(
        'div',
        { class: 'folder-paper' },
        body,
        h(
          'div',
          { class: 'form-actions' },
          h('span', { class: 'muted' }, formatSize(preview.size)),
          h('button', { class: 'pixel-btn', onclick: () => window.office.openFile({ scope, path: entry.path }) }, t('Abrir con su aplicación')),
          h('button', { class: 'pixel-btn primary', onclick: closeModal }, t('Cerrar')),
        ),
      ),
    ),
    { wide: true, onClose: () => {} },
  );
}
