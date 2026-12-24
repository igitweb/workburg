// End-to-end self-test through the real window (OFFICE_SELFTEST=1):
// onboarding → building → office → chat with a permission card → board →
// file cabinet → meeting room → building meeting → history → floors → city. Screenshots go to OFFICE_SELFTEST_SHOTS when set.
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export async function runSelfTest({ window, getCity, agents }) {
  window.webContents.on('console-message', (event) => {
    if (event.level === 'error' || event.level === 'warning') console.log(`[renderer ${event.level}] ${event.message}`);
  });
  const js = (code) => window.webContents.executeJavaScript(code);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitFor = async (code, timeoutMs = 15000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await js(code).catch(() => false)) return true;
      await sleep(300);
    }
    throw new Error(`Timed out waiting for: ${code}`);
  };
  const click = (selector) => js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('missing ${selector}'); el.click(); return true; })()`);
  const fill = (selector, value) =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input')); return true; })()`);
  const shotsDir = process.env.OFFICE_SELFTEST_SHOTS;
  const shot = async (name) => {
    if (!shotsDir) return;
    window.webContents.invalidate();
    await sleep(500);
    fs.mkdirSync(shotsDir, { recursive: true });
    const image = await window.webContents.capturePage();
    fs.writeFileSync(path.join(shotsDir, `${name}.png`), image.toPNG());
  };
  const steps = [];
  const step = async (name, fn) => {
    try {
      await fn();
      steps.push({ name, ok: true });
    } catch (error) {
      steps.push({ name, ok: false, error: String(error.message ?? error) });
      throw error;
    }
  };

  // OFFICE_SELFTEST=smoke: the installed app on a clean machine (CI, no Claude
  // account). The window loads, onboarding shows and the bundled Claude Code
  // runs. Returns false on failure so the process exits with code 1.
  if (process.env.OFFICE_SELFTEST === 'smoke') {
    try {
      await waitFor('window.__officeReady === true', 60000);
      const onboarding = await js(`!!document.querySelector('[data-test=onboarding]')`);
      const auth = await js('window.office.claudeAuthStatus()');
      const info = await js('window.office.productInfo()');
      await shot('smoke');
      const ok = onboarding && typeof auth.loggedIn === 'boolean' && !auth.error;
      console.log(`SMOKE ${ok ? 'OK' : 'FAILED'}`, JSON.stringify({ onboarding, auth: { loggedIn: auth.loggedIn, error: auth.error ?? null }, version: info.version, platform: info.platform }));
      return ok;
    } catch (error) {
      console.log('SMOKE FAILED:', error.stack ?? error);
      return false;
    }
  }

  // OFFICE_SELFTEST=login: onboarding with Claude signed out. Run with
  // CLAUDE_CONFIG_DIR set to an empty folder and BROWSER=/usr/bin/true, so the
  // real session and the real browser are never touched.
  if (process.env.OFFICE_SELFTEST === 'login') {
    try {
      await waitFor('window.__officeReady === true');
      const result = {};
      await click('[data-test=onboarding-start]');
      if (process.env.OFFICE_SELFTEST_SIGNED_IN) {
        // Signed in already: the connect step must not show up.
        await waitFor(`!!document.querySelector('[data-test=assistant-name]')`, 20000);
        console.log('LOGIN', JSON.stringify({ skipped: true, connectShown: await js(`!!document.querySelector('[data-test=claude-connect]')`) }));
        return;
      }
      await waitFor(`!!document.querySelector('[data-test=claude-login]')`);
      await shot('l-1-connect');
      await click('[data-test=claude-login]');
      await waitFor(`!!document.querySelector('[data-test=claude-reopen]')`, 20000);
      await shot('l-2-waiting');
      result.waiting = await js(`!!document.querySelector('[data-test=claude-waiting]')`);
      await fill('[data-test=claude-code]', 'codigo-falso');
      await click('[data-test=claude-code-send]');
      // A wrong code: Claude Code says so and keeps waiting; the screen shows it.
      await waitFor(`!!document.querySelector('[data-test=claude-message]')`, 30000);
      result.message = await js(`document.querySelector('[data-test=claude-message]').textContent`);
      await shot('l-3-after-bad-code');
      await click('[data-test=claude-cancel]');
      result.backToChoose = await js(`!!document.querySelector('[data-test=claude-login]')`);
      console.log('LOGIN', JSON.stringify(result));
    } catch (error) {
      console.log('LOGIN TEST FAILED:', error.stack ?? error);
    }
    return;
  }

  // OFFICE_SELFTEST=general: a general meeting from the town hall with two
  // buildings (run on the city a full test left, with OFFICE_SELFTEST_FOLDER).
  // Each building's office must create its own file.
  if (process.env.OFFICE_SELFTEST === 'general') {
    try {
      await waitFor('window.__officeReady === true');
      const t = 'window.__officeTest';
      const first = getCity().buildings[0];
      const folderA = first.offices[0].folder;
      const folderB = path.join(folderA, 'taller');
      fs.mkdirSync(folderB, { recursive: true });
      for (const file of [path.join(folderA, 'general-a.txt'), path.join(folderB, 'general-b.txt')]) fs.rmSync(file, { force: true });
      await js(`window.office.trustFolder(${JSON.stringify(folderB)})`);
      if (!getCity().buildings.find((b) => b.name === 'Taller')) {
        await js(`window.office.createBuilding({ name: 'Taller', folder: ${JSON.stringify(folderB)}, model: 'factory', color: '#3d85c6', directorName: 'Tere' })`);
        const taller = getCity().buildings.find((b) => b.name === 'Taller');
        await js(`window.office.createOffice({ buildingId: ${JSON.stringify(taller.id)}, name: 'Bodega', folder: ${JSON.stringify(folderB)}, agentName: 'Beto', body: ${t}.state.snapshot.city.assistant.body })`);
      }
      await js(`${t}.refresh()`);
      await js(`${t}.navigate({ type: 'hall' })`);
      await click('[data-test=convene]');
      await waitFor(`!!document.querySelector('[data-test=junta-goal]')`);
      await fill('[data-test=junta-goal]', 'Dos encargos, uno por edificio: que la oficina Prueba (edificio ${first.name}) cree el archivo general-a.txt con el texto exacto: uno. Y que la oficina Bodega (edificio Taller) cree el archivo general-b.txt con el texto exacto: dos. Nada más.');
      await click('[data-test=junta-submit]');
      await waitFor(`${t}.chats.status('mayor') === 'permission'`, 240000);
      await js(`${t}.navigate({ type: 'city' })`);
      await js(`${t}.approveAll()`);
      await waitFor(`${t}.messengers() > 0`, 30000);
      await sleep(800);
      await shot('g-1-city-messengers');
      const ids = () => getCity().buildings.flatMap((b) => [b.director.id, ...b.offices.map((o) => o.agent.id)]).concat('mayor');
      const start = Date.now();
      let done = false;
      while (Date.now() - start < 600000) {
        await js(`${t}.approveAll()`);
        const files = fs.existsSync(path.join(folderA, 'general-a.txt')) && fs.existsSync(path.join(folderB, 'general-b.txt'));
        const idle = await js(`${JSON.stringify(ids())}.every((id) => ${t}.chats.status(id) === null)`);
        if (files && idle) {
          done = true;
          break;
        }
        await sleep(1500);
      }
      await js(`${t}.navigate({ type: 'hall' })`);
      await js(`${t}.tap('board')`);
      await sleep(800);
      await shot('g-2-hall-board');
      await js(`${t}.openChat('mayor')`);
      await sleep(800);
      await shot('g-3-mayor-summary');
      const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : null);
      console.log('GENERAL', JSON.stringify({ done, a: read(path.join(folderA, 'general-a.txt')), b: read(path.join(folderB, 'general-b.txt')), seconds: Math.round((Date.now() - start) / 1000) }));
    } catch (error) {
      console.log('GENERAL TEST FAILED:', error.stack ?? error);
    }
    return;
  }

  // OFFICE_SELFTEST=ping: one short message to the mayor, to check that the
  // installed app can start Claude Code (the binary unpacked next to app.asar).
  if (process.env.OFFICE_SELFTEST === 'ping') {
    try {
      await waitFor('window.__officeReady === true');
      const t = 'window.__officeTest';
      await js(`${t}.openChat('mayor')`);
      await waitFor(`!!document.querySelector('.chat-input textarea, textarea')`);
      await js(`(() => { const area = document.querySelector('.chat-panel textarea, textarea'); area.value = 'Responde solo con la palabra: pong'; area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
      await waitFor(`[...document.querySelectorAll('.chat-entry.assistant')].some((e) => /pong/i.test(e.textContent))`, 120000);
      await shot('ping');
      console.log('PING OK', JSON.stringify({ packaged: process.resourcesPath.includes('.app'), resources: process.resourcesPath }));
    } catch (error) {
      console.log('PING FAILED:', error.stack ?? error);
    }
    return;
  }

  // OFFICE_SELFTEST=update: updates from the feed in OFFICE_UPDATE_URL by clicking
  // the button. The new version inherits this mode where the system allows it,
  // finds nothing newer and leaves its number in OFFICE_HOME/updated.txt.
  // OFFICE_SELFTEST_UPDATE=look only opens the dialog (for the unsigned Mac app).
  if (process.env.OFFICE_SELFTEST === 'update') {
    try {
      await waitFor('window.__officeReady === true', 60000);
      const found = await js('window.office.checkForUpdates()');
      if (found.phase === 'idle') {
        fs.mkdirSync(process.env.OFFICE_HOME, { recursive: true });
        fs.writeFileSync(path.join(process.env.OFFICE_HOME, 'updated.txt'), app.getVersion());
        console.log('UPDATE: running', app.getVersion(), 'and nothing newer');
        return true;
      }
      await waitFor(`!!document.querySelector('[data-test=update-button]')`);
      await click('[data-test=update-button]');
      await waitFor(`!!document.querySelector('[data-test=update-dialog]')`);
      await shot('update-1');
      console.log('UPDATE: found', JSON.stringify(found));
      if (process.env.OFFICE_SELFTEST_UPDATE === 'look') return found.phase === 'available';
      await click('[data-test=update-now]');
      // With no agents working it installs and quits on its own.
      const deadline = Date.now() + 180000;
      while (Date.now() < deadline) {
        const now = await js('window.office.updateStatus()');
        if (now.error) throw new Error(now.error);
        await sleep(500);
      }
      throw new Error('Workburg did not quit to install the update');
    } catch (error) {
      console.log('UPDATE FAILED:', error.stack ?? error);
      return false;
    }
  }

  // OFFICE_SELFTEST=settings: the three keep-awake options and, with a Claude
  // account and OFFICE_SELFTEST_REMOTE=1, Remote Control for the city's agents
  // (it opens and closes real conversations on that account). With an API key it
  // checks that Remote Control is not offered.
  if (process.env.OFFICE_SELFTEST === 'settings') {
    try {
      const { isKeepingAwake } = await import('./keepAwake.js');
      await waitFor('window.__officeReady === true', 60000);
      const result = {};
      await click('[data-test=settings-button]');
      await waitFor(`!!document.querySelector('[data-test=settings]')`);
      const pick = async (mode) => {
        await click(`[data-test=awake-${mode}]`);
        await sleep(300);
        return isKeepingAwake();
      };
      result.off = await pick('off');
      result.always = await pick('always');
      if (process.env.OFFICE_SELFTEST_HOLD) await sleep(Number(process.env.OFFICE_SELFTEST_HOLD));
      result.workingIdle = await pick('working');
      agents.setWorking('test', true);
      result.workingBusy = isKeepingAwake();
      agents.setWorking('test', false);
      result.workingDone = isKeepingAwake();
      result.offAgain = await pick('off');
      const { remoteAvailable } = await js('window.office.getSettings()');
      result.remoteAvailable = remoteAvailable;
      result.remoteOffered = await js(`!!document.querySelector('[data-test=remote-control]')`);
      await shot('s-1-settings');
      if (JSON.stringify([result.off, result.always, result.workingIdle, result.workingBusy, result.workingDone, result.offAgain]) !== '[false,true,false,true,false,false]') throw new Error(`keep awake: ${JSON.stringify(result)}`);
      if (result.remoteAvailable !== result.remoteOffered) throw new Error(`remote offered: ${JSON.stringify(result)}`);
      if (process.env.OFFICE_SELFTEST_REMOTE) {
        const states = () => js(`[...document.querySelectorAll('[data-test=remote-list] li')].map((li) => li.dataset.state)`);
        await click('[data-test=remote-control]');
        await waitFor(`(() => { const l = [...document.querySelectorAll('[data-test=remote-list] li')]; return l.length > 1 && l.every((li) => li.dataset.state !== 'connecting'); })()`, 50000);
        await sleep(1000);
        result.remote = await states();
        await shot('s-2-remote');
        await click('[data-test=remote-control]');
        await sleep(1500);
        result.remoteAfterOff = agents.remoteStatus().length;
        if (!result.remote.includes('connected') || result.remoteAfterOff) throw new Error(`remote: ${JSON.stringify(result)}`);
      }
      // What arrives from another device: a message, and a card answered there.
      await js(`document.querySelector('.modal-backdrop .form-actions .primary').click()`);
      const agentId = getCity().buildings[0].offices[0].agent.id;
      const chatStatus = () => js(`window.__officeTest.chats.status(${JSON.stringify(agentId)})`);
      await js(`window.__officeTest.openChat(${JSON.stringify(agentId)}); true`);
      await waitFor(`!!document.querySelector('[data-test=chat-log]')`);
      agents.handleMessage(agentId, null, { type: 'office_remote_user', text: 'Hola desde el celular' });
      agents.send('permission-request', { id: 'test-card', agentId, toolName: 'Bash', input: { command: 'ls' } });
      await waitFor(`!!document.querySelector('[data-test=permission-card]')`);
      result.waiting = await chatStatus();
      agents.send('permission-cancelled', { id: 'test-card', agentId });
      await waitFor(`!!document.querySelector('[data-test=permission-card].resolved')`);
      result.afterCard = await chatStatus();
      result.remoteText = await js(`[...document.querySelectorAll('.chat-entry.user')].some((e) => e.textContent.includes('Hola desde el celular'))`);
      await shot('s-3-remote-chat');
      agents.handleMessage(agentId, null, { type: 'result', subtype: 'success' });
      await sleep(300);
      result.finished = await chatStatus();
      if (result.waiting !== 'permission' || result.afterCard !== 'working' || !result.remoteText || result.finished !== null) throw new Error(`from another device: ${JSON.stringify(result)}`);
      console.log('SETTINGS OK', JSON.stringify(result));
      return true;
    } catch (error) {
      console.log('SETTINGS TEST FAILED:', error.stack ?? error);
      return false;
    }
  }

  // OFFICE_SELFTEST=claude-update: updates Claude Code from OFFICE_CLAUDE_REGISTRY
  // (the real npm registry, or a local one that serves a bad package). With
  // OFFICE_SELFTEST_EXPECT=keep the update must fail and the bundled one stay.
  if (process.env.OFFICE_SELFTEST === 'claude-update') {
    try {
      const { activeClaude, bundledClaude } = await import('./claudeBinary.js');
      const { claudeCodeStatus, updateClaudeCode } = await import('./claudeUpdates.js');
      await waitFor('window.__officeReady === true', 60000);
      await click('[data-test=settings-button]');
      await waitFor(`!!document.querySelector('[data-test=claude-version]')`);
      const phases = new Set();
      const watch = setInterval(() => phases.add(claudeCodeStatus().phase), 20);
      await updateClaudeCode();
      clearInterval(watch);
      const active = activeClaude();
      const updated = active.path !== bundledClaude().path;
      const result = { phases: [...phases], bundled: bundledClaude().cliVersion, active: active.cliVersion, path: active.path, status: claudeCodeStatus() };
      await sleep(500);
      await shot('claude-update');
      const expectKeep = process.env.OFFICE_SELFTEST_EXPECT === 'keep';
      // Right after updating the SDK there may be nothing newer: not a failure.
      const upToDate = !updated && result.status.checked && !result.status.error;
      if (expectKeep ? updated : !updated && !upToDate) throw new Error(JSON.stringify(result));
      // Whatever it ended up with must run.
      const auth = await js('window.office.claudeAuthStatus()');
      if (auth.error) throw new Error(auth.error);
      if (updated) {
        result.models = (await js('window.office.listModels()')).length;
        // Turned off: back to the one Workburg ships. On again: the downloaded one, with no new download.
        await js('window.office.changeSettings({ claudeUpdates: false })');
        result.off = activeClaude().cliVersion;
        await js('window.office.changeSettings({ claudeUpdates: true })');
        await updateClaudeCode();
        result.on = activeClaude().cliVersion;
        if (result.off !== result.bundled || result.on !== result.active) throw new Error(JSON.stringify(result));
      }
      console.log('CLAUDE UPDATE OK', JSON.stringify(result));
      return true;
    } catch (error) {
      console.log('CLAUDE UPDATE FAILED:', error.stack ?? error);
      return false;
    }
  }

  // OFFICE_SELFTEST=model: picks a model for the mayor, asks a real agent for one
  // word to see which model answers, then gives another model to everyone.
  if (process.env.OFFICE_SELFTEST === 'model') {
    try {
      await waitFor('window.__officeReady === true');
      if (!getCity().assistant) {
        // An empty OFFICE_HOME: a mayor and a building are enough.
        const body = JSON.stringify({ skin: '#c68642', hair: '#111111', hairStyle: 'short', shirt: '#2a9d8f', pants: '#264653', shoes: '#222222' });
        await js(`window.office.createAssistant({ name: 'Ada', body: ${body} })`);
        await js(`window.office.createBuilding({ name: 'Prueba', folder: ${JSON.stringify(process.env.OFFICE_HOME)} })`);
        await js('window.__officeReady = false; location.reload(); true');
        await sleep(1000);
        await waitFor('window.__officeReady === true');
      }
      const pick = (value) => js(`(() => { const s = document.querySelector('[data-test=model-select]'); s.value = '${value}'; s.dispatchEvent(new Event('change')); })()`);
      const usedModels = [];
      await js(`window.__models = []; window.office.onAgentMessage(({ message }) => message.type === 'assistant' && message.message?.model && window.__models.push(message.message.model)); true`);
      const ask = async (count) => {
        await fill('[data-test=chat-input]', 'Responde solo con la palabra: pong');
        await click('[data-test=chat-send]');
        await waitFor(`window.__models.length >= ${count}`, 120000);
        usedModels.push(await js('window.__models.at(-1)'));
        await waitFor(`window.__officeTest.chats.status('mayor') === null`, 60000);
      };
      await js(`window.__officeTest.openChat('mayor')`);
      await waitFor(`document.querySelectorAll('[data-test=model-select] option').length > 2`, 60000);
      getCity().buildings[0].director.model = 'opus'; // must be cleared by "use for all"
      await pick('haiku');
      await waitFor(`!document.querySelector('[data-test=model-select]').disabled`);
      await ask(1);
      await shot('model-1');
      // Change it in the running conversation, for everyone.
      await pick('sonnet');
      await waitFor(`!document.querySelector('[data-test=model-select]').disabled`);
      await click('[data-test=model-all]');
      await waitFor(`!document.querySelector('[data-test=model-select]').disabled`);
      await ask(2);
      await shot('model-2');
      const saved = getCity();
      const result = { usedModels, defaultModel: saved.settings.defaultModel, mayor: saved.assistant.model ?? null, director: saved.buildings[0].director.model ?? null };
      if (!/haiku/.test(usedModels[0]) || !/sonnet/.test(usedModels[1]) || result.defaultModel !== 'sonnet' || result.mayor || result.director) throw new Error(JSON.stringify(result));
      console.log('MODEL OK', JSON.stringify(result));
      return true;
    } catch (error) {
      console.log('MODEL FAILED:', error.stack ?? error);
      return false;
    }
  }

  // OFFICE_SELFTEST=providers: an agent that is not Claude, end to end, with no
  // account and no network. Run with OFFICE_FAKE_PROVIDER=test/fakeAcpAgent.mjs,
  // an empty OFFICE_HOME, OFFICE_FAKE_HOME, OFFICE_SELFTEST_FOLDER and an empty
  // CLAUDE_CONFIG_DIR (folder trust is written there). Returns false on failure.
  if (process.env.OFFICE_SELFTEST === 'providers') {
    const t = 'window.__officeTest';
    const result = {};
    const idle = () => waitFor(`${t}.chats.status(${t}.state.panel.agentId) === null`, 30000);
    const lastAssistant = () => js(`[...document.querySelectorAll('.chat-entry.assistant')].at(-1)?.textContent ?? ''`);
    const say = async (text) => {
      await fill('[data-test=chat-input]', text);
      await click('[data-test=chat-send]');
    };
    try {
      await step('app ready', () => waitFor('window.__officeReady === true', 60000));
      await step('providers screen: sign in and make it the default', async () => {
        await click('[data-test=onboarding-other]');
        await waitFor(`!!document.querySelector('[data-test=provider-fake]')`);
        result.listed = await js(`[...document.querySelectorAll('.provider-row')].map((row) => row.dataset.test)`);
        await click('[data-test=provider-check-fake]');
        await waitFor(`document.querySelector('[data-test=provider-state-fake]')?.textContent.includes('Sin cuenta')`, 30000);
        await shot('p-1-providers');
        await click('[data-test=provider-login-fake]');
        await waitFor(`document.querySelector('[data-test=provider-state-fake]')?.textContent.includes('Cuenta conectada')`, 30000);
        await click('[data-test=provider-make-default-fake]');
        await waitFor(`!!document.querySelector('[data-test=provider-default-fake]')`);
        await shot('p-2-connected');
        await click('[data-test=providers-close]');
      });
      await step('onboarding, building and office on that provider', async () => {
        await waitFor(`!!document.querySelector('[data-test=assistant-name]')`);
        await fill('[data-test=assistant-name]', 'Ada');
        await click('[data-test=onboarding-next]');
        await waitFor(`!!document.querySelector('[data-test=catalog-robin]')`);
        await click('[data-test=onboarding-next]');
        await waitFor(`!!document.querySelector('.rpg-dialog')`);
        await click('[data-test=onboarding-next]');
        await waitFor(`!!document.querySelector('[data-test=building-name]')`);
        result.formDefault = await js(`document.querySelector('[data-test=provider-select]').value`);
        await fill('[data-test=building-name]', 'Taller');
        await click('[data-test=choose-folder]');
        await waitFor(`document.querySelector('[data-test=folder-path]').textContent.length > 20`);
        await click('[data-test=submit]');
        await waitFor(`${t}.state.view.type === 'building'`);
        if (!(await js(`${t}.tap('add-office')`))) throw new Error('add-office not found');
        await waitFor(`!!document.querySelector('[data-test=office-name]')`);
        await fill('[data-test=office-name]', 'Prueba');
        await fill('[data-test=agent-name]', 'Bit');
        await click('[data-test=choose-folder]');
        await waitFor(`document.querySelector('[data-test=folder-path]').textContent.length > 20`);
        await click('[data-test=submit]');
        await waitFor(`${t}.state.view.type === 'office'`);
        const city = getCity();
        result.agentProviders = { mayor: city.assistant.provider, director: city.buildings[0].director.provider, office: city.buildings[0].offices[0].agent.provider };
        if (Object.values(result.agentProviders).some((p) => p !== 'fake')) throw new Error(`providers not saved: ${JSON.stringify(result.agentProviders)}`);
      });
      const office = () => getCity().buildings[0].offices[0];
      const file = () => path.join(office().folder, 'fake-provider.txt');
      await step('chat: permission card from the agent, own tools without a card', async () => {
        fs.rmSync(file(), { force: true });
        await js(`${t}.tap('agent')`);
        await waitFor(`!!document.querySelector('[data-test=trust-yes]') || !!document.querySelector('[data-test=chat-input]')`);
        if (await js(`!!document.querySelector('[data-test=trust-yes]')`)) await click('[data-test=trust-yes]');
        await waitFor(`!!document.querySelector('[data-test=chat-input]') && !document.querySelector('[data-test=chat-input]').disabled`);
        await say('Crea el archivo de prueba.');
        await waitFor(`!!document.querySelector('[data-test=permission-card]:not(.resolved)')`, 30000);
        result.card = await js(`document.querySelector('[data-test=permission-card]').innerText.slice(0, 300)`);
        result.cardHasAlways = await js(`!!document.querySelector('[data-test=permission-always]')`);
        await shot('p-3-permission');
        if (fs.existsSync(file())) throw new Error('the file was written before the permission was given');
        await click('[data-test=permission-card]:not(.resolved) [data-test=permission-allow]');
        await idle();
        result.firstTurn = await lastAssistant();
        result.cards = await js(`document.querySelectorAll('[data-test=permission-card]').length`);
        result.fileContent = fs.readFileSync(file(), 'utf8');
        result.tasks = getCity().tasks[office().id].map((task) => `${task.text}:${task.status}`);
        result.sessionSaved = Boolean(getCity().sessions[office().agent.id]);
        if (!result.firstTurn.includes('archivo=creado') || !result.firstTurn.includes('instrucciones=sí')) throw new Error(`unexpected first turn: ${result.firstTurn}`);
        if (!result.firstTurn.includes('pizarra=[Added')) throw new Error(`whiteboard tool did not run: ${result.firstTurn}`);
        if (result.cards !== 1) throw new Error(`expected 1 permission card, got ${result.cards}`);
        if (result.tasks.length !== 2 || result.tasks.some((task) => !task.endsWith(':completed'))) throw new Error(`plan did not become post-its: ${result.tasks}`);
        await shot('p-4-done');
      });
      await step('deny keeps the file out', async () => {
        fs.rmSync(file(), { force: true });
        await say('Otra vez.');
        await waitFor(`!!document.querySelector('[data-test=permission-card]:not(.resolved)')`, 30000);
        await click('[data-test=permission-card]:not(.resolved) [data-test=permission-deny]');
        await click('[data-test=permission-card]:not(.resolved) [data-test=permission-deny]');
        await idle();
        result.deniedTurn = await lastAssistant();
        if (fs.existsSync(file()) || !result.deniedTurn.includes('archivo=negado')) throw new Error(`deny did not hold: ${result.deniedTurn}`);
      });
      await step("the agent's own modes", async () => {
        result.modes = await js(`[...document.querySelector('[data-test=mode-select]').options].map((o) => o.value + '=' + o.textContent)`);
        await js(`(() => { const select = document.querySelector('[data-test=mode-select]'); select.value = 'auto'; select.dispatchEvent(new Event('change')); })()`);
        await waitFor(`[...document.querySelectorAll('.chat-entry.system')].some((e) => e.textContent.includes('Modo: Automático'))`);
        await say('Ahora sin preguntar.');
        await sleep(1500);
        await idle();
        result.autoTurn = await lastAssistant();
        result.cardsAfterAuto = await js(`document.querySelectorAll('[data-test=permission-card]').length`);
        if (result.cardsAfterAuto !== 2 || !result.autoTurn.includes('archivo=creado')) throw new Error(`auto mode still asked: ${result.autoTurn}`);
      });
      await step('conversation resumed after a restart', async () => {
        const agentId = office().agent.id;
        agents.closeAll();
        await sleep(1000);
        await js(`${t}.chats.chats.delete(${JSON.stringify(agentId)})`);
        await js(`${t}.openChat(${JSON.stringify(agentId)})`);
        await waitFor(`[...document.querySelectorAll('.chat-entry')].some((e) => e.textContent.includes('Conversación retomada'))`, 15000);
        result.restored = await js(`document.querySelectorAll('.chat-entry.assistant').length`);
        await say('¿Sigues ahí?');
        await waitFor(`!!document.querySelector('[data-test=permission-card]:not(.resolved)')`, 30000);
        await click('[data-test=permission-card]:not(.resolved) [data-test=permission-allow]');
        await idle();
        result.resumedTurn = await lastAssistant();
        result.replayShown = await js(`document.body.innerText.includes('REPLAY')`);
        if (!result.resumedTurn.includes('turno=4') || !result.resumedTurn.includes('instrucciones=no') || result.replayShown) throw new Error(`resume failed: ${result.resumedTurn}`);
      });
      await step('signed out: the chat offers to connect', async () => {
        fs.rmSync(path.join(process.env.OFFICE_FAKE_HOME, 'fake-auth'), { force: true });
        await js(`window.office.resetConversation({ agentId: ${JSON.stringify(office().agent.id)} })`);
        await sleep(500);
        await say('Hola de nuevo.');
        await waitFor(`!!document.querySelector('[data-test=connect-card]')`, 30000);
        result.connectCard = await js(`document.querySelector('[data-test=connect-card]').innerText.slice(0, 200)`);
        await shot('p-5-connect-card');
        await click('[data-test=connect-open]');
        await waitFor(`!!document.querySelector('[data-test=provider-fake].focus')`);
        await click('[data-test=providers-close]');
      });
      await step('switching an agent to Claude starts a new conversation', async () => {
        await click('[data-test=edit-agent]');
        await waitFor(`!!document.querySelector('[data-test=edit-agent-save]')`);
        await js(`(document.querySelector('[data-test=provider-select]').value = 'claude')`);
        await click('[data-test=edit-agent-save]');
        await waitFor(`${t}.state.snapshot.city.buildings[0].offices[0].agent.provider === 'claude'`);
        result.afterSwitch = { provider: office().agent.provider, session: getCity().sessions[office().agent.id] ?? null, modes: await js(`[...document.querySelector('[data-test=mode-select]').options].map((o) => o.value)`) };
        if (result.afterSwitch.session || !result.afterSwitch.modes.includes('acceptEdits')) throw new Error(`switch failed: ${JSON.stringify(result.afterSwitch)}`);
      });
      console.log('PROVIDERS OK', JSON.stringify({ steps: steps.map((s) => s.name), ...result }, null, 2));
      return true;
    } catch (error) {
      await shot('p-error').catch(() => {});
      console.log('PROVIDERS FAILED:', error.stack ?? error, JSON.stringify({ steps, ...result }, null, 2));
      return false;
    }
  }

  // OFFICE_SELFTEST=product: no agents. Park life and the suggestions button.
  if (process.env.OFFICE_SELFTEST === 'product') {
    try {
      await waitFor('window.__officeReady === true');
      const t = 'window.__officeTest';
      const result = {};
      // Parks: make sure there is a park, then send the free agents out.
      await js(`window.office.editMap({ op: 'decor', type: 'park', x: 6, y: 6 })`).catch(() => {});
      await js(`${t}.refresh()`);
      await js(`${t}.navigate({ type: 'city' })`);
      await js(`${t}.rushToPark()`);
      await sleep(2500);
      await shot('p-1-walking');
      await sleep(7000);
      result.walkers = await js(`${t}.parkWalkers()`);
      await shot('p-2-park');
      // Suggestions.
      await click('[data-test=feedback]');
      await waitFor(`!!document.querySelector('[data-test=feedback-title]')`);
      await click('[data-test=feedback-bug]');
      await fill('[data-test=feedback-title]', 'El zoom salta en el trackpad');
      await fill('[data-test=feedback-body]', 'Cuando pellizco muy rápido, el zoom brinca dos niveles.');
      await shot('p-3-feedback');
      const sent = await js(`window.office.sendFeedback({ kind: 'bug', title: 'El zoom salta en el trackpad', body: 'Cuando pellizco muy rápido, el zoom brinca dos niveles.', includeSystem: true })`);
      result.feedbackUrl = decodeURIComponent(sent.url).slice(0, 160);
      await js(`document.querySelector('.modal-backdrop .form-actions .pixel-btn:not(.primary)').click()`);
      // Language: switch to English from the top bar (saves and reloads), then back.
      const pickLanguage = async (id) => {
        await js(`window.__officeReady = false; const s = document.querySelector('[data-test=language]'); s.value = '${id}'; s.dispatchEvent(new Event('change'));`);
        await sleep(500);
        await waitFor('window.__officeReady === true');
        return js(`({ lang: document.documentElement.lang, build: document.querySelector('[data-test=build-mode]')?.textContent })`);
      };
      result.english = await pickLanguage('en');
      await shot('p-4-english');
      result.savedLanguage = JSON.parse(fs.readFileSync(path.join(process.env.OFFICE_HOME, 'preferences.json'), 'utf8')).language;
      result.spanish = await pickLanguage('es');
      if (result.english.lang !== 'en' || !/Build/.test(result.english.build) || result.savedLanguage !== 'en' || result.spanish.lang !== 'es') throw new Error(`language switch: ${JSON.stringify(result)}`);
      console.log(JSON.stringify(result));
    } catch (error) {
      console.log('PRODUCT TEST FAILED:', error.stack ?? error);
    }
    return;
  }

  // OFFICE_SELFTEST=catalog: no agents. Building models, decoration, character
  // accessories and decorate mode on an existing city (OFFICE_HOME).
  if (process.env.OFFICE_SELFTEST === 'catalog') {
    try {
      await waitFor('window.__officeReady === true');
      const t = 'window.__officeTest';
      const c = getCity();
      const folder = c.buildings[0].folder;
      // One building of each model.
      const models = ['tower', 'lowrise', 'house', 'factory', 'cafe', 'studio'];
      const colors = ['#e07a5f', '#3d85c6', '#81b29a', '#9b5de5', '#f2a541', '#2ec4b6'];
      for (let i = 0; i < models.length; i++) {
        const existing = getCity().buildings[i];
        if (existing) await js(`window.office.updateBuilding({ buildingId: ${JSON.stringify(existing.id)}, model: '${models[i]}', color: '${colors[i]}' })`);
        else await js(`window.office.createBuilding({ name: 'Modelo ${models[i]}', folder: ${JSON.stringify(folder)}, model: '${models[i]}', color: '${colors[i]}', directorName: 'Dir' })`);
      }
      const decor = [['pine', 2, 2], ['bush', 3, 2], ['lamp', 7, 3], ['statue', 7, 7], ['pond', 2, 8], ['parking', 8, 2]];
      for (const [type, x, y] of decor) await js(`window.office.editMap({ op: 'decor', type: '${type}', x: ${x}, y: ${y} })`);
      // Character accessories on the mayor and the first office agent.
      const office = getCity().buildings[0].offices[0];
      await js(`window.office.updateAgent({ agentId: 'mayor', body: { skin: '#c68642', hair: '#111111', hairStyle: 'curly', shirt: '#ef476f', pants: '#264653', shoes: '#ffffff', glasses: 'round', facialHair: 'beard', extra: 'tie' } })`);
      await js(`window.office.updateAgent({ agentId: ${JSON.stringify(office.agent.id)}, name: 'Bit', body: { skin: '#ffdbac', hair: '#e07a5f', hairStyle: 'ponytail', shirt: '#2ec4b6', pants: '#1d3557', shoes: '#c1121f', glasses: 'sun', facialHair: 'none', extra: 'headphones' } })`);
      await js(`${t}.refresh()`);
      await js(`${t}.navigate({ type: 'city' })`);
      await shot('c-1-city-models');
      // Building editor and character editor forms.
      await js(`${t}.navigate({ type: 'building', buildingId: ${JSON.stringify(getCity().buildings[0].id)} })`);
      await click('[data-test=edit-building]');
      await waitFor(`!!document.querySelector('[data-test=model-factory]')`);
      await shot('c-2-building-editor');
      await js(`document.querySelector('.modal-backdrop .form-actions .pixel-btn:not(.primary)').click()`);
      await js(`${t}.navigate({ type: 'office', officeId: ${JSON.stringify(office.id)} })`);
      await js(`${t}.openChat(${JSON.stringify(office.agent.id)})`);
      await waitFor(`!!document.querySelector('[data-test=edit-agent]')`);
      await click('[data-test=edit-agent]');
      await waitFor(`!!document.querySelector('[data-test=picker-glasses]')`);
      await shot('c-3-agent-editor');
      await js(`document.querySelector('.modal-backdrop .form-actions .pixel-btn:not(.primary)').click()`);
      // Decorate mode: add a sofa and a plant, move the bookshelf, color the floor and walls.
      await js(`${t}.navigate({ type: 'office', officeId: ${JSON.stringify(office.id)} })`);
      await click('[data-test=decorate]');
      await waitFor(`!!document.querySelector('[data-test=decobar]')`);
      await js(`(() => {
        const d = ${t}.decorator;
        d.pick('sofa'); d.down({ x: 1.2, y: 4.6 }); d.up();
        d.pick('bigPlant'); d.down({ x: 5.3, y: 5.3 }); d.up();
        d.pick('tv'); d.down({ x: 0.6, y: 2.6 }); d.up();
        d.pick(null);
        const shelf = d.layout.items.find((i) => i.type === 'bookshelf');
        d.down({ x: shelf.x, y: shelf.y }); d.move({ x: 1.8, y: 0.5 }); d.up();
        d.setColor('floorColor', '#6b8f71');
        d.setColor('wallColor', '#f4a261');
        d.down({ x: 1.2, y: 4.6 });
        return d.layout.items.length;
      })()`);
      await sleep(400);
      await shot('c-4-decorating');
      await click('[data-test=deco-done]');
      await sleep(400);
      await shot('c-5-decorated');
      const saved = getCity().rooms?.[office.id];
      await js(`${t}.navigate({ type: 'hall' })`);
      await shot('c-6-hall-mayor');
      // Sprite pack: export a template, "repaint" one piece, load it.
      await js(`${t}.navigate({ type: 'city' })`);
      const exported = await js(`(async () => {
        const sprites = await ${t}.exportTemplate();
        const result = await window.office.exportPack({ name: 'Prueba Pack', base: 'cozy', sprites });
        return { id: result.id, count: sprites.length };
      })()`);
      const packDir = path.join(process.env.OFFICE_HOME, 'custom', 'skins', exported.id);
      // Stand-in for an artist's work: the tower becomes the fountain drawing, scaled up.
      const { nativeImage } = await import('electron');
      const fountain = nativeImage.createFromPath(path.join(packDir, 'decor.fountain.png'));
      const size = fountain.getSize();
      fs.writeFileSync(path.join(packDir, 'building.tower.png'), fountain.resize({ width: size.width * 2, height: size.height * 2, quality: 'good' }).toPNG());
      const manifest = JSON.parse(fs.readFileSync(path.join(packDir, 'skin.json'), 'utf8'));
      const a = manifest.sprites['decor.fountain'].anchor;
      manifest.sprites['building.tower'].anchor = [a[0] * 2, a[1] * 2];
      fs.writeFileSync(path.join(packDir, 'skin.json'), JSON.stringify(manifest, null, 2));
      const packList = await js(`${t}.reloadPacks()`);
      const loaded = await js(`${t}.usePack(${JSON.stringify(exported.id)})`);
      await shot('c-7-city-with-pack');
      console.log(JSON.stringify({ exported, packList, loaded, files: fs.readdirSync(packDir).length }));
      console.log(JSON.stringify({ models: getCity().buildings.map((b) => b.model), decor: getCity().map.decor.length, roomItems: saved?.items.length, floor: saved?.floorColor, wall: saved?.wallColor, bit: getCity().buildings[0].offices[0].agent.body.extra }));
    } catch (error) {
      console.log('CATALOG TEST FAILED:', error.stack ?? error);
    }
    return;
  }

  // OFFICE_SELFTEST=boards: no agents. Whiteboard and screen on an existing city (OFFICE_HOME).
  if (process.env.OFFICE_SELFTEST === 'boards') {
    try {
      await boardsTest();
    } catch (error) {
      console.log('BOARDS TEST FAILED:', error.stack ?? error);
    }
    return;
  }
  async function boardsTest() {
    await waitFor('window.__officeReady === true');
    const c = getCity();
    const office = c.buildings[0].offices[0];
    const t = 'window.__officeTest';
    const folder = office.folder;
    fs.writeFileSync(path.join(folder, 'slides.md'), '# Plan de lanzamiento\n\nUna presentación de **prueba** hecha en Markdown.\n\n---\n\n## Pasos\n\n1. Diseñar la landing\n2. Conectar pagos\n3. Lanzar la campaña\n\n> Las diapositivas se separan con ---\n\n---\n\n## Gracias\n\n![captura](captura.png)\n');
    fs.writeFileSync(path.join(folder, 'demo.html'), '<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;background:#fef3c7;padding:40px"><h1>Sitio de prueba</h1><p>Servido dentro de la pantalla de Workburg.</p></body>');
    fs.writeFileSync(path.join(folder, 'captura.png'), (await window.webContents.capturePage()).resize({ width: 480 }).toPNG());
    await js(`${t}.applySkin('cozy')`);
    await js(`${t}.navigate({ type: 'office', officeId: ${JSON.stringify(office.id)} })`);
    await shot('p4-1-office');
    await js(`${t}.tap('whiteboard')`);
    await waitFor(`!!document.querySelector('[data-test=whiteboard]')`);
    await js(`(async () => {
      const wb = ${t}.whiteboard();
      wb.board.items = [];
      const frame = wb.add({ type: 'frame', x: 0, y: 0, w: 640, h: 360, color: '#3d85c6', text: 'Ideas para la landing' });
      const a = wb.add({ type: 'note', x: 30, y: 40, w: 180, h: 110, color: '#fde68a', text: 'Hero con video corto' });
      const b = wb.add({ type: 'note', x: 260, y: 40, w: 180, h: 110, color: '#bbf7d0', text: 'Precios: 3 planes' });
      const box = wb.add({ type: 'rect', x: 30, y: 210, w: 200, h: 100, color: '#bfdbfe', text: 'Formulario de contacto' });
      const circle = wb.add({ type: 'ellipse', x: 470, y: 60, w: 140, h: 100, color: '#fecaca', text: '¿Dark mode?' });
      wb.add({ type: 'arrow', x: 0, y: 0, w: 0, h: 0, from: a.id, to: b.id, text: 'luego', color: '#1f2937' });
      wb.add({ type: 'arrow', x: 0, y: 0, w: 0, h: 0, from: b.id, to: box.id, text: '', color: '#e07a5f' });
      wb.add({ type: 'sketch', x: 300, y: 220, w: 160, h: 90, color: '#7c3aed', points: [[0,80],[30,20],[60,70],[90,10],[120,60],[150,30]] });
      wb.add({ type: 'link', x: 700, y: 40, w: 260, h: 56, url: 'https://www.clonify.com/en/studio', text: 'Referencia: Clonify Studio', color: '#ffffff' });
      wb.add({ type: 'file', x: 700, y: 120, w: 220, h: 52, path: 'slides.md', color: '#ffffff' });
      wb.add({ type: 'image', x: 700, y: 200, w: 260, h: 160, path: 'captura.png', text: 'captura' });
      wb.add({ type: 'text', x: 0, y: -80, w: 500, h: 40, color: '#1f2937', text: 'Lanzamiento de la landing' });
      wb.selected.clear();
      wb.fitView();
      wb.render();
      wb.flushSave();
      return wb.board.items.length;
    })()`);
    await sleep(700);
    await shot('p4-2-whiteboard');
    // Undo, delete and redo through the keyboard.
    const count = await js(`${t}.whiteboard().board.items.length`);
    await js(`(() => { const wb = ${t}.whiteboard(); wb.selected = new Set([wb.board.items.find(i => i.type === 'ellipse').id]); wb.render(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' })); return wb.board.items.length; })()`);
    const afterDelete = await js(`${t}.whiteboard().board.items.length`);
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true }))`);
    const afterUndo = await js(`${t}.whiteboard().board.items.length`);
    await js(`${t}.whiteboard().toggleSend()`);
    await fill('[data-test=wb-send-text]', 'Arma la landing con lo del marco Ideas');
    await shot('p4-3-whiteboard-send');
    await js(`${t}.whiteboard().toggleSend()`);
    await js(`${t}.whiteboard().flushSave()`);
    await sleep(300);
    const saved = JSON.parse(fs.readFileSync(path.join(process.env.OFFICE_HOME, 'boards', `${office.id}.json`), 'utf8'));
    console.log('step: close whiteboard');
    await click('[data-test=wb-close]');
    console.log('step: screen', await js(`${t}.labels()`));
    // Screen: viewer with the slides, the browser with a local page, the terminal.
    await js(`${t}.tap('screen')`);
    await waitFor(`!!document.querySelector('[data-test=screen]')`);
    await js(`void ${t}.openRoomScreen({ path: 'slides.md' })`);
    await waitFor(`!!document.querySelector('.scr-slide h1')`);
    await shot('p4-4-screen-slides');
    await click('[data-test=screen-slide-next]');
    await click('[data-test=screen-slide-next]');
    await sleep(500);
    await shot('p4-5-screen-slide3');
    await js(`void ${t}.openRoomScreen({ path: 'captura.png' })`);
    await shot('p4-6-screen-image');
    await js(`void ${t}.openRoomScreen({ url: 'office-asset://folder/${office.id}/demo.html' })`);
    await sleep(1500);
    await shot('p4-7-screen-browser');
    // A PDF in the viewer and a real local server in the browser.
    fs.writeFileSync(path.join(folder, 'documento.pdf'), await window.webContents.printToPDF({}));
    await js(`void ${t}.openRoomScreen({ path: 'documento.pdf' })`);
    await sleep(2500);
    await shot('p4-7b-screen-pdf');
    const http = await import('node:http');
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><body style="font-family:sans-serif;background:#dcfce7;padding:40px"><h1>Servidor local</h1><p>Respondiendo desde localhost.</p></body>');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await js(`void ${t}.openRoomScreen({ url: 'http://localhost:${port}/' })`);
    await sleep(2500);
    const served = await js(`new Promise((resolve) => { const v = document.querySelector('[data-test=screen-webview]'); v.executeJavaScript('document.body.innerText').then(resolve, () => resolve('')); })`);
    await shot('p4-7c-screen-localhost');
    server.close();
    console.log('localhost page text:', JSON.stringify(served));
    const agentId = office.agent.id;
    await js(`(() => {
      ${t}.trackTerminal('${agentId}', { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test', description: 'Corre las pruebas' } }] } });
      ${t}.trackTerminal('${agentId}', { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'PASS  src/app.test.js\\n  ✓ suma (3 ms)\\n\\nTests: 1 passed, 1 total' }] } });
      ${t}.trackTerminal('${agentId}', { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'ls -la' } }] } });
      ${t}.screen().setTab('terminal');
    })()`);
    await shot('p4-8-screen-terminal');
    await click('[data-test=screen-close]');
    await js(`${t}.navigate({ type: 'meeting', buildingId: ${JSON.stringify(c.buildings[0].id)} })`);
    await shot('p4-9-meeting');
    await js(`${t}.navigate({ type: 'hall' })`);
    await shot('p4-10-hall');
    console.log(JSON.stringify({ count, afterDelete, afterUndo, savedItems: saved.items.length, labels: await js(`${t}.labels()`) }));
  }

  // OFFICE_SELFTEST=scenes: no agents. Screenshots of an existing city (OFFICE_HOME)
  // in every skin, plus a pass through build mode.
  if (process.env.OFFICE_SELFTEST === 'scenes') {
    await waitFor('window.__officeReady === true');
    const c = getCity();
    const building = c.buildings[0];
    const office = building.offices[0];
    const t = 'window.__officeTest';
    for (const skinId of ['cozy', 'soft', 'retro', 'sticker']) {
      await js(`${t}.applySkin('${skinId}')`);
      await js(`${t}.navigate({ type: 'city' })`);
      await shot(`skin-${skinId}-1-city`);
      await js(`${t}.navigate({ type: 'building', buildingId: ${JSON.stringify(building.id)} })`);
      await shot(`skin-${skinId}-2-building`);
      await js(`${t}.navigate({ type: 'office', officeId: ${JSON.stringify(office.id)} })`);
      await shot(`skin-${skinId}-3-office`);
      await js(`${t}.navigate({ type: 'meeting', buildingId: ${JSON.stringify(building.id)} })`);
      await shot(`skin-${skinId}-4-meeting`);
      await js(`${t}.navigate({ type: 'hall' })`);
      await shot(`skin-${skinId}-5-hall`);
    }
    await js(`${t}.applySkin('cozy')`);
    await js(`${t}.navigate({ type: 'city' })`);
    await js(`${t}.enterBuildMode('road')`);
    await js(`${t}.paintRoad([{x:11,y:4},{x:12,y:4},{x:13,y:4},{x:13,y:5},{x:13,y:6},{x:13,y:7}])`);
    await js(`${t}.builder.setTool('fountain')`);
    await js(`${t}.buildAt(12, 5)`);
    await js(`${t}.builder.setTool('flowers')`);
    await js(`${t}.buildAt(12, 3)`);
    await js(`${t}.builder.setTool('park')`);
    await js(`${t}.buildAt(14, 5)`);
    await js(`${t}.builder.setTool('move')`);
    await js(`${t}.buildAt(${building.tile.x}, ${building.tile.y})`);
    await js(`${t}.buildAt(12, 7)`);
    await js(`${t}.builder.setTool('building')`);
    await shot('build-1-mode');
    const after = getCity();
    console.log(JSON.stringify({ roads: after.map.roads.length, decor: after.map.decor.slice(-3), buildingTile: after.buildings[0].tile, skin: after.settings.skin }));
    await js(`document.querySelector('[data-test=build-done]').click()`);
    await js(`${t}.walkToFirstBuilding()`);
    await sleep(1500);
    await shot('build-2-messenger');
    return;
  }

  try {
    await step('app ready', () => waitFor('window.__officeReady === true'));
    await shot('01-welcome');
    await step('onboarding', async () => {
      await click('[data-test=onboarding-start]');
      // Starting checks the Claude session first, which takes a moment.
      await waitFor(`!!document.querySelector('[data-test=assistant-name]')`, 30000);
      await fill('[data-test=assistant-name]', 'Ada');
      await click('[data-test=onboarding-next]');
      await waitFor(`!!document.querySelector('[data-test=catalog-robin]')`);
      await click('[data-test=catalog-robin]');
      await shot('02-character');
      await click('[data-test=onboarding-next]');
      await waitFor(`!!document.querySelector('.rpg-dialog')`);
      await shot('03-intro');
      await click('[data-test=onboarding-next]');
      await waitFor(`!!document.querySelector('[data-test=building-name]')`);
    });
    await step('build building', async () => {
      await fill('[data-test=building-name]', 'IGITWEB');
      await click('[data-test=choose-folder]');
      await waitFor(`document.querySelector('[data-test=folder-path]').textContent.includes('/')`);
      await click('[data-test=submit]');
      await waitFor(`window.__officeTest.state.view.type === 'building'`);
      await shot('04-building');
    });
    await step('rent office', async () => {
      if (!(await js(`window.__officeTest.tap('add-office')`))) throw new Error('add-office not found');
      await waitFor(`!!document.querySelector('[data-test=office-name]')`);
      await fill('[data-test=office-name]', 'Prueba');
      await fill('[data-test=agent-name]', 'Bit');
      await click('[data-test=choose-folder]');
      await waitFor(`document.querySelector('[data-test=folder-path]').textContent.includes('/')`);
      await click('[data-test=submit]');
      await waitFor(`window.__officeTest.state.view.type === 'office'`);
      await shot('05-office');
    });
    await step('chat with permission card', async () => {
      await js(`window.__officeTest.tap('agent')`);
      await waitFor(`!!document.querySelector('[data-test=chat-input]') && !document.querySelector('[data-test=chat-input]').disabled`);
      await fill('[data-test=chat-input]', 'First add two tasks to your task list: "Write notes" and "Report back". Then create a file named notes.txt in the current directory containing exactly: hola desde Workburg. Use the Write tool. Mark the tasks completed, then stop.');
      await click('[data-test=chat-send]');
      await waitFor(`!!document.querySelector('[data-test=permission-card]:not(.resolved)')`, 180000);
      await shot('06-permission-card');
      await click('[data-test=permission-card]:not(.resolved) [data-test=permission-allow]');
      // Approve any further requests until the turn ends.
      const start = Date.now();
      while (Date.now() - start < 180000) {
        const status = await js(`window.__officeTest.chats.status(window.__officeTest.state.panel.agentId)`);
        if (status === 'permission') {
          await click('[data-test=permission-card]:not(.resolved) [data-test=permission-allow]').catch(() => {});
        } else if (status === null) break;
        await sleep(500);
      }
      await shot('07-chat-done');
    });
    await step('question card', async () => {
      await fill('[data-test=chat-input]', 'Ask me whether I prefer red or blue using your multiple-choice question tool, then tell me what I picked in one short sentence.');
      await click('[data-test=chat-send]');
      await waitFor(`!!document.querySelector('[data-test=question-card]:not(.resolved)')`, 180000);
      await shot('07b-question-card');
      await click('[data-test=question-card]:not(.resolved) [data-test=question-option]');
      await click('[data-test=question-card]:not(.resolved) [data-test=question-submit]');
      await waitFor(`window.__officeTest.chats.status(window.__officeTest.state.panel.agentId) === null`, 180000);
    });
    await step('board', async () => {
      await js(`window.__officeTest.tap('board')`);
      await waitFor(`!!document.querySelector('.board')`);
      await shot('08-board');
    });
    await step('file cabinet', async () => {
      await js(`window.__officeTest.tap('cabinet')`);
      await waitFor(`document.querySelectorAll('[data-test=file-row]').length > 0`);
      await js(`[...document.querySelectorAll('[data-test=file-row]')].find(r => r.textContent.includes('notes.txt'))?.click()`);
      await waitFor(`!!document.querySelector('[data-test=file-preview]')`);
      await shot('09-preview');
      await js(`document.querySelector('[data-test=file-preview] .pixel-btn.primary').click()`);
    });
    await step('meeting room', async () => {
      const buildingId = await js(`window.__officeTest.state.snapshot.city.buildings[0].id`);
      await js(`window.__officeTest.navigate({ type: 'building', buildingId: ${JSON.stringify(buildingId)} })`);
      if (!(await js(`window.__officeTest.tap('meeting')`))) throw new Error('meeting room not found');
      await waitFor(`window.__officeTest.state.view.type === 'meeting'`);
      await shot('12-meeting');
    });
    await step('building meeting (junta)', async () => {
      await click('[data-test=convene]');
      await waitFor(`!!document.querySelector('[data-test=junta-goal]')`);
      await shot('13-junta-form');
      await fill('[data-test=junta-goal]', 'Que la oficina Prueba cree el archivo junta.txt con el texto exacto: hecho por la junta. Nada más.');
      await click('[data-test=junta-submit]');
      const directorId = await js(`window.__officeTest.state.snapshot.city.buildings[0].director.id`);
      await waitFor(`window.__officeTest.chats.status(${JSON.stringify(directorId)}) === 'permission'`, 240000);
      await shot('14-assign-card');
      // Approve the assignment from the building floor, to watch the messenger walk
      // from the meeting room to the office.
      await js(`window.__officeTest.navigate({ type: 'building', buildingId: window.__officeTest.state.snapshot.city.buildings[0].id })`);
      await js(`window.__officeTest.approveAll()`);
      await waitFor(`window.__officeTest.messengers() > 0`, 20000);
      await sleep(500);
      await shot('15-building-messenger');
      const officeId = await js(`window.__officeTest.state.snapshot.city.buildings[0].offices[0].id`);
      const officeAgentId = await js(`window.__officeTest.state.snapshot.city.buildings[0].offices[0].agent.id`);
      const start = Date.now();
      while (Date.now() - start < 420000) {
        await js(`window.__officeTest.approveAll()`);
        const done = await js(`(() => {
          const t = window.__officeTest;
          const tasks = t.state.snapshot.city.tasks[${JSON.stringify(officeId)}] || [];
          const junta = tasks.find((x) => x.source === 'junta');
          return !!junta && junta.status === 'completed' && t.chats.status(${JSON.stringify(directorId)}) === null && t.chats.status(${JSON.stringify(officeAgentId)}) === null;
        })()`);
        if (done) break;
        await sleep(1000);
      }
      const folder = getCity().buildings[0].offices[0].folder;
      if (!fs.existsSync(path.join(folder, 'junta.txt'))) throw new Error('junta.txt was not created');
      await js(`window.__officeTest.navigate({ type: 'meeting', buildingId: ${JSON.stringify(getCity().buildings[0].id)} })`);
      await js(`window.__officeTest.tap('board')`);
      await waitFor(`!!document.querySelector('.board')`);
      await shot('16-meeting-board');
      await js(`window.__officeTest.openChat(${JSON.stringify(directorId)})`);
      await waitFor(`!!document.querySelector('[data-test=chat-log]')`);
      await shot('17-director-report');
    });
    await step('history after restart', async () => {
      const officeAgentId = await js(`window.__officeTest.state.snapshot.city.buildings[0].offices[0].agent.id`);
      // Forget the in-memory chat, as if Workburg had been closed, and reopen it.
      await js(`window.__officeTest.chats.chats.delete(${JSON.stringify(officeAgentId)})`);
      await js(`window.__officeTest.openChat(${JSON.stringify(officeAgentId)})`);
      await waitFor(`[...document.querySelectorAll('.chat-entry')].some((e) => e.textContent.includes('Conversación retomada'))`, 15000);
      const restored = await js(`document.querySelectorAll('.chat-entry.assistant').length`);
      if (!restored) throw new Error('no assistant messages restored');
      await shot('18-history');
    });
    await step('floors', async () => {
      const building = getCity().buildings[0];
      for (let i = 2; i <= 5; i++) {
        await js(`window.office.createOffice({ buildingId: ${JSON.stringify(building.id)}, name: 'Extra ${i}', folder: ${JSON.stringify(building.offices[0].folder)}, agentName: 'Agente ${i}', body: window.__officeTest.state.snapshot.city.assistant.body })`);
      }
      await js(`window.__officeTest.refresh()`);
      await js(`window.__officeTest.navigate({ type: 'building', buildingId: ${JSON.stringify(building.id)} })`);
      await shot('19-floor-1-full');
      await click('[data-test=floor-up]');
      await waitFor(`window.__officeTest.labels().includes('add-office')`);
      await shot('20-floor-2');
    });
    await step('city', async () => {
      await click('[data-test=crumb-city]');
      await waitFor(`window.__officeTest.state.view.type === 'city'`);
      await shot('10-city');
      // Visual check of a messenger leaving the town hall (a general meeting would send one).
      if (!(await js(`window.__officeTest.walkToFirstBuilding()`))) throw new Error('messenger did not start');
      await sleep(1200);
      await shot('10b-city-messenger');
      await js(`window.__officeTest.tap('hall')`);
      await waitFor(`window.__officeTest.state.view.type === 'hall'`);
      await shot('11-hall');
    });
    await step('build mode', async () => {
      const t = 'window.__officeTest';
      await click('[data-test=crumb-city]');
      await click('[data-test=build-mode]');
      await waitFor(`!!document.querySelector('[data-test=buildbar]')`);
      const before = getCity().map.roads.length;
      await js(`${t}.paintRoad([{x:11,y:6},{x:12,y:6},{x:13,y:6}])`);
      if (getCity().map.roads.length !== before + 3) throw new Error('roads were not added');
      await click('[data-test=tool-fountain]');
      await js(`${t}.buildAt(12, 7)`);
      if (!getCity().map.decor.some((d) => d.type === 'fountain' && d.x === 12 && d.y === 7)) throw new Error('fountain missing');
      // A second building on a chosen plot, through the real form.
      await click('[data-test=tool-building]');
      await js(`${t}.buildAt(12, 5)`);
      await waitFor(`!!document.querySelector('[data-test=building-name]')`);
      await fill('[data-test=building-name]', 'Laboratorio');
      await click('[data-test=choose-folder]');
      await waitFor(`document.querySelector('[data-test=folder-path]').textContent.includes('/')`);
      await click('[data-test=submit]');
      await waitFor(`window.__officeTest.state.view.type === 'building'`);
      const lab = getCity().buildings.find((b) => b.name === 'Laboratorio');
      if (!lab || lab.tile.x !== 12 || lab.tile.y !== 5) throw new Error('building not on the chosen plot');
      await click('[data-test=crumb-city]');
      await click('[data-test=build-mode]');
      await click('[data-test=tool-move]');
      await js(`${t}.buildAt(12, 5)`);
      await js(`${t}.buildAt(13, 7)`);
      const moved = getCity().buildings.find((b) => b.name === 'Laboratorio');
      if (moved.tile.x !== 13 || moved.tile.y !== 7) throw new Error('building did not move');
      await shot('21-build-mode');
      await click('[data-test=build-done]');
    });
    await step('skins', async () => {
      for (const id of ['soft', 'retro', 'sticker', 'cozy']) {
        await js(`(() => { const s = document.querySelector('[data-test=skin-select]'); s.value = '${id}'; s.dispatchEvent(new Event('change')); })()`);
        await sleep(300);
        await shot(`22-skin-${id}`);
      }
      if (getCity().settings.skin !== 'cozy') throw new Error('skin was not saved');
    });
    await step('whiteboard and screen with the agent', async () => {
      const t = 'window.__officeTest';
      const office = getCity().buildings[0].offices[0];
      const agentId = office.agent.id;
      fs.writeFileSync(path.join(office.folder, 'slides.md'), '# Plan\n\nPrimera diapositiva.\n\n---\n\n## Segunda\n\n- uno\n- dos\n');
      await js(`${t}.navigate({ type: 'office', officeId: ${JSON.stringify(office.id)} })`);
      await js(`${t}.tap('whiteboard')`);
      await waitFor(`!!document.querySelector('[data-test=whiteboard]')`);
      await js(`(() => {
        const wb = ${t}.whiteboard();
        const frame = wb.add({ type: 'frame', x: 0, y: 0, w: 520, h: 220, color: '#3d85c6', text: 'Menú del café' });
        const a = wb.add({ type: 'note', x: 30, y: 40, w: 180, h: 110, color: '#fde68a', text: 'Café americano 35' });
        const b = wb.add({ type: 'note', x: 280, y: 40, w: 180, h: 110, color: '#bbf7d0', text: 'Pan dulce 20' });
        wb.add({ type: 'arrow', x: 0, y: 0, w: 0, h: 0, from: a.id, to: b.id, text: 'combo', color: '#1f2937' });
        wb.flushSave();
        return true;
      })()`);
      await click('[data-test=wb-send]');
      await fill('[data-test=wb-send-text]', 'Quiero un archivo menu.md con lo que hay en la pizarra.');
      await click('[data-test=wb-send-go]');
      await waitFor(`${t}.state.panel?.type === 'chat'`);
      const settle = async () => {
        const start = Date.now();
        await sleep(1500);
        while (Date.now() - start < 240000) {
          const status = await js(`${t}.chats.status(${JSON.stringify(agentId)})`);
          if (status === 'permission') await js(`${t}.approveAll()`);
          else if (status === null) return;
          await sleep(700);
        }
        throw new Error('agent did not finish');
      };
      await settle();
      const restated = await js(`[...document.querySelectorAll('.chat-entry')].map(e => e.textContent).join(' ')`);
      if (!/americano|pan dulce|combo/i.test(restated)) throw new Error('the agent did not restate the whiteboard');
      if (fs.existsSync(path.join(office.folder, 'menu.md'))) throw new Error('the agent started before confirmation');
      await shot('23-whiteboard-restated');
      await fill('[data-test=chat-input]', 'Todavía no hagas el archivo. Solo agrega a la pizarra, con add_to_whiteboard, una nota que diga exactamente "Visto por Bit" junto a la primera nota, y luego muestra slides.md en la pantalla con show_on_screen.');
      await click('[data-test=chat-send]');
      await settle();
      const board = JSON.parse(fs.readFileSync(path.join(process.env.OFFICE_HOME, 'boards', `${office.id}.json`), 'utf8'));
      if (!board.items.some((i) => i.author === office.agent.name && /visto por bit/i.test(i.text ?? ''))) throw new Error('agent note missing on the whiteboard');
      await waitFor(`!!document.querySelector('[data-test=screen] .scr-slide')`, 10000);
      await shot('24-screen-from-agent');
      await click('[data-test=screen-close]');
      await js(`${t}.tap('whiteboard')`);
      await waitFor(`!!document.querySelector('[data-test=whiteboard]')`);
      await js(`${t}.whiteboard().fitView()`);
      await shot('25-whiteboard-agent-note');
      await click('[data-test=wb-close]');
    });
  } catch {}

  const city = getCity();
  const office = city.buildings[0]?.offices[0];
  const chatEntries = await js(`[...document.querySelectorAll('.chat-entry, .card')].map(e => e.className + ': ' + e.textContent.slice(0, 120))`).catch(() => []);
  console.log(
    JSON.stringify(
      {
        steps,
        assistant: city.assistant?.name,
        buildings: city.buildings.map((b) => b.name),
        offices: city.buildings.flatMap((b) => b.offices.map((o) => o.name)),
        tasks: office ? city.tasks[office.id] : null,
        directorTasks: city.buildings[0] ? city.tasks[city.buildings[0].id] : null,
        sessionSaved: office ? Boolean(city.sessions[office.agent.id]) : false,
        chatEntries,
        page: steps.some((s) => !s.ok) ? await js(`(document.querySelector('.fatal')?.textContent || document.body.innerText).slice(0, 1500)`).catch((e) => String(e)) : undefined,
      },
      null,
      2,
    ),
  );
}
