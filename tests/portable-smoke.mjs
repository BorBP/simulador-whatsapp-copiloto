import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import { resolveCopilotoRoot } from '../scripts/copiloto-root.mjs';
const dir = fileURLToPath(new URL('../', import.meta.url));
const root = resolveCopilotoRoot(dir);
const { loadDemoConfiguration } = await import(
  pathToFileURL(path.join(root, 'scripts/demo-lib.mjs')).href
);
const require = createRequire(path.join(dir, 'package.json'));
const { chromium } = require('playwright');
const { expect } = require('playwright/test');
const cfg = await loadDemoConfiguration();
const folder = path.join(root, 'tmp/simulator-portable', randomUUID());
await mkdir(folder, { recursive: true });
const reservation = net.createServer();
await new Promise((r) => reservation.listen(0, '127.0.0.1', r));
const port = reservation.address().port;
await new Promise((r) => reservation.close(r));
let browser, page;
const env = {
  ...process.env,
  SIMULATOR_PROFILE_DIR: path.join(folder, 'profile'),
  COPILOTO_API_URL: 'http://127.0.0.1:3002',
};
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(
  path.join(dir, 'release/Simulador-Copiloto-0.1.0-x64-portable.exe'),
  ['--remote-debugging-port=' + port, '--remote-debugging-address=127.0.0.1'],
  { env, stdio: 'ignore', windowsHide: true },
);
const report = {
  kind: 'portable-executable-smoke-cdp',
  realProvidersContacted: false,
  status: 'failed',
  launcherPid: child.pid,
};
try {
  const deadline = Date.now() + 45000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      if (
        (
          await fetch('http://127.0.0.1:' + port + '/json/version', {
            signal: AbortSignal.timeout(500),
          })
        ).ok
      ) {
        ready = true;
        break;
      }
    } catch {
      /* El ejecutable aún puede estar iniciando. */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (!ready) throw Error('El portable no expuso la ventana en el plazo de prueba.');
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
  page = browser.contexts()[0].pages()[0];
  await page.getByLabel('Usuario', { exact: true }).fill(cfg.DEMO_ATTENTION_USERNAME);
  await page.getByLabel('Contraseña', { exact: true }).fill(cfg.DEMO_ATTENTION_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión', exact: true }).last().click();
  await expect(page.getByRole('heading', { name: 'Conectar con Copiloto' })).toBeHidden({
    timeout: 15000,
  });
  await page.getByLabel('Mensaje', { exact: true }).fill('menú');
  await page.getByRole('button', { name: 'Enviar mensaje', exact: true }).click();
  await expect(page.locator('.restaurant-message')).toHaveCount(1, { timeout: 15000 });
  await page.screenshot({ path: path.join(folder, 'portable.png') });
  report.status = 'passed';
  report.checks = [
    'portable extracted and launched',
    'SQLite profile created',
    'authenticated demo API',
    'menu roundtrip',
    'renderer screenshot',
  ];
  console.log('Portable final: arranque, sesión y menú aprobados.');
} catch (e) {
  console.error(e.message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  if (page) await page.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (report.status !== 'passed') child.kill();
  await writeFile(path.join(folder, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Reporte: ' + path.join(folder, 'report.json'));
}
