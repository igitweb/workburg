// Character picker (catalog + simple editor), onboarding, building/office
// forms and the folder-trust dialog.
import { CHARACTER_CATALOG, EXTRAS, FACIAL_HAIR, GLASSES, HAIR_STYLES, drawCharacterOnCanvas, randomBody } from '../characters.js';
import { closeModal, dialogBox, h, openModal, toast } from './dom.js';
import { languageSelect, t } from '../i18n.js';
import { BUILDING_COLORS, BUILDING_MODELS } from '../iso/buildings.js';
import { ensureClaudeSession } from './claudeLogin.js';
import { currentDefaultProvider, openProviders, providerField, providerLabel } from './providers.js';

// Building model and color, from the catalog.
export function buildingStylePicker({ model = 'tower', color = BUILDING_COLORS[0] } = {}) {
  const state = { model, color };
  const models = h('div', { class: 'model-grid' });
  const colors = h('div', { class: 'color-row' });
  const draw = () => {
    models.replaceChildren(
      ...BUILDING_MODELS.map((entry) =>
        h(
          'button',
          { type: 'button', class: `model-card${state.model === entry.id ? ' active' : ''}`, 'data-test': `model-${entry.id}`, title: entry.description, onclick: () => ((state.model = entry.id), draw()) },
          h('span', { class: 'model-icon' }, entry.icon),
          h('strong', {}, entry.label),
          h('small', {}, entry.description),
        ),
      ),
    );
    colors.replaceChildren(
      ...BUILDING_COLORS.map((c) => h('button', { type: 'button', class: `swatch${state.color === c ? ' active' : ''}`, style: `background:${c}`, title: c, onclick: () => ((state.color = c), draw()) })),
      h('input', { type: 'color', value: state.color, title: t('Otro color'), oninput: (e) => (state.color = e.target.value) }),
    );
  };
  draw();
  return { element: h('div', { class: 'style-picker' }, h('div', { class: 'picker-title' }, t('Modelo')), models, h('div', { class: 'picker-title' }, t('Color')), colors), get: () => ({ ...state }) };
}

export function buildingEditor(building, onSubmit) {
  const nameInput = h('input', { class: 'text-input', value: building.name, maxlength: 32, 'data-test': 'edit-building-name' });
  const style = buildingStylePicker({ model: building.model ?? 'tower', color: building.color });
  openModal(
    h(
      'form',
      { class: 'form', onsubmit: (event) => { event.preventDefault(); onSubmit({ name: nameInput.value.trim() || building.name, ...style.get() }); } },
      h('h2', {}, t('Editar {name}', { name: building.name })),
      h('p', { class: 'muted' }, t('Carpeta: {folder} (no cambia).', { folder: building.folder })),
      nameInput,
      style.element,
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'edit-building-save' }, t('Guardar'))),
    ),
    { wide: true },
  );
}

export function portraitCanvas(body, scale = 5) {
  const canvas = h('canvas', { class: 'pixel-canvas' });
  drawCharacterOnCanvas(canvas, body, scale);
  return canvas;
}

