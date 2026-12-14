const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld(
  'simulator',
  Object.freeze(
    Object.fromEntries(
      [
        'bootstrap',
        'login',
        'logout',
        'send',
        'retry',
        'refresh',
        'updateChat',
        'newRun',
        'exportReport',
      ].map((method) => [method, (input) => ipcRenderer.invoke('simulator:' + method, input)]),
    ),
  ),
);
