const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('office', {
  sendMessage: (text) => ipcRenderer.invoke('send-message', text),
  setPermissionMode: (mode) => ipcRenderer.invoke('set-permission-mode', mode),
  interrupt: () => ipcRenderer.invoke('interrupt'),
  restartSession: (mode) => ipcRenderer.invoke('restart-session', mode),
  chooseFolder: () => ipcRenderer.invoke('choose-folder'),
  answerPermission: (id, result) => ipcRenderer.invoke('answer-permission', { id, result }),
  onAgentMessage: (callback) => ipcRenderer.on('agent-message', (_event, message) => callback(message)),
  onPermissionRequest: (callback) => ipcRenderer.on('permission-request', (_event, request) => callback(request)),
  onSessionStarted: (callback) => ipcRenderer.on('session-started', (_event, info) => callback(info)),
});
