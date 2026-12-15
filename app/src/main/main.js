// Office main process: owns the city data, the agents and file access.
import { app, BrowserWindow, ipcMain, dialog, net, protocol, session, shell } from 'electron';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AgentManager } from './agents.js';
import { addAsset, assetPath, loadBoard, saveBoard } from './boards.js';
import { absolutePath, listFolder, previewFile } from './files.js';
import { isFolderTrusted, trustFolder } from './trust.js';
import { applyMapEdit, canPlaceBuilding, freePlots } from './cityMap.js';
import {
  createAssistant,
  createBuilding,
  createOffice,
  dataDir,
  loadCity,
  readCustomTheme,
  saveCity,
} from './store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let mainWindow;
let city = loadCity();

// office-asset://board/<key>/<file> serves whiteboard images;
// office-asset://folder/<key>/<path> serves files of that room's folder (screen viewer, board images).
protocol.registerSchemesAsPrivileged([{ scheme: 'office-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

const send = (channel, payload) => mainWindow?.webContents.send(channel, payload);

// The folder behind a room key: an office, a building (its meeting room) or the town hall (home).
function folderForKey(key) {
  if (key === 'hall') return os.homedir();
  for (const building of city.buildings) {
    if (building.id === key) return building.folder;
    const office = building.offices.find((o) => o.id === key);
    if (office) return office.folder;
  }
  throw new Error('Unknown room');
}

const agents = new AgentManager({ getCity: () => city, send, folderForKey });

function snapshot() {
  return { city, freePlots: freePlots(city), customTheme: readCustomTheme(), dataDir, homeDir: os.homedir(), platform: process.platform };
}

// Roots the file cabinet may open, resolved from ids so the window never sends raw paths.
function rootFor({ officeId, buildingId }) {
  for (const building of city.buildings) {
    if (buildingId && building.id === buildingId) return building.folder;
    const office = building.offices.find((o) => o.id === officeId);
    if (office) return office.folder;
  }
  throw new Error('Unknown folder');
}

const handlers = {
  'city:get': () => snapshot(),
  'assistant:create': (_e, data) => {
    createAssistant(city, data);
    saveCity(city);
    return snapshot();
  },
  'folder:choose': async (_e, { title, defaultPath } = {}) => {
    if (process.env.OFFICE_SELFTEST_FOLDER) return process.env.OFFICE_SELFTEST_FOLDER;
    const result = await dialog.showOpenDialog(mainWindow, {
      title,
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : result.filePaths[0];
  },
  'building:create': (_e, { name, folder, directorName, directorBody, tile }) => {
    if (tile) {
      const check = canPlaceBuilding(city, tile.x, tile.y);
      if (!check.ok) throw new Error(check.reason);
    }
    const plot = tile ?? freePlots(city)[0];
    if (!plot) throw new Error('No hay terrenos libres junto a una calle.');
    const building = createBuilding(city, { name, folder, tile: plot, directorName, directorBody });
    saveCity(city);
    return { snapshot: snapshot(), buildingId: building.id };
  },
  'office:create': (_e, { buildingId, ...data }) => {
    const office = createOffice(city, buildingId, data);
    saveCity(city);
    return { snapshot: snapshot(), officeId: office.id };
  },
  // Build mode: roads, decoration, moving buildings and the town hall.
  'map:edit': (_e, edit) => {
    const result = applyMapEdit(city, edit);
    if (result.ok) saveCity(city);
    return { ...result, snapshot: snapshot() };
  },
  'settings:set': (_e, settings) => {
    city.settings = { ...city.settings, ...settings };
    saveCity(city);
    return city.settings;
  },
  'trust:check': (_e, folder) => isFolderTrusted(folder),
  'trust:accept': (_e, folder) => {
    trustFolder(folder);
    return isFolderTrusted(folder);
  },
  'agent:send': (_e, { agentId, text }) => agents.sendMessage(agentId, text),
  'agent:mode': (_e, { agentId, mode }) => agents.setPermissionMode(agentId, mode),
  'agent:interrupt': (_e, { agentId }) => agents.interrupt(agentId),
  'agent:history': (_e, { agentId }) => agents.history(agentId),
  'agent:reset': (_e, { agentId }) => agents.resetConversation(agentId),
  'permission:answer': (_e, { id, result }) => agents.answerPermission(id, result),
  'tasks:set': (_e, { officeId, tasks }) => {
    city.tasks[officeId] = tasks;
    saveCity(city);
    return tasks;
  },
  'files:list': (_e, { scope, path: relativePath }) => listFolder(rootFor(scope), relativePath),
  'files:preview': (_e, { scope, path: relativePath }) => previewFile(rootFor(scope), relativePath),
  'files:open': (_e, { scope, path: relativePath }) => shell.openPath(absolutePath(rootFor(scope), relativePath)),
  // Whiteboards and the screen.
  'board:load': (_e, { key }) => loadBoard(key),
  'board:save': (_e, { key, board }) => saveBoard(key, board),
  'board:asset': (_e, { key, name, data }) => addAsset(key, { name, data }),
  'board:list-files': (_e, { key, path: relativePath }) => listFolder(folderForKey(key), relativePath),
  'screen:open-external': (_e, { url }) => /^https?:\/\//.test(url) && shell.openExternal(url),
};

for (const [channel, handler] of Object.entries(handlers)) ipcMain.handle(channel, handler);

app.whenReady().then(() => {
  const serveAsset = async (request) => {
    try {
      const url = new URL(request.url);
      const [key, ...rest] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const file = url.hostname === 'board' ? assetPath(key, rest.join('/')) : absolutePath(folderForKey(key), rest.join('/'));
      const response = await net.fetch(pathToFileURL(file).toString(), { headers: request.headers });
      // The app page (file://) reads these with fetch: allow it.
      const headers = new Headers(response.headers);
      headers.set('Access-Control-Allow-Origin', '*');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  };
  // The app window and the screen's browser (its own session) both read room files.
  protocol.handle('office-asset', serveAsset);
  session.fromPartition('persist:office-screen').protocol.handle('office-asset', serveAsset);
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#14162a',
    title: 'Office',
    webPreferences: {
      preload: path.join(here, '..', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // The self-test window may sit behind other windows: keep it painting.
      backgroundThrottling: !process.env.OFFICE_SELFTEST,
      // The screen's browser runs in a <webview> without Node access.
      webviewTag: true,
      plugins: true,
    },
  });
  mainWindow.loadFile(path.join(here, '..', '..', 'dist', 'index.html'));
  if (process.env.OFFICE_SELFTEST) {
    mainWindow.webContents.once('did-finish-load', async () => {
      const { runSelfTest } = await import('./selftest.js');
      await runSelfTest({ window: mainWindow, getCity: () => city });
      app.quit();
    });
  }
});

// The screen's <webview>: never Node, never a preload, popups open in the system browser.
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (_e, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    if (!/^(https?:|about:blank|office-asset:)/.test(params.src ?? '')) params.src = 'about:blank';
  });
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//.test(url)) contents.loadURL(url);
      return { action: 'deny' };
    });
  }
});

app.on('window-all-closed', () => {
  agents.closeAll();
  app.quit();
});
