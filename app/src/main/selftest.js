// End-to-end self-test through the real window (OFFICE_SELFTEST=1):
// onboarding → building → office → chat with a permission card → board →
// file cabinet. Screenshots go to OFFICE_SELFTEST_SHOTS when set.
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
    await sleep(400);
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
    await step('city', async () => {
      await click('[data-test=crumb-city]');
      await waitFor(`window.__officeTest.state.view.type === 'city'`);
      await shot('10-city');
      await js(`window.__officeTest.tap('hall')`);
      await waitFor(`window.__officeTest.state.view.type === 'hall'`);
      await shot('11-hall');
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
        sessionSaved: office ? Boolean(city.sessions[office.agent.id]) : false,
        chatEntries,
        page: steps.some((s) => !s.ok) ? await js(`(document.querySelector('.fatal')?.textContent || document.body.innerText).slice(0, 1500)`).catch((e) => String(e)) : undefined,
      },
      null,
      2,
    ),
  );
}
