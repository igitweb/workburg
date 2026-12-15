// End-to-end self-test through the real window (OFFICE_SELFTEST=1):
// onboarding → building → office → chat with a permission card → board →
// file cabinet → meeting room → building meeting → history → floors → city. Screenshots go to OFFICE_SELFTEST_SHOTS when set.
import fs from 'node:fs';
import path from 'node:path';

export async function runSelfTest({ window, getCity }) {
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
      await fill('[data-test=chat-input]', 'First add two tasks to your task list: "Write notes" and "Report back". Then create a file named notes.txt in the current directory containing exactly: hola desde Office. Use the Write tool. Mark the tasks completed, then stop.');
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
      // Forget the in-memory chat, as if Office had been closed, and reopen it.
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
