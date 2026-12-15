// Suggestions button: the user writes, sees exactly what will be sent, and
// GitHub opens with the issue ready. Nothing else (code, files, chats) is attached.
import { closeModal, h, openModal, toast } from './dom.js';

export async function openFeedback() {
  const info = await window.office.productInfo();
  const state = { kind: 'idea' };
  const title = h('input', { class: 'text-input', placeholder: 'En una línea: ¿qué te gustaría?', maxlength: 120, 'data-test': 'feedback-title' });
  const body = h('textarea', { class: 'text-input feedback-body', rows: 6, maxlength: 4000, placeholder: 'Cuéntanos más: qué querías hacer, qué pasó, qué esperabas…', 'data-test': 'feedback-body' });
  const system = h('input', { type: 'checkbox', checked: true, 'data-test': 'feedback-system' });
  const preview = h('pre', { class: 'feedback-preview', 'data-test': 'feedback-preview' });
  const kinds = h('div', { class: 'feedback-kinds' });
  const update = () => {
    kinds.replaceChildren(
      ...[
        ['idea', '💡 Idea'],
        ['bug', '🐞 Algo falla'],
        ['other', '💬 Otra cosa'],
      ].map(([id, label]) => h('button', { type: 'button', class: `pixel-btn small${state.kind === id ? ' primary' : ''}`, 'data-test': `feedback-${id}`, onclick: () => ((state.kind = id), update()) }, label)),
    );
    preview.textContent = [
      `Título: ${title.value.trim() || '…'}`,
      '',
      body.value.trim() || '…',
      system.checked ? `\n---\nOffice ${info.version} · ${info.platform} ${info.arch} (${info.osRelease})` : '',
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
          if (!title.value.trim()) return toast('Ponle un título a tu sugerencia.', 'warn');
          await window.office.sendFeedback({ kind: state.kind, title: title.value, body: body.value, includeSystem: system.checked });
          closeModal();
          toast('Se abrió GitHub con tu sugerencia lista: revisa y dale «Submit new issue».');
        },
      },
      h('h2', {}, '💡 Sugerencias'),
      h('p', {}, '¿Qué le cambiarías a Office? Lo leemos todo.'),
      kinds,
      title,
      body,
      h('label', { class: 'check-row' }, system, ' Incluir la versión de Office y el sistema operativo'),
      h('div', { class: 'picker-title' }, 'Esto es exactamente lo que se envía'),
      preview,
      h('p', { class: 'muted' }, `Se abre GitHub (github.com/${info.feedbackRepo}) para que lo publiques con tu cuenta. No se manda código, archivos ni conversaciones. La sugerencia queda pública.`),
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, 'Cancelar'), h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'feedback-send' }, 'Abrir en GitHub')),
    ),
  );
  title.focus();
}
