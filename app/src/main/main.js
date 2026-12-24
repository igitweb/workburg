// Workburg main process: owns the city data, the agents and file access.
import { app, BrowserWindow, ipcMain, dialog, net, protocol, session, shell } from 'electron';
import { currentLanguage, setLanguage, t } from './i18n.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AgentManager } from './agents.js';
import { addAsset, assetPath, loadBoard, saveBoard } from './boards.js';
import { listPacks, packFile, writePack } from './packs.js';
import { PRODUCT, feedbackUrl, systemInfo } from './product.js';
import { applyKeepAwake, keepAwakeMode, setAgentsWorking, setKeepAwakeMode } from './keepAwake.js';
import { readPreferences, savePreferences } from './preferences.js';
import { checkForUpdates, downloadUpdate, installUpdate, startUpdateChecks, updateStatus } from './updates.js';
import { claudeCodeStatus, startClaudeUpdates, updateClaudeCode } from './claudeUpdates.js';
import { authStatus, cancelLogin, sendLoginCode, startLogin } from './claudeCli.js';
import { cancelProviderLogin, providerSignedIn, startProviderLogin } from './acpSession.js';
import { PROVIDERS, installProvider, isProvider, listProviders, resolveLaunch } from './providers.js';
import { absolutePath, listFolder, previewFile } from './files.js';
import { isFolderTrusted, trustFolder } from './trust.js';
import { applyMapEdit, canPlaceBuilding, freePlots } from './cityMap.js';
import {
  createAssistant,
  createBuilding,
  createOffice,
  dataDir,
  findAgent,
  loadCity,
  readCustomTheme,
  saveCity,
  updateBuilding,
} from './store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let mainWindow;
let city = loadCity();

