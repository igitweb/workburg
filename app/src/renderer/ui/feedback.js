// Suggestions button: the user writes, sees exactly what will be sent, and
// GitHub opens with the issue ready. Nothing else (code, files, chats) is attached.
import { closeModal, h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

export async function openFeedback() {
  const info = await window.office.productInfo();
  const state = { kind: 'idea' };
  const title = h('input', { class: 'text-input', placeholder: t('En una línea: ¿qué te gustaría?'), maxlength: 120, 'data-test': 'feedback-title' });
  const body = h('textarea', { class: 'text-input feedback-body', rows: 6, maxlength: 4000, placeholder: t('Cuéntanos más: qué querías hacer, qué pasó, qué esperabas…'), 'data-test': 'feedback-body' });
  const system = h('input', { type: 'checkbox', checked: true, 'data-test': 'feedback-system' });
  const preview = h('pre', { class: 'feedback-preview', 'data-test': 'feedback-preview' });
  const kinds = h('div', { class: 'feedback-kinds' });
  const update = () => {
    kinds.replaceChildren(
      ...[
        ['idea', t('💡 Idea')],
        ['bug', t('🐞 Algo falla')],
        ['other', t('💬 Otra cosa')],
      ].map(([id, label]) => h('button', { type: 'button', class: `pixel-btn small${state.kind === id ? ' primary' : ''}`, 'data-test': `feedback-${id}`, onclick: () => ((state.kind = id), update()) }, label)),
    );
    preview.textContent = [
      t('Título: {title}', { title: title.value.trim() || '…' }),
      '',
      body.value.trim() || '…',
      system.checked ? `\n---\nWorkburg ${info.version} · ${info.platform} ${info.arch} (${info.osRelease})` : '',
    ].join('\n');
  };
  title.addEventListener('input', update);
  body.addEventListener('input', update);
  system.addEventListener('change', update);
  update();
  openModal(
    h(
      'form',
      {
        class: 'form',
        onsubmit: async (event) => {
          event.preventDefault();
          if (!title.value.trim()) return toast(t('Ponle un título a tu sugerencia.'), 'warn');
          await window.office.sendFeedback({ kind: state.kind, title: title.value, body: body.value, includeSystem: system.checked });
          closeModal();
          toast(t('Se abrió GitHub con tu sugerencia lista: revisa y dale «Submit new issue».'));
        },
      },
      h('h2', {}, t('💡 Sugerencias')),
      h('p', {}, t('¿Qué le cambiarías a Workburg? Lo leemos todo.')),
      kinds,
      title,
      body,
      h('label', { class: 'check-row' }, system, t(' Incluir la versión de Workburg y el sistema operativo')),
      h('div', { class: 'picker-title' }, t('Esto es exactamente lo que se envía')),
      preview,
      h('p', { class: 'muted' }, t('Se abre GitHub (github.com/{repo}) para que lo publiques con tu cuenta. No se manda código, archivos ni conversaciones. La sugerencia queda pública.', { repo: info.feedbackRepo })),
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'feedback-send' }, t('Abrir en GitHub'))),
    ),
  );
  title.focus();
}
