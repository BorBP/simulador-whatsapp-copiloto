const { app, BrowserWindow, ipcMain, session, dialog } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { writeFileSync } = require('node:fs');
const { Store } = require('./store.cjs');
const { Bridge } = require('./bridge.cjs');
app.setName('SimuladorMensajeriaCopiloto');
app.setPath(
  'userData',
  process.env.SIMULATOR_PROFILE_DIR ||
    path.join(app.getPath('appData'), 'SimuladorMensajeriaCopiloto'),
);
const renderer = pathToFileURL(path.join(__dirname, '../dist/index.html')).href;
let store, bridge, window;
const trusted = (event) =>
  event.sender === window?.webContents &&
  event.senderFrame === window.webContents.mainFrame &&
  event.senderFrame.url === renderer;
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    }
  });
  app
    .whenReady()
    .then(() => {
      store = new Store(path.join(app.getPath('userData'), 'simulator.sqlite'));
      bridge = new Bridge(store, process.env.COPILOTO_API_URL || 'http://127.0.0.1:3002');
      window = new BrowserWindow({
        width: 1390,
        height: 900,
        minWidth: 920,
        minHeight: 650,
        title: 'Simulador de mensajería · DEMO',
        backgroundColor: '#101b20',
        autoHideMenuBar: true,
        show: process.env.SIMULATOR_HIDDEN !== '1',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
          preload: path.join(__dirname, 'preload.cjs'),
        },
      });
      for (const method of [
        'bootstrap',
        'login',
        'logout',
        'send',
        'retry',
        'refresh',
        'updateChat',
        'newRun',
      ])
        ipcMain.handle('simulator:' + method, async (event, input) => {
          if (!trusted(event)) throw Error('Origen no permitido.');
          try {
            return method === 'bootstrap' ? bridge.state() : await bridge[method](input);
          } catch {
            bridge.lastError =
              'No se pudo completar la operación local. Revisa el estado antes de repetir.';
            return bridge.state();
          }
        });
      ipcMain.handle('simulator:exportReport', async (event) => {
        if (!trusted(event)) throw Error('Origen no permitido.');
        const result = await dialog.showSaveDialog(window, {
          title: 'Exportar campaña simulada',
          defaultPath: path.join(app.getPath('downloads'), 'simulacion-' + store.runId + '.json'),
          filters: [{ name: 'Reporte JSON', extensions: ['json'] }],
        });
        if (result.canceled || !result.filePath) return { saved: false };
        writeFileSync(result.filePath, JSON.stringify(store.report(), null, 2) + '\n', {
          encoding: 'utf8',
          mode: 0o600,
        });
        return { saved: true };
      });
      session.defaultSession.setPermissionRequestHandler(
        (contents, permission, callback, details) =>
          callback(
            permission === 'clipboard-sanitized-write' &&
              contents.getURL() === renderer &&
              details.isMainFrame,
          ),
      );
      session.defaultSession.setPermissionCheckHandler(
        (contents, permission, _origin, details) =>
          permission === 'clipboard-sanitized-write' &&
          contents?.getURL() === renderer &&
          details.isMainFrame,
      );
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      window.webContents.on('will-navigate', (event) => event.preventDefault());
      window.on('close', (event) => {
        if (bridge.busy) {
          event.preventDefault();
          void dialog.showMessageBox(window, {
            type: 'info',
            title: 'Envío en curso',
            message: 'Espera a que termine el envío o aparezca el resultado antes de cerrar.',
            buttons: ['Volver'],
          });
        }
      });
      return window.loadFile(path.join(__dirname, '../dist/index.html'));
    })
    .catch(() => {
      dialog.showErrorBox(
        'No se pudo iniciar el simulador',
        'Comprueba la configuración local y vuelve a abrir la aplicación.',
      );
      app.quit();
    });
}
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  store?.close();
});