// office-asset://board/<key>/<file> serves whiteboard images;
// office-asset://folder/<key>/<path> serves files of that room's folder (screen viewer, board images).
protocol.registerSchemesAsPrivileged([{ scheme: 'office-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

const send = (channel, payload) => mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.send(channel, payload);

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

const agents = new AgentManager({
  getCity: () => city,
  send,
  folderForKey,
  onWorkingChange: setAgentsWorking,
  onRemoteChange: () => localSettings().then((settings) => send('preferences-changed', settings)),
});

// Remote Control needs a Claude account: Anthropic does not offer it with API keys.
let remoteAvailable = null;
async function canUseRemote({ refresh = false } = {}) {
  if (remoteAvailable === null || refresh) remoteAvailable = (await authStatus()).claudeAccount === true;
  return remoteAvailable;
}

// Settings of this computer (⚙️): they live in preferences.json, not in the city.
async function localSettings(options) {
  return { keepAwake: keepAwakeMode(), remoteAvailable: await canUseRemote(options), remoteControl: readPreferences().remoteControl === true, remoteAgents: agents.remoteStatus(), claudeCode: claudeCodeStatus() };
}

function snapshot() {
  return { city, freePlots: freePlots(city), customTheme: readCustomTheme(), dataDir, homeDir: os.homedir(), platform: process.platform, providers: listProviders() };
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
    createAssistant(city, { ...data, provider: isProvider(data.provider) ? data.provider : undefined });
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
  'building:update': (_e, { buildingId, ...data }) => {
    updateBuilding(city, buildingId, data);
    saveCity(city);
    return snapshot();
  },
  'building:create': (_e, { name, folder, directorName, directorBody, tile, model, color, provider }) => {
    if (tile) {
      const check = canPlaceBuilding(city, tile.x, tile.y);
      if (!check.ok) throw new Error(t(check.reason));
    }
    const plot = tile ?? freePlots(city)[0];
    if (!plot) throw new Error(t('No hay terrenos libres junto a una calle.'));
    const building = createBuilding(city, { name, folder, tile: plot, directorName, directorBody, model, color, provider: isProvider(provider) ? provider : undefined });
    saveCity(city);
    return { snapshot: snapshot(), buildingId: building.id };
  },
  'office:create': (_e, { buildingId, ...data }) => {
    const office = createOffice(city, buildingId, { ...data, provider: isProvider(data.provider) ? data.provider : undefined });
    saveCity(city);
    return { snapshot: snapshot(), officeId: office.id };
  },
  // Build mode: roads, decoration, moving buildings and the town hall.
  'map:edit': (_e, edit) => {
    const result = applyMapEdit(city, edit);
    if (result.ok) saveCity(city);
    // cityMap.js is shared with the renderer, so its reasons are translated here.
    return { ...result, ...(result.reason ? { reason: t(result.reason) } : {}), snapshot: snapshot() };
  },
  // A room's furniture layout and colors (decorate mode).
  'room:set': (_e, { key, layout }) => {
    folderForKey(key);
    city.rooms ??= {};
    city.rooms[key] = {
      floorColor: /^#[0-9a-f]{6}$/i.test(layout?.floorColor ?? '') ? layout.floorColor : null,
      wallColor: /^#[0-9a-f]{6}$/i.test(layout?.wallColor ?? '') ? layout.wallColor : null,
      items: (layout?.items ?? []).slice(0, 80).map((i) => ({ id: String(i.id), type: String(i.type), x: Number(i.x), y: Number(i.y), ...(i.type === 'rug' ? { w: Number(i.w ?? 2.4), d: Number(i.d ?? 2) } : {}) })),
    };
    saveCity(city);
    return city.rooms[key];
  },
  // Sprite packs.
  'packs:list': () => listPacks(),
  'packs:export': (_e, data) => {
    const result = writePack(data);
    if (!process.env.OFFICE_SELFTEST) shell.openPath(result.dir);
    return { ...result, packs: listPacks() };
  },
  'packs:open-folder': () => {
    fs.mkdirSync(path.join(dataDir, 'custom', 'skins'), { recursive: true });
    return shell.openPath(path.join(dataDir, 'custom', 'skins'));
  },
  'settings:set': (_e, settings) => {
    if (settings.defaultProvider !== undefined && !isProvider(settings.defaultProvider)) throw new Error('Unknown provider');
    city.settings = { ...city.settings, ...settings };
    saveCity(city);
    return city.settings;
  },
  // Edit an agent's name and look (the mayor, a director or an office agent).
  'agent:update': (_e, { agentId, name, body, provider }) => {
    const found = findAgent(city, agentId);
    if (!found) throw new Error('Unknown agent');
    // A conversation cannot move between providers: a new provider starts a new one.
    if (isProvider(provider) && provider !== (found.agent.provider ?? 'claude')) {
      agents.resetConversation(agentId);
      found.agent.provider = provider;
    }
    const renamed = name && name !== found.agent.name;
    if (name) found.agent.name = String(name).slice(0, 24);
    if (body) found.agent.body = body;
    saveCity(city);
    if (renamed) agents.noteRename(agentId, found.agent.name);
    return snapshot();
  },
  'trust:check': (_e, folder) => isFolderTrusted(folder),
  'trust:accept': (_e, folder) => {
    trustFolder(folder);
    return isFolderTrusted(folder);
  },
  'agent:send': (_e, { agentId, text }) => agents.sendMessage(agentId, text),
  'agent:mode': (_e, { agentId, mode }) => agents.setPermissionMode(agentId, mode),
  'preferences:get': () => localSettings({ refresh: true }),
  'preferences:set': async (_e, { keepAwake, remoteControl, claudeUpdates }) => {
    if (keepAwake !== undefined) setKeepAwakeMode(keepAwake);
    if (claudeUpdates !== undefined) {
      savePreferences({ claudeUpdates: Boolean(claudeUpdates) });
      agents.forgetModels();
      if (claudeUpdates) updateClaudeCode();
    }
    if (remoteControl !== undefined) {
      if (remoteControl && !(await canUseRemote({ refresh: true }))) throw new Error(t('Remote Control necesita una cuenta de Claude; con una clave de API no funciona.'));
      savePreferences({ remoteControl: Boolean(remoteControl) });
      // Connecting every agent takes a while: the window follows it with preferences-changed.
      agents.setRemoteControl(Boolean(remoteControl));
    }
    return localSettings();
  },
  'claude-code:update': () => {
    savePreferences({ claudeRejected: undefined }); // asked by hand: try again even one that failed
    updateClaudeCode(); // it takes a while: the window follows it with preferences-changed
    return localSettings();
  },
  'update:status': () => updateStatus(),
  'update:check': () => checkForUpdates(),
  'update:download': () => downloadUpdate(),
  'update:install': () => installUpdate({ closeAgents: () => agents.closeAll() }),
  'update:page': () => updateStatus().url && shell.openExternal(updateStatus().url),
  'models:list': () => agents.models(),
  'agent:model': async (_e, { agentId, model, all }) => {
    await agents.setModel(agentId, model, all);
    return snapshot();
  },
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
  // Suggestions: opens GitHub with the issue ready; the user posts it.
  'product:info': () => ({ ...systemInfo(), feedbackRepo: PRODUCT.feedbackRepo, guidedLogin: PRODUCT.guidedLogin }),
  // Claude sign-in (the bundled Claude Code's own login).
  'claude:auth-status': () => authStatus(),
  'claude:login-start': (event, { mode }) => {
    if (!PRODUCT.guidedLogin) return false;
    startLogin(mode, (data) => !event.sender.isDestroyed() && event.sender.send('claude:login-event', data));
    return true;
  },
  'claude:login-code': (_e, { code }) => sendLoginCode(code),
  'claude:login-cancel': () => cancelLogin(),
  // The other AI providers: install the vendor's agent, sign in with it, check the session.
  'providers:list': () => listProviders(),
  'providers:install': async (event, { id }) => {
    await installProvider(id, (progress) => !event.sender.isDestroyed() && event.sender.send('providers:install-event', progress));
    return listProviders();
  },
  'providers:status': async (_e, { id }) => {
    if (id === 'claude') return authStatus();
    const launch = resolveLaunch(id);
    return launch ? providerSignedIn(launch, dataDir) : { loggedIn: false, installed: false };
  },
  'providers:login': async (_e, { id }) => {
    const launch = resolveLaunch(id);
    if (!launch) return { ok: false, error: t('Primero instala el agente.') };
    fs.mkdirSync(dataDir, { recursive: true });
    return startProviderLogin(launch, PROVIDERS[id].authMethod, dataDir);
  },
  'providers:login-cancel': () => cancelProviderLogin(),
  'feedback:send': (_e, data) => {
    const url = feedbackUrl(data);
    if (!process.env.OFFICE_SELFTEST) shell.openExternal(url);
    return { url };
  },
  'screen:open-external': (_e, { url }) => /^https?:\/\//.test(url) && shell.openExternal(url),
};

for (const [channel, handler] of Object.entries(handlers)) ipcMain.handle(channel, handler);

// The language is read synchronously by the preload, before the page builds any text.
ipcMain.on('i18n:get', (event) => {
  event.returnValue = currentLanguage();
});
ipcMain.handle('i18n:set', (_e, language) => setLanguage(language));

app.whenReady().then(() => {
  const serveAsset = async (request) => {
    try {
      const url = new URL(request.url);
      const [key, ...rest] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const file =
        url.hostname === 'board' ? assetPath(key, rest.join('/')) : url.hostname === 'custom' ? packFile(key, rest.join('/')) : absolutePath(folderForKey(key), rest.join('/'));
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
    title: 'Workburg by igitweb',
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
  applyKeepAwake();
  mainWindow.webContents.once('did-finish-load', async () => {
    if (readPreferences().remoteControl === true && (await canUseRemote())) agents.setRemoteControl(true);
  });
  startUpdateChecks((status) => mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.send('update:status-changed', status));
  startClaudeUpdates({
    pathsInUse: () => agents.claudePathsInUse(),
    onChange: async () => {
      if (claudeCodeStatus().updated) agents.forgetModels();
      send('preferences-changed', await localSettings());
    },
  });
  if (process.env.OFFICE_SELFTEST) {
    mainWindow.webContents.once('did-finish-load', async () => {
      const { runSelfTest } = await import('./selftest.js');
      const result = await runSelfTest({ window: mainWindow, getCity: () => city, agents });
      // A mode that returns false failed: exit with an error code (for CI).
      if (result === false) app.exit(1);
      else app.quit();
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

app.on('will-quit', () => {
  cancelLogin();
  cancelProviderLogin();
});

app.on('window-all-closed', () => {
  agents.closeAll();
  app.quit();
});
