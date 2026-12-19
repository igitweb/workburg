// Screen: each room's screen has three tabs. A browser (to see the site an
// agent is running), a viewer (video, PDF, images, text and Markdown
// presentations from the room's folder) and a read-only terminal with the
// commands the room's agent ran.
import { closeModal, h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

const VIDEO = /\.(mp4|webm|mov|m4v|ogv)$/i;
const AUDIO = /\.(mp3|wav|ogg|m4a|aac|flac)$/i;
const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;
const PDF = /\.pdf$/i;
const MARKDOWN = /\.(md|markdown)$/i;
const TEXT = /\.(txt|json|js|mjs|cjs|ts|tsx|jsx|css|html|py|rb|go|rs|java|sql|yml|yaml|toml|csv|sh|xml|ini|env\.example|log)$/i;

const screens = new Map(); // room key -> { tab, url, file, title }
const terminals = new Map(); // agentId -> [{ id, command, description, output, error, done }]
let active = null;

export const screenState = (key) => {
  if (!screens.has(key)) screens.set(key, { tab: 'browser', url: '', file: null });
  return screens.get(key);
};

export const currentScreen = () => active;

// ---------- Terminal log, fed from the agents' messages ----------
export function trackTerminal(agentId, message) {
  const log = terminals.get(agentId) ?? [];
  let changed = false;
  if (message.type === 'assistant') {
    for (const block of message.message?.content ?? []) {
      if (block.type === 'tool_use' && block.name === 'Bash' && block.input?.command) {
        log.push({ id: block.id, command: block.input.command, description: block.input.description ?? '', output: '', done: false });
        changed = true;
      }
    }
  }
  if (message.type === 'user' && Array.isArray(message.message?.content)) {
    for (const block of message.message.content) {
      if (block.type !== 'tool_result') continue;
      const entry = log.find((e) => e.id === block.tool_use_id);
      if (!entry) continue;
      const content = typeof block.content === 'string' ? block.content : (block.content ?? []).map((c) => c.text ?? '').join('\n');
      entry.output = content.slice(-20000);
      entry.error = Boolean(block.is_error);
      entry.done = true;
      changed = true;
    }
  }
  if (!changed) return;
  terminals.set(agentId, log.slice(-200));
  if (active?.agentId === agentId && active.state.tab === 'terminal') active.render();
}

// ---------- Overlay ----------
export function openScreen(options) {
  active?.close();
  active = new Screen(options);
  return active;
}

export function closeScreen() {
  active?.close();
}

// An agent put something on its screen.
export function showOnScreen({ key, url, path, title }) {
  const state = screenState(key);
  if (url) Object.assign(state, { tab: 'browser', url, title });
  if (path) Object.assign(state, { tab: 'viewer', file: path, title });
  if (active?.key === key) active.render();
}

const assetUrl = (key, path) => `office-asset://folder/${encodeURIComponent(key)}/${path.split('/').map(encodeURIComponent).join('/')}`;

class Screen {
  constructor({ key, title, agentId, agentName }) {
    Object.assign(this, { key, title, agentId, agentName });
    this.state = screenState(key);
    this.body = h('div', { class: 'scr-body' });
    this.tabs = h('div', { class: 'scr-tabs' });
    this.root = h(
      'div',
      { class: 'scr-overlay', 'data-test': 'screen' },
      h('div', { class: 'scr-header' }, h('div', { class: 'scr-title' }, t('📺 Pantalla · {title}', { title })), this.tabs, h('button', { class: 'pixel-btn small', 'data-test': 'screen-close', onclick: () => this.close() }, '×')),
      this.body,
    );
    this.onKey = (event) => {
      if (event.key === 'Escape' && !document.querySelector('.modal-backdrop') && !this.root.contains(document.activeElement?.closest?.('input'))) this.close();
      if (this.slides && !event.target.closest?.('input, textarea')) {
        if (['ArrowRight', 'PageDown', ' '].includes(event.key)) this.slideBy(1);
        if (['ArrowLeft', 'PageUp'].includes(event.key)) this.slideBy(-1);
      }
    };
    document.addEventListener('keydown', this.onKey);
    document.body.append(this.root);
    this.render();
  }

  close() {
    document.removeEventListener('keydown', this.onKey);
    this.root.remove();
    if (active === this) active = null;
  }

  setTab(tab) {
    this.state.tab = tab;
    this.render();
  }

  render() {
    const tab = this.state.tab;
    const tabButton = (id, label) => h('button', { class: `scr-tab${tab === id ? ' active' : ''}`, 'data-test': `screen-tab-${id}`, onclick: () => this.setTab(id) }, label);
    this.tabs.replaceChildren(tabButton('browser', t('🌐 Navegador')), tabButton('viewer', t('🎞 Visor')), tabButton('terminal', t('⌨ Terminal de {name}', { name: this.agentName })));
    this.slides = null;
    if (tab === 'browser') this.renderBrowser();
    if (tab === 'viewer') this.renderViewer();
    if (tab === 'terminal') this.renderTerminal();
  }

  // ---------- Browser ----------
  renderBrowser() {
    const input = h('input', { class: 'scr-url', type: 'text', value: this.state.url, placeholder: t('http://localhost:3000 o cualquier dirección'), 'data-test': 'screen-url' });
    const go = () => {
      let url = input.value.trim();
      if (!url) return;
      if (!/^https?:\/\//.test(url)) url = /^(localhost|127\.|\[::1\])/.test(url) ? `http://${url}` : `https://${url}`;
      this.state.url = url;
      this.renderBrowser();
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    let view = null;
    if (this.state.url) {
      view = document.createElement('webview');
      view.setAttribute('src', this.state.url);
      view.setAttribute('partition', 'persist:office-screen');
      view.className = 'scr-webview';
      view.dataset.test = 'screen-webview';
      view.addEventListener('did-navigate', (e) => {
        this.state.url = e.url;
        input.value = e.url;
      });
      view.addEventListener('did-navigate-in-page', (e) => e.isMainFrame && (input.value = this.state.url = e.url));
      view.addEventListener('did-fail-load', (e) => {
        if (e.errorCode === -3 || !e.isMainFrame) return;
        toast(t('No cargó {url}: {error}. ¿Ya está corriendo ese servidor?', { url: e.validatedURL, error: e.errorDescription }), 'warn');
      });
    }
    const nav = (action) => () => view && view[action]?.();
    this.body.replaceChildren(
      h(
        'div',
        { class: 'scr-bar' },
        h('button', { class: 'pixel-btn small', title: t('Atrás'), onclick: nav('goBack') }, '◀'),
        h('button', { class: 'pixel-btn small', title: t('Adelante'), onclick: nav('goForward') }, '▶'),
        h('button', { class: 'pixel-btn small', title: t('Recargar'), onclick: nav('reload') }, '⟳'),
        input,
        h('button', { class: 'pixel-btn small primary', onclick: go }, t('Ir')),
        h('button', { class: 'pixel-btn small', title: t('Abrir en tu navegador'), onclick: () => this.state.url && window.office.openExternal({ url: this.state.url }) }, '↗'),
      ),
      view ?? h('div', { class: 'scr-empty' }, h('p', {}, t('🌐 Escribe una dirección arriba.')), h('p', { class: 'muted' }, t('Tip: pídele a {name} «levanta el proyecto y muéstralo en la pantalla».', { name: this.agentName }))),
    );
  }

  // ---------- Viewer ----------
  renderViewer() {
    const file = this.state.file;
    const bar = h(
      'div',
      { class: 'scr-bar' },
      h('button', { class: 'pixel-btn small', 'data-test': 'screen-pick', onclick: () => this.pickFile() }, t('📂 Abrir archivo')),
      h('span', { class: 'scr-file' }, file ?? t('Ningún archivo abierto')),
    );
    if (!file) {
      this.body.replaceChildren(bar, h('div', { class: 'scr-empty' }, h('p', {}, t('🎞 Abre un video, PDF, imagen, texto o presentación de la carpeta.')), h('p', { class: 'muted' }, t('Presentaciones: un archivo Markdown (.md) con las diapositivas separadas por una línea con ---.'))));
      return;
    }
    const url = assetUrl(this.key, file);
    let content;
    if (VIDEO.test(file)) content = h('video', { class: 'scr-media', src: url, controls: true, autoplay: true });
    else if (AUDIO.test(file)) content = h('audio', { class: 'scr-audio', src: url, controls: true, autoplay: true });
    else if (IMAGE.test(file)) content = h('img', { class: 'scr-media', src: url, alt: file });
    else if (PDF.test(file)) content = h('iframe', { class: 'scr-frame', src: url, title: file });
    else if (MARKDOWN.test(file)) {
      content = h('div', { class: 'scr-slides', 'data-test': 'screen-slides' }, h('p', { class: 'muted' }, t('Cargando…')));
      this.loadSlides(url, file, content);
    } else {
      content = h('pre', { class: 'scr-text' }, t('Cargando…'));
      fetch(url)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))))
        .then((text) => (content.textContent = text.length > 300000 ? `${text.slice(0, 300000)}\n…` : text))
        .catch(() => (content.textContent = t('No se pudo leer este archivo.')));
    }
    this.body.replaceChildren(bar, content);
  }

  async pickFile(relativePath = '') {
    let listing;
    try {
      listing = await window.office.listRoomFiles({ key: this.key, path: relativePath });
    } catch (error) {
      return toast(t('No se pudo abrir la carpeta: {error}', { error: error.message }), 'warn');
    }
    const up = relativePath ? relativePath.split('/').slice(0, -1).join('/') : null;
    const icon = (entry) => (entry.isDir ? '📁' : VIDEO.test(entry.name) ? '🎬' : PDF.test(entry.name) ? '📕' : IMAGE.test(entry.name) ? '🏞' : MARKDOWN.test(entry.name) ? '📊' : '📄');
    openModal(
      h(
        'div',
        { class: 'form' },
        h('h2', {}, t('📂 Abrir en la pantalla')),
        h('p', { class: 'muted' }, relativePath ? `/${relativePath}` : t('Raíz de la carpeta')),
        h(
          'div',
          { class: 'wb-file-list' },
          up !== null ? h('button', { class: 'file-row', onclick: () => this.pickFile(up) }, h('span', { class: 'file-icon' }, '⬆'), h('span', { class: 'file-name' }, '..')) : null,
          listing.entries.map((entry) =>
            h(
              'button',
              {
                class: 'file-row',
                onclick: () => {
                  if (entry.isDir) return this.pickFile(entry.path);
                  closeModal();
                  this.state.file = entry.path.split(/[\\/]/).join('/');
                  this.render();
                },
              },
              h('span', { class: 'file-icon' }, icon(entry)),
              h('span', { class: 'file-name' }, entry.name),
            ),
          ),
        ),
        h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', onclick: closeModal }, t('Cerrar'))),
      ),
      { wide: true },
    );
  }

  async loadSlides(url, file, container) {
    let text;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      text = await response.text();
    } catch {
      container.replaceChildren(h('p', { class: 'error' }, t('No se pudo leer la presentación.')));
      return;
    }
    const dir = file.includes('/') ? file.split('/').slice(0, -1).join('/') : '';
    const slides = text
      .replace(/^---\n[\s\S]*?\n---\n/, (front) => (/^---\n(\w+:.*\n)+---\n$/.test(front) ? '' : front)) // drop YAML front matter
      .split(/^\s*---\s*$/m)
      .map((s) => s.trim())
      .filter(Boolean);
    this.slides = { list: slides, index: 0, dir, container };
    this.drawSlide();
  }

  slideBy(step) {
    if (!this.slides) return;
    this.slides.index = Math.max(0, Math.min(this.slides.list.length - 1, this.slides.index + step));
    this.drawSlide();
  }

  drawSlide() {
    const { list, index, dir, container } = this.slides;
    const page = h('div', { class: 'scr-slide' }, ...renderMarkdown(list[index] ?? '', (src) => (/^https?:/.test(src) ? src : assetUrl(this.key, dir ? `${dir}/${src}` : src))));
    container.replaceChildren(
      page,
      h(
        'div',
        { class: 'scr-slide-nav' },
        h('button', { class: 'pixel-btn small', disabled: index === 0, onclick: () => this.slideBy(-1) }, '◀'),
        h('span', { 'data-test': 'screen-slide-count' }, `${index + 1} / ${list.length}`),
        h('button', { class: 'pixel-btn small', disabled: index >= list.length - 1, 'data-test': 'screen-slide-next', onclick: () => this.slideBy(1) }, '▶'),
      ),
    );
  }

  // ---------- Terminal ----------
  renderTerminal() {
    const log = terminals.get(this.agentId) ?? [];
    const lines = log.map((entry) =>
      h(
        'div',
        { class: `term-entry${entry.error ? ' error' : ''}` },
        entry.description ? h('div', { class: 'term-desc' }, `# ${entry.description}`) : null,
        h('div', { class: 'term-cmd' }, `$ ${entry.command}`),
        h('pre', { class: 'term-out' }, entry.done ? entry.output || t('(sin salida)') : t('… corriendo')),
      ),
    );
    const screen = h(
      'div',
      { class: 'term', 'data-test': 'screen-terminal' },
      lines.length ? lines : h('div', { class: 'term-desc' }, t('# Aquí aparecen los comandos que corre {name} y lo que responden. Es de solo lectura.', { name: this.agentName })),
    );
    this.body.replaceChildren(screen);
    screen.scrollTop = screen.scrollHeight;
  }
}