export function characterPicker(initialBody) {
  let body = { ...(initialBody ?? CHARACTER_CATALOG[0].body) };
  const preview = h('canvas', { class: 'pixel-canvas big' });
  const redraw = () => drawCharacterOnCanvas(preview, body, 9);

  const colorInput = (key, text) =>
    h('label', { class: 'color-field' }, text, h('input', { type: 'color', value: body[key], 'data-key': key, oninput: (e) => { body[key] = e.target.value; redraw(); } }));
  const optionSelect = (key, options, fallback) =>
    h(
      'select',
      { 'data-key': key, 'data-fallback': fallback, 'data-test': `picker-${key}`, onchange: (e) => { body[key] = e.target.value; redraw(); } },
      options.map((option) => h('option', { value: option.id }, option.label)),
    );
  const hairSelect = optionSelect('hairStyle', HAIR_STYLES, 'short');
  const syncControls = () => {
    editor.querySelectorAll('input[type=color]').forEach((input) => (input.value = body[input.dataset.key] ?? '#2b2b2b'));
    editor.querySelectorAll('select').forEach((select) => (select.value = body[select.dataset.key] ?? select.dataset.fallback));
  };
  const editor = h(
    'div',
    { class: 'character-editor' },
    colorInput('skin', t('Piel')),
    colorInput('hair', t('Pelo')),
    colorInput('shirt', t('Ropa')),
    colorInput('pants', t('Pantalón')),
    colorInput('shoes', t('Zapatos')),
    h('label', { class: 'color-field' }, t('Peinado'), hairSelect),
    h('label', { class: 'color-field' }, t('Lentes'), optionSelect('glasses', GLASSES, 'none')),
    h('label', { class: 'color-field' }, t('Cara'), optionSelect('facialHair', FACIAL_HAIR, 'none')),
    h('label', { class: 'color-field' }, t('Extra'), optionSelect('extra', EXTRAS, 'none')),
    h('button', { class: 'pixel-btn small', type: 'button', 'data-test': 'picker-random', onclick: () => { body = randomBody(); syncControls(); redraw(); } }, t('🎲 Al azar')),
  );
  const catalog = h(
    'div',
    { class: 'character-catalog' },
    CHARACTER_CATALOG.map((entry) =>
      h(
        'button',
        { class: 'catalog-item', type: 'button', 'data-test': `catalog-${entry.id}`, onclick: () => { body = { ...entry.body }; syncControls(); redraw(); } },
        portraitCanvas(entry.body, 4),
        h('span', {}, entry.label),
      ),
    ),
  );
  const element = h(
    'div',
    { class: 'character-picker' },
    h('div', { class: 'picker-preview' }, preview),
    h('div', { class: 'picker-side' }, h('div', { class: 'picker-title' }, t('Catálogo')), catalog, h('div', { class: 'picker-title' }, t('Editor')), editor),
  );
  syncControls();
  redraw();
  return { element, getBody: () => ({ ...body }) };
}

// ---------- Onboarding ----------
export function runOnboarding(onDone) {
  let name = '';
  let body = null;
  let provider = 'claude';

  const stepWelcome = () =>
    openModal(
      h(
        'div',
        { class: 'onboarding' },
        h('div', { class: 'onboarding-language' }, languageSelect()),
        h('h1', { class: 'title-logo' }, 'WORKBURG', h('small', { class: 'logo-by' }, 'by igitweb')),
        h('p', {}, t('Tu Claude Code, convertido en una ciudad. Cada edificio es una empresa o un proyecto grande, y cada oficina es un proyecto con su propio agente.')),
        h('p', { class: 'muted' }, t('Workburg trabaja con tu propia cuenta de Claude. Si ya usas Claude Code, no tienes que hacer nada más.')),
        h(
          'button',
          {
            class: 'pixel-btn primary',
            'data-test': 'onboarding-start',
            onclick: async (event) => {
              event.target.disabled = true;
              const info = await window.office.productInfo();
              await ensureClaudeSession({ guided: info.guidedLogin });
              stepName();
            },
          },
          t('Empezar'),
        ),
        h(
          'div',
          { class: 'connect-links' },
          h(
            'button',
            {
              class: 'link-btn',
              'data-test': 'onboarding-other',
              // The providers screen installs and connects them; whichever is left "for new agents" is used.
              onclick: () =>
                openProviders({
                  onChange: () => {},
                  onClose: () => {
                    provider = currentDefaultProvider();
                    if (provider === 'claude') stepWelcome();
                    else stepName();
                  },
                }),
            },
            t('No uso Claude: trabajo con ChatGPT o Gemini'),
          ),
        ),
      ),
      { testId: 'onboarding' },
    );

  const stepName = () => {
    const input = h('input', { class: 'text-input', placeholder: t('Por ejemplo: Ada'), 'data-test': 'assistant-name', maxlength: 24 });
    const next = () => {
      name = input.value.trim();
      if (!name) return toast(t('Ponle un nombre a tu asistente.'), 'warn');
      stepBody();
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && next());
    openModal(
      h(
        'div',
        { class: 'onboarding' },
        h('h2', {}, t('Tu asistente general')),
        h('p', {}, t('Vive en la alcaldía y te ayuda con todo el sistema. ¿Cómo quieres que se llame?')),
        input,
        h('button', { class: 'pixel-btn primary', 'data-test': 'onboarding-next', onclick: next }, t('Siguiente')),
      ),
    );
  };

  const stepBody = () => {
    const picker = characterPicker(randomBody());
    openModal(
      h(
        'div',
        { class: 'onboarding' },
        h('h2', {}, t('Dale un cuerpo a {name}', { name })),
        h('p', { class: 'muted' }, t('Elige del catálogo o ajústalo en el editor.')),
        picker.element,
        h('button', { class: 'pixel-btn primary', 'data-test': 'onboarding-next', onclick: () => { body = picker.getBody(); stepIntro(); } }, t('Listo')),
      ),
      { wide: true },
    );
  };

  const stepIntro = () => {
    const lines = [
      t('¡Hola! Soy {name}. Esta es tu ciudad.', { name }),
      t('Yo trabajo en la alcaldía: desde ahí ves y administras todo.'),
      t('Cada edificio es una empresa o un proyecto grande, y cada oficina adentro es un proyecto con su propio agente.'),
      provider === 'claude'
        ? t('Cuando un agente quiera hacer algo importante, como crear archivos o correr comandos, te va a pedir permiso. Igualito que Claude Code.')
        : t('Yo trabajo con {provider}. Cuando un agente quiera hacer algo importante, como crear archivos o correr comandos, te va a pedir permiso.', { provider: providerLabel(provider) }),
    ];
    openModal(
      dialogBox({
        portrait: portraitCanvas(body, 6),
        name,
        lines,
        actions: [h('button', { class: 'pixel-btn primary', 'data-test': 'onboarding-next', onclick: () => onDone({ name, body, provider }) }, t('Vamos a construir'))],
      }),
      { wide: true },
    );
  };

  stepWelcome();
}

