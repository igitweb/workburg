// Electron main process: owns the agent session and bridges permission
// requests to the window, where the user answers them.
import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createAgentSession } from './agentSession.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pendingPermissions = new Map();
let mainWindow;
let session;
let workingDir = process.env.OFFICE_CWD || path.resolve(here, '..', 'sandbox');

function startSession(permissionMode = 'default') {
  session?.close();
  for (const [, resolve] of pendingPermissions) resolve({ behavior: 'deny', message: 'Session restarted.' });
  pendingPermissions.clear();

  session = createAgentSession({
    cwd: workingDir,
    permissionMode,
    claudePath: process.env.OFFICE_CLAUDE_PATH,
    onPermissionRequest: (request) =>
      new Promise((resolve) => {
        const id = randomUUID();
        pendingPermissions.set(id, resolve);
        mainWindow.webContents.send('permission-request', { id, ...request });
      }),
    onMessage: (message) => mainWindow?.webContents.send('agent-message', message),
  });
  mainWindow.webContents.send('session-started', { cwd: workingDir, permissionMode });
}

ipcMain.handle('send-message', (_event, text) => session.send(text));
ipcMain.handle('set-permission-mode', (_event, mode) => session.setPermissionMode(mode));
ipcMain.handle('interrupt', () => session.interrupt());
ipcMain.handle('restart-session', (_event, mode) => startSession(mode));
ipcMain.handle('choose-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths[0]) return null;
  workingDir = result.filePaths[0];
  startSession('default');
  return workingDir;
});
ipcMain.handle('answer-permission', (_event, { id, result }) => {
  const resolve = pendingPermissions.get(id);
  if (!resolve) return false;
  pendingPermissions.delete(id);
  resolve(result);
  return true;
});

app.whenReady().then(() => {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    backgroundColor: '#1b1d2b',
    title: 'Office · PoC permisos',
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(here, 'renderer', 'index.html'));
  mainWindow.webContents.once('did-finish-load', () => {
    startSession('default');
    if (process.env.OFFICE_SELFTEST) runSelfTest();
  });
});

// End-to-end check through the real window: types a prompt, clicks a button
// on the permission card and reports what the agent did. OFFICE_SELFTEST=allow|deny.
async function runSelfTest() {
  const choice = process.env.OFFICE_SELFTEST === 'deny' ? 'denyButton' : 'allowButton';
  const js = (code) => mainWindow.webContents.executeJavaScript(code);
  const waitFor = async (code, timeoutMs) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await js(code)) return true;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return false;
  };
  await js(`document.getElementById('promptInput').value = 'Create a file named selftest.txt in the current directory containing exactly: hola desde la ventana. Use the Write tool, then stop.';
            document.getElementById('composer').requestSubmit();`);
  const dialogShown = await waitFor(`!document.getElementById('permissionDialog').classList.contains('hidden')`, 120000);
  const toolText = dialogShown ? await js(`document.getElementById('permissionTool').textContent`) : null;
  if (dialogShown) await js(`document.getElementById('${choice}').click()`);
  const finished = await waitFor(`[...document.querySelectorAll('.entry.system')].some(e => e.textContent.startsWith('Turno terminado'))`, 120000);
  const entries = await js(`[...document.querySelectorAll('.entry')].map(e => e.className.replace('entry ', '') + ': ' + e.textContent.slice(0, 160))`);
  console.log(JSON.stringify({ dialogShown, toolText, clicked: choice, finished, entries }, null, 2));
  app.quit();
}

app.on('window-all-closed', () => {
  session?.close();
  app.quit();
});