// ---------- A small, safe Markdown renderer for slides (no HTML passthrough) ----------
function inline(text, imageUrl) {
  const out = [];
  const pattern = /(!\[([^\]]*)\]\(([^)\s]+)\))|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\*([^*]+)\*|_([^_]+)_)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) out.push(text.slice(last, match.index));
    if (match[1]) out.push(h('img', { src: imageUrl(match[3]), alt: match[2], class: 'scr-slide-img' }));
    else if (match[4]) out.push(h('span', { class: 'scr-link', title: match[6] }, match[5]));
    else if (match[7]) out.push(h('strong', {}, match[8]));
    else if (match[9]) out.push(h('code', {}, match[10]));
    else out.push(h('em', {}, match[12] ?? match[13]));
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function renderMarkdown(source, imageUrl = (src) => src) {
  const nodes = [];
  const lines = source.split('\n');
  let list = null;
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) nodes.push(h('p', {}, ...inline(paragraph.join(' '), imageUrl)));
    paragraph = [];
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line)) {
      flush();
      const code = [];
      while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i]);
      nodes.push(h('pre', { class: 'scr-code' }, code.join('\n')));
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)/);
    if (heading) {
      flush();
      nodes.push(h(`h${heading[1].length}`, {}, ...inline(heading[2], imageUrl)));
      continue;
    }
    const bullet = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)/);
    if (bullet) {
      if (paragraph.length) flush();
      const ordered = /\d/.test(bullet[1]);
      if (!list || list.ordered !== ordered) {
        list = { ordered, node: h(ordered ? 'ol' : 'ul') };
        nodes.push(list.node);
      }
      list.node.append(h('li', {}, ...inline(bullet[2], imageUrl)));
      continue;
    }
    const quote = line.match(/^>\s?(.*)/);
    if (quote) {
      flush();
      nodes.push(h('blockquote', {}, ...inline(quote[1], imageUrl)));
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    list = null;
    paragraph.push(line.trim());
  }
  flush();
  return nodes;
}