// ---------- Building / office forms ----------
function folderField(state, { title, defaultPath }) {
  const pathText = h('div', { class: 'folder-path', 'data-test': 'folder-path' }, t('Sin carpeta elegida'));
  const button = h(
    'button',
    {
      class: 'pixel-btn',
      type: 'button',
      'data-test': 'choose-folder',
      onclick: async () => {
        const folder = await window.office.chooseFolder({ title, defaultPath });
        if (folder) {
          state.folder = folder;
          pathText.textContent = folder;
        }
      },
    },
    t('Elegir carpeta…'),
  );
  return h('div', { class: 'folder-field' }, button, pathText);
}

export function buildingForm(onSubmit) {
  const state = { folder: null };
  const nameInput = h('input', { class: 'text-input', placeholder: t('Nombre de la empresa o proyecto'), 'data-test': 'building-name', maxlength: 32 });
  const directorInput = h('input', { class: 'text-input', placeholder: t('Nombre del director general'), 'data-test': 'director-name', maxlength: 24 });
  const picker = characterPicker(randomBody());
  const style = buildingStylePicker({ color: BUILDING_COLORS[Math.floor(Math.random() * BUILDING_COLORS.length)] });
  const ai = providerField();
  openModal(
    h(
      'form',
      {
        class: 'form',
        onsubmit: (event) => {
          event.preventDefault();
          const name = nameInput.value.trim();
          if (!name || !state.folder) return toast(t('Falta el nombre o la carpeta.'), 'warn');
          onSubmit({ name, folder: state.folder, directorName: directorInput.value.trim() || t('Director'), directorBody: picker.getBody(), provider: ai.get(), ...style.get() });
        },
      },
      h('h2', {}, t('Construir edificio')),
      h('p', { class: 'muted' }, t('Un edificio es una empresa o un proyecto grande: una carpeta de tu computadora. Adentro irán sus oficinas, y su director general reparte el trabajo en la sala de juntas.')),
      nameInput,
      folderField(state, { title: t('Carpeta del edificio') }),
      style.element,
      directorInput,
      ai.element,
      picker.element,
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'submit' }, t('Construir'))),
    ),
    { wide: true },
  );
}

