const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel) => (payload) => ipcRenderer.invoke(channel, payload);
const listen = (channel) => (callback) => ipcRenderer.on(channel, (_event, payload) => callback(payload));

contextBridge.exposeInMainWorld('office', {
  getCity: invoke('city:get'),
  createAssistant: invoke('assistant:create'),
  chooseFolder: invoke('folder:choose'),
  createBuilding: invoke('building:create'),
  createOffice: invoke('office:create'),
  editMap: invoke('map:edit'),
  setSettings: invoke('settings:set'),
  isTrusted: invoke('trust:check'),
  trustFolder: invoke('trust:accept'),
  sendMessage: invoke('agent:send'),
  setPermissionMode: invoke('agent:mode'),
  interrupt: invoke('agent:interrupt'),
  resetConversation: invoke('agent:reset'),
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
