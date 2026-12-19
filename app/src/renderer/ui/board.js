// Post-it board. In an office it shows that office's tasks; in a meeting room
// (and the town hall) it shows every office's tasks, colored and labeled by office.
import { h } from './dom.js';
import { t } from '../i18n.js';

const COLUMNS = [
  { id: 'pending', label: t('Pendiente') },
  { id: 'in_progress', label: t('En proceso') },
  { id: 'completed', label: t('Hecho') },
];
const NEXT_STATUS = { pending: 'in_progress', in_progress: 'completed', completed: 'pending' };

export function renderBoard(container, { title, tasks, editable, onChange }) {
  const columns = COLUMNS.map((column) =>
    h(
      'div',
      { class: 'board-column' },
      h('div', { class: 'board-column-title' }, column.label),
      tasks
        .filter((task) => (task.status ?? 'pending') === column.id)
        .map((task) => {
          const readOnly = task.source === 'agent' || task.source === 'junta';
          return h(
            'div',
            {
              class: `postit ${task.source ?? 'user'}`,
              style: task.color ? `background:${task.color}` : null,
              title: readOnly ? t('Se actualiza sola') : t('Clic para moverla de columna'),
              'data-test': 'postit',
              onclick: () => {
                if (!editable || readOnly) return;
                onChange(tasks.map((other) => (other === task ? { ...other, status: NEXT_STATUS[other.status ?? 'pending'] } : other)));
              },
            },
            task.office ? h('div', { class: 'postit-office' }, task.office) : null,
            h('div', {}, task.text),
            task.source === 'agent' ? h('div', { class: 'postit-tag' }, t('agente')) : null,
            task.source === 'junta' ? h('div', { class: 'postit-tag' }, t('junta · de {from}', { from: task.from ?? '?' })) : null,
            editable && !readOnly
              ? h('button', { class: 'postit-delete', title: t('Quitar'), onclick: (e) => { e.stopPropagation(); onChange(tasks.filter((other) => other !== task)); } }, '×')
              : null,
          );
        }),
    ),
  );

  let addRow = null;
  if (editable) {
    const input = h('input', { class: 'text-input', placeholder: t('Nuevo post-it…'), 'data-test': 'postit-input' });
    const add = () => {
      const text = input.value.trim();
      if (!text) return;
      onChange([...tasks, { id: `user-${Date.now()}`, text, status: 'pending', source: 'user' }]);
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && add());
    addRow = h('div', { class: 'board-add' }, input, h('button', { class: 'pixel-btn small', onclick: add }, t('Agregar')));
  }

  container.replaceChildren(
    h('div', { class: 'board' }, h('div', { class: 'panel-title' }, title), addRow, h('div', { class: 'board-columns' }, columns)),
  );
}