// A meeting: the user states a goal and the mayor (or a director) splits it
// among the team with the assign_task tool.
export function meetingForm({ title, intro, team, onSubmit }) {
  const goal = h('textarea', { class: 'text-input', placeholder: t('¿Qué hay que lograr? Por ejemplo: preparar la presentación del lunes'), 'data-test': 'junta-goal' });
  openModal(
    h(
      'form',
      {
        class: 'form junta-form',
        onsubmit: (event) => {
          event.preventDefault();
          const text = goal.value.trim();
          if (!text) return toast(t('Escribe el objetivo de la junta.'), 'warn');
          onSubmit(text);
        },
      },
      h('h2', {}, title),
      h('p', { class: 'muted' }, intro),
      h('div', { class: 'junta-team' }, team.length ? team.map((line) => h('div', {}, line)) : t('Todavía no hay oficinas a quién repartirles trabajo.')),
      goal,
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'junta-submit' }, t('Convocar'))),
    ),
    { wide: true },
  );
}

export function officeForm(building, onSubmit) {
  const state = { folder: null };
  const nameInput = h('input', { class: 'text-input', placeholder: t('Nombre del proyecto'), 'data-test': 'office-name', maxlength: 32 });
  const agentInput = h('input', { class: 'text-input', placeholder: t('Nombre de su agente'), 'data-test': 'agent-name', maxlength: 24 });
  const picker = characterPicker(randomBody());
  const ai = providerField();
  openModal(
    h(
      'form',
      {
        class: 'form',
        onsubmit: (event) => {
          event.preventDefault();
          const name = nameInput.value.trim();
          const agentName = agentInput.value.trim() || t('Agente');
          if (!name || !state.folder) return toast(t('Falta el nombre o la carpeta.'), 'warn');
          onSubmit({ name, folder: state.folder, agentName, body: picker.getBody(), provider: ai.get() });
        },
      },
      h('h2', {}, t('Rentar oficina en {building}', { building: building.name })),
      h('p', { class: 'muted' }, t('Cada oficina es un proyecto (una carpeta) con su propio agente.')),
      nameInput,
      folderField(state, { title: t('Carpeta del proyecto'), defaultPath: building.folder }),
      agentInput,
      ai.element,
      picker.element,
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'submit' }, t('Rentar'))),
    ),
    { wide: true },
  );
}

// Same question Claude Code asks before working in a folder.
export function trustDialog(folder) {
  return new Promise((resolve) => {
    openModal(
      h(
        'div',
        { class: 'form' },
        h('h2', {}, t('¿Confías en esta carpeta?')),
        h('div', { class: 'folder-path' }, folder),
        h('p', {}, t('El agente va a poder leer los archivos de esta carpeta y, con tu permiso, modificarlos y correr comandos.')),
        h('p', { class: 'muted' }, t('Es la misma pregunta que hace Claude Code. Mientras no confíes, las reglas de permisos del proyecto no aplican y el agente no puede trabajar aquí.')),
        h(
          'div',
          { class: 'form-actions' },
          h('button', { class: 'pixel-btn', 'data-test': 'trust-no', onclick: () => { closeModal(); resolve(false); } }, t('No, salir')),
          h('button', { class: 'pixel-btn primary', 'data-test': 'trust-yes', onclick: () => { closeModal(); resolve(true); } }, t('Sí, confío')),
        ),
      ),
    );
  });
}

// Edit an agent after it was created: its name and its look.
export function agentEditor(agent, { roleLabel, onSubmit }) {
  const nameInput = h('input', { class: 'text-input', value: agent.name, maxlength: 24, 'data-test': 'edit-agent-name' });
  const picker = characterPicker(agent.body);
  const ai = providerField(agent.provider ?? 'claude');
  openModal(
    h(
      'form',
      {
        class: 'form',
        onsubmit: (event) => {
          event.preventDefault();
          const name = nameInput.value.trim();
          if (!name) return toast(t('Ponle un nombre.'), 'warn');
          onSubmit({ name, body: picker.getBody(), provider: ai.get() });
        },
      },
      h('h2', {}, t('Editar a {name}', { name: agent.name })),
      h('p', { class: 'muted' }, roleLabel),
      nameInput,
      ai.element,
      h('p', { class: 'muted' }, t('Si le cambias la IA, empieza una conversación nueva: la anterior no se puede pasar de un proveedor a otro.')),
      picker.element,
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', onclick: closeModal }, t('Cancelar')), h('button', { class: 'pixel-btn primary', type: 'submit', 'data-test': 'edit-agent-save' }, t('Guardar'))),
    ),
    { wide: true },
  );
}
