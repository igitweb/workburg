// Small DOM helpers: element builder, modal and toast. Text always goes in as
// textContent, never as HTML, because much of it comes from agents and files.
export function h(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') element.className = value;
    else if (key === 'dataset') Object.assign(element.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value);
    else if (key === 'value') element.value = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

const modalRoot = () => document.getElementById('modalRoot');

export function openModal(content, { onClose, wide = false, testId } = {}) {
  closeModal();
  const card = h('div', { class: `modal-card${wide ? ' wide' : ''}`, 'data-test': testId }, content);
  const backdrop = h('div', { class: 'modal-backdrop' }, card);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop && onClose) {
      closeModal();
      onClose();
    }
  });
  modalRoot().append(backdrop);
  card.querySelector('input, textarea, button')?.focus();
  return card;
}

export function closeModal() {
  modalRoot().replaceChildren();
}

export function toast(message, kind = 'info') {
  const node = h('div', { class: `toast ${kind}` }, message);
  document.getElementById('toastRoot').append(node);
  setTimeout(() => node.remove(), 4500);
}

// RPG-style dialog box with the speaker's portrait.
export function dialogBox({ portrait, name, lines, actions }) {
  return h(
    'div',
    { class: 'rpg-dialog' },
    h('div', { class: 'rpg-portrait' }, portrait),
    h('div', { class: 'rpg-body' }, h('div', { class: 'rpg-name' }, name), ...lines.map((line) => h('p', {}, line)), h('div', { class: 'rpg-actions' }, actions)),
  );
}
