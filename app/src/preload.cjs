const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel) => (payload) => ipcRenderer.invoke(channel, payload);
const listen = (channel) => (callback) => ipcRenderer.on(channel, (_event, payload) => callback(payload));

contextBridge.exposeInMainWorld('office', {
  getCity: invoke('city:get'),
  createAssistant: invoke('assistant:create'),
  chooseFolder: invoke('folder:choose'),
  createBuilding: invoke('building:create'),
  updateBuilding: invoke('building:update'),
  createOffice: invoke('office:create'),
  editMap: invoke('map:edit'),
  setSettings: invoke('settings:set'),
  setRoom: invoke('room:set'),
  listPacks: invoke('packs:list'),
  exportPack: invoke('packs:export'),
  openPacksFolder: invoke('packs:open-folder'),
  productInfo: invoke('product:info'),
  claudeAuthStatus: invoke('claude:auth-status'),
  startClaudeLogin: invoke('claude:login-start'),
  sendClaudeLoginCode: invoke('claude:login-code'),
  cancelClaudeLogin: invoke('claude:login-cancel'),
  onClaudeLoginEvent: listen('claude:login-event'),
  sendFeedback: invoke('feedback:send'),
  isTrusted: invoke('trust:check'),
  trustFolder: invoke('trust:accept'),
  // A send refused for the license also tells the page, which opens the license screen.
  sendMessage: (payload) =>
    ipcRenderer.invoke('agent:send', payload).catch((error) => {
      if (String(error.message).includes('LICENSE_EXPIRED')) window.dispatchEvent(new Event('office-license-expired'));
      throw new Error(String(error.message).replace(/^.*LICENSE_EXPIRED: /, ''));
    }),
  licenseStatus: invoke('license:status'),
  refreshLicense: invoke('license:refresh'),
  activateLicense: invoke('license:activate'),
  removeLicense: invoke('license:remove'),
  setPermissionMode: invoke('agent:mode'),
  interrupt: invoke('agent:interrupt'),
  resetConversation: invoke('agent:reset'),
  updateAgent: invoke('agent:update'),
  getHistory: invoke('agent:history'),
  answerPermission: invoke('permission:answer'),
  setTasks: invoke('tasks:set'),
  listFiles: invoke('files:list'),
  previewFile: invoke('files:preview'),
  openFile: invoke('files:open'),
  loadBoard: invoke('board:load'),
  saveBoard: invoke('board:save'),
  addBoardAsset: invoke('board:asset'),
  listRoomFiles: invoke('board:list-files'),
  openExternal: invoke('screen:open-external'),
  onBoardChanged: listen('board-changed'),
  onScreenShow: listen('screen-show'),
  onAgentMessage: listen('agent-message'),
  onPermissionRequest: listen('permission-request'),
  onTasksChanged: listen('tasks-changed'),
  onAssignment: listen('assignment'),
});
