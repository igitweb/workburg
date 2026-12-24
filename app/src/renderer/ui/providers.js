// AI providers: which account each agent thinks with. Claude is built in; for
// ChatGPT and Gemini, Workburg installs the vendor's own agent (Codex, Gemini
// CLI) and runs its sign-in. The browser opens the vendor's page: Workburg never
// sees a password.
import { closeModal, h, openModal, toast } from './dom.js';
import { t } from '../i18n.js';

let providers = [];
let defaultProvider = 'claude';

// Called with every snapshot, so forms and the chat know the providers.
export function setProviderInfo(list, chosenDefault) {
  providers = list ?? providers;
  defaultProvider = chosenDefault ?? 'claude';
}

export const providerList = () => providers;
export const providerInfo = (id) => providers.find((p) => p.id === (id ?? 'claude')) ?? providers[0];
export const providerLabel = (id) => providerInfo(id)?.label ?? 'Claude';
export const currentDefaultProvider = () => defaultProvider;

// A "which AI" select for the agent forms.
export function providerField(current) {
  const select = h(
    'select',
    { class: 'mode-select', 'data-test': 'provider-select' },
    providers.map((p) => h('option', { value: p.id }, p.installed ? `${p.label} · ${p.company}` : t('{label} · {company} (falta instalar)', { label: p.label, company: p.company }))),
  );
  select.value = current ?? defaultProvider;
  return {
    element: h('label', { class: 'provider-field' }, h('span', { class: 'picker-title' }, t('Trabaja con')), select),
    get: () => select.value,
  };
}

let installHandler = null;
window.office.onProviderInstallEvent?.((event) => installHandler?.(event));

// onChange({ providers, defaultProvider }) runs after anything changes.
export function openProviders({ onChange, onClose, focus } = {}) {
  const status = {}; // id -> { checking, loggedIn, error, busy, progress }
  const root = h('div', { class: 'form providers', 'data-test': 'providers' });

  const refresh = async () => {
    providers = await window.office.listProviders();
    onChange?.({ providers, defaultProvider });
    draw();
  };
  const check = async (id) => {
    status[id] = { ...status[id], checking: true };
    draw();
    const result = await window.office.providerStatus({ id }).catch((error) => ({ loggedIn: false, error: error.message }));
    status[id] = { ...status[id], ...result, checking: false, checked: true };
    draw();
    return result;
  };
  const install = async (id) => {
    status[id] = { ...status[id], busy: 'install', progress: 0, error: null };
    installHandler = (event) => {
      if (event.id !== id) return;
      status[id] = { ...status[id], progress: event.percent, phase: event.phase };
      draw();
    };
    draw();
    try {
      await window.office.installProvider({ id });
      toast(t('Instalado. Ahora conecta tu cuenta.'));
    } catch (error) {
      status[id].error = error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    }
    installHandler = null;
    status[id].busy = null;
    await refresh();
  };
  const connect = async (id) => {
    status[id] = { ...status[id], busy: 'login', error: null };
    draw();
    const result = await window.office.providerLogin({ id });
    status[id].busy = null;
    if (result.ok) {
      const after = await check(id);
      if (after.loggedIn) toast(t('¡Listo! Tu cuenta de {provider} quedó conectada.', { provider: providerLabel(id) }));
    } else if (!result.cancelled) status[id].error = result.error || t('No se completó el inicio de sesión.');
    draw();
  };
  const makeDefault = async (id) => {
    const settings = await window.office.setSettings({ defaultProvider: id });
    defaultProvider = settings.defaultProvider;
    onChange?.({ providers, defaultProvider });
    draw();
  };

  const row = (p) => {
    const s = status[p.id] ?? {};
    const state = !p.installed
      ? t('⬇️ Falta instalar su agente')
      : s.checking
        ? t('⏳ Revisando la cuenta…')
        : s.busy === 'login'
          ? t('🌐 Se abrió tu navegador. Inicia sesión ahí y regresa.')
          : s.loggedIn
            ? s.email ? t('✅ Cuenta conectada ({email})', { email: s.email }) : t('✅ Cuenta conectada')
            : s.checked
              ? t('🔌 Sin cuenta conectada')
              : '';
    const actions = [];
    if (!p.installed && p.canInstall) {
      actions.push(
        s.busy === 'install'
          ? h('span', { class: 'muted', 'data-test': `provider-progress-${p.id}` }, s.phase === 'unpack' ? t('Desempacando…') : t('Descargando… {percent}%', { percent: s.progress ?? 0 }))
          : h('button', { class: 'pixel-btn small primary', type: 'button', 'data-test': `provider-install-${p.id}`, onclick: () => install(p.id) }, t('Instalar {agent}', { agent: p.agentName })),
      );
    }
    if (p.installed && !p.builtIn && !s.loggedIn && !s.checking) {
      actions.push(
        s.busy === 'login'
          ? h('button', { class: 'pixel-btn small', type: 'button', onclick: () => window.office.cancelProviderLogin() }, t('Cancelar'))
          : h('button', { class: 'pixel-btn small primary', type: 'button', 'data-test': `provider-login-${p.id}`, onclick: () => connect(p.id) }, t('Conectar cuenta')),
      );
      if (!s.busy && !s.checked) actions.push(h('button', { class: 'pixel-btn small', type: 'button', 'data-test': `provider-check-${p.id}`, onclick: () => check(p.id) }, t('Ya inicié sesión: revisar')));
    }
    if (p.installed) {
      actions.push(
        defaultProvider === p.id
          ? h('span', { class: 'chip', 'data-test': `provider-default-${p.id}` }, t('Para agentes nuevos'))
          : h('button', { class: 'pixel-btn small', type: 'button', 'data-test': `provider-make-default-${p.id}`, onclick: () => makeDefault(p.id) }, t('Usar para agentes nuevos')),
      );
    }
    return h(
      'div',
      { class: `provider-row${focus === p.id ? ' focus' : ''}`, 'data-test': `provider-${p.id}` },
      h('div', { class: 'provider-name' }, h('strong', {}, p.label), h('span', { class: 'muted' }, ` ${p.company} · ${p.agentName}`)),
      h('div', { class: 'muted' }, t('Usa {account}.', { account: p.account })),
      state ? h('div', { class: 'provider-state', 'data-test': `provider-state-${p.id}` }, state) : null,
      s.error ? h('p', { class: 'form-error', 'data-test': `provider-error-${p.id}` }, s.error) : null,
      h('div', { class: 'provider-actions' }, actions),
    );
  };

  function draw() {
    root.replaceChildren(
      h('h2', {}, t('🧠 Proveedores de IA')),
      h('p', {}, t('Cada agente de tu ciudad puede trabajar con una IA distinta. Tú usas tu propia cuenta de cada una: inicias sesión en la página oficial del proveedor y Workburg nunca ve tu contraseña.')),
      ...providers.map(row),
      h('p', { class: 'muted' }, t('Para cambiar la IA de un agente que ya existe, abre su chat y dale ✏️. Los permisos, los modos y las reglas son los de cada proveedor, tal cual.')),
      h('div', { class: 'form-actions' }, h('button', { class: 'pixel-btn', type: 'button', 'data-test': 'providers-close', onclick: () => (closeModal(), onClose?.()) }, t('Cerrar'))),
    );
  }
  draw();
  openModal(root, { wide: true, testId: 'providers-modal' });
  // Checking an ACP agent opens a conversation with it, so only the built-in one and the one asked for are checked up front.
  for (const p of providers) if (p.installed && (p.builtIn || p.id === focus)) check(p.id);
}
