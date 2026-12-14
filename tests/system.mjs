import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveCopilotoRoot } from '../scripts/copiloto-root.mjs';
const simRoot = fileURLToPath(new URL('../', import.meta.url));
const root = resolveCopilotoRoot(simRoot);
const { loadDemoConfiguration } = await import(
  pathToFileURL(path.join(root, 'scripts/demo-lib.mjs')).href
);
const req = createRequire(path.join(simRoot, 'package.json'));
const { _electron: electron } = req('playwright');
const { expect } = req('playwright/test');
const simExecutable = process.env.SIMULATOR_TEST_EXECUTABLE || req('electron');
const simArgs = process.env.SIMULATOR_TEST_EXECUTABLE ? [] : [simRoot];
const cfg = await loadDemoConfiguration();
const artifact = path.join(root, 'tmp/simulator-e2e', randomUUID());
await mkdir(artifact, { recursive: true });
const profile = path.join(artifact, 'simulator-profile');
const desktop = JSON.parse(await readFile(path.join(root, 'tmp/demo-desktop/latest.json'), 'utf8'));
const report = {
  kind: 'two-desktop-simulator-copilot-test',
  startedAt: new Date().toISOString(),
  realProvidersContacted: false,
  dedicatedDatabase: 'copiloto_simulador_demo',
  cases: [],
  screenshots: [],
  cleanup: {},
};
let sim, cp, sp, cpPage, token;
let loseAck = false,
  offline = false;
const secrets = [cfg.DEMO_ATTENTION_PASSWORD, cfg.DEMO_ADMIN_PASSWORD, cfg.DEMO_KITCHEN_PASSWORD];
const proxy = http.createServer((incoming, out) => {
  if (offline) {
    incoming.destroy();
    return;
  }
  const upstream = http.request(
    new URL(incoming.url, cfg.COPILOTO_API_URL),
    { method: incoming.method, headers: incoming.headers },
    (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        if (loseAck && incoming.method === 'POST' && incoming.url === '/channels/simulate') {
          loseAck = false;
          out.destroy();
          return;
        }
        out.writeHead(response.statusCode, response.headers);
        out.end(Buffer.concat(chunks));
      });
    },
  );
  upstream.on('error', () => out.destroy());
  incoming.pipe(upstream);
});
await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
const proxyUrl = 'http://127.0.0.1:' + proxy.address().port;
async function api(route, method = 'GET', body) {
  const r = await fetch(cfg.COPILOTO_API_URL + route, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = r.status === 204 ? null : await r.json();
  assert.ok(r.ok, 'API ' + route + ': ' + r.status);
  return data;
}
async function state() {
  return sp.evaluate(() => window.simulator.bootstrap());
}
async function step(name, run) {
  const start = Date.now();
  try {
    await run();
    report.cases.push({ name, status: 'passed', elapsedMs: Date.now() - start });
    console.log('PASS ' + name);
  } catch (e) {
    report.cases.push({
      name,
      status: 'failed',
      error: secrets
        .reduce((s, k) => s.replaceAll(k, '[oculto]'), String(e.message))
        .slice(0, 1800),
    });
    throw e;
  }
}
async function shot(name, p = sp) {
  const file = path.join(artifact, name + '.png');
  await p.screenshot({ path: file });
  report.screenshots.push(file);
}
async function simulatorLogin() {
  await sp.getByLabel('Usuario', { exact: true }).fill(cfg.DEMO_ATTENTION_USERNAME);
  await sp.getByLabel('Contraseña', { exact: true }).fill(cfg.DEMO_ATTENTION_PASSWORD);
  await sp.getByRole('button', { name: 'Iniciar sesión', exact: true }).last().click();
  await expect(sp.getByRole('heading', { name: 'Conectar con Copiloto' })).toBeHidden({
    timeout: 20000,
  });
}
async function cpLogin(role = 'ATTENTION') {
  await cpPage.getByLabel('Usuario', { exact: true }).fill(cfg['DEMO_' + role + '_USERNAME']);
  await cpPage.getByLabel('Contraseña', { exact: true }).fill(cfg['DEMO_' + role + '_PASSWORD']);
  await cpPage.getByRole('button', { name: 'Iniciar sesión', exact: true }).click();
  await expect(cpPage.locator('.login-page')).toBeHidden({ timeout: 15000 });
}
async function cpView(name) {
  await cpPage.getByRole('navigation').getByRole('button', { name, exact: true }).click();
}
async function send(text) {
  const before = (await state()).messages.filter((m) => m.direction === 'inbound').length;
  await sp.getByLabel('Mensaje', { exact: true }).fill(text);
  await sp.getByRole('button', { name: 'Enviar mensaje', exact: true }).click();
  await expect
    .poll(async () => (await state()).messages.filter((m) => m.direction === 'inbound').length)
    .toBe(before + 1, { timeout: 20000 });
  await expect.poll(async () => (await state()).busy).toBe(false, { timeout: 20000 });
  await expect
    .poll(
      async () => (await state()).messages.filter((m) => m.direction === 'inbound').at(-1)?.status,
    )
    .not.toMatch(/queued|processing|accepted/, { timeout: 20000 });
  return (await state()).messages.filter((m) => m.direction === 'inbound').at(-1);
}
const card = (id) =>
  cpPage.locator('.order-card').filter({ has: cpPage.locator('strong[title="' + id + '"]') });
async function openConversation(message) {
  const event = await api('/channels/events/' + message.eventId);
  await cpView('Atención');
  await cpPage.getByRole('button', { name: 'Actualizar', exact: true }).click();
  const runId = (await state()).runId;
  const c = cpPage
    .locator('article.conversation')
    .filter({ hasText: 'sim:' + runId + ':' + message.chatId });
  await expect(c).toHaveCount(1, { timeout: 20000 });
  await c.getByRole('button', { name: 'Ver mensajes', exact: true }).click();
  await expect(cpPage.locator('.message-panel')).toBeVisible();
  return event;
}
try {
  const login = await api('/auth/login', 'POST', {
    username: cfg.DEMO_ATTENTION_USERNAME,
    password: cfg.DEMO_ATTENTION_PASSWORD,
  });
  token = login.token;
  secrets.push(token);
  const env = { ...process.env, COPILOTO_API_URL: proxyUrl, SIMULATOR_PROFILE_DIR: profile };
  delete env.ELECTRON_RUN_AS_NODE;
  sim = await electron.launch({ executablePath: simExecutable, args: simArgs, env });
  sp = await sim.firstWindow();
  sp.setDefaultTimeout(20000);
  cp = await electron.launch({
    executablePath: req('electron'),
    args: [desktop.application],
    env: { ...env, COPILOTO_API_URL: cfg.COPILOTO_API_URL },
  });
  cpPage = await cp.firstWindow();
  cpPage.setDefaultTimeout(20000);
  await step('Dos ventanas, login y aislamiento del renderer', async () => {
    await simulatorLogin();
    await cpLogin();
    assert.equal(await sp.evaluate(() => typeof window.require), 'undefined');
    const prefs = await sim.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(),
    );
    assert.equal(prefs.sandbox, true);
    assert.equal(prefs.nodeIntegration, false);
    assert.equal(prefs.contextIsolation, true);
  });
  await step('Cliente envía menú y recibe respuesta real del Copiloto', async () => {
    const m = await send('menú');
    assert.equal(m.status, 'completed');
    await expect
      .poll(async () => (await state()).messages.filter((m) => m.direction === 'outbound').length)
      .toBe(1);
    await openConversation(m);
    await expect(cpPage.locator('.message-panel')).toContainText('menú');
    await shot('01-chat-conectado');
    await shot('02-copiloto-mensajes', cpPage);
  });
  let orderMessage;
  await step('Pedido genera un solo borrador y conserva precios del servidor', async () => {
    orderMessage = await send('Quiero 2 Completo italiano (demo) para retiro');
    assert.ok(orderMessage.orderId);
    const order = await api('/orders/' + orderMessage.orderId);
    assert.equal(order.status, 'borrador');
    assert.equal(order.totalClp, 5600);
    await cpView('Cocina');
    await expect(card(order.id)).toHaveCount(0);
  });
  await step('Atención confirma, cocina prepara y atención entrega desde UI', async () => {
    const id = orderMessage.orderId;
    await cpView('Atención');
    await expect(card(id)).toHaveCount(1, { timeout: 20000 });
    await card(id)
      .getByRole('button', { name: /Confirmar pedido/ })
      .click();
    await expect(card(id)).toHaveCount(0);
    await cpPage.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    await cpLogin('KITCHEN');
    await expect(card(id)).toBeVisible();
    await card(id).getByRole('button', { name: 'Iniciar preparación', exact: true }).click();
    await expect(card(id)).toContainText('En preparación');
    await card(id).getByRole('button', { name: 'Marcar listo', exact: true }).click();
    await expect(card(id)).toContainText('Listo');
    await shot('03-cocina-listo', cpPage);
    await cpPage.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    await cpLogin();
    await cpView('Cocina');
    await card(id).getByRole('button', { name: 'Marcar entregado', exact: true }).click();
    await expect(card(id)).toContainText('Entregado');
    assert.equal((await api('/orders/' + id)).status, 'entregado');
  });
  await step('Trabajador responde desde Copiloto y el cliente virtual la recibe', async () => {
    await openConversation(orderMessage);
    await cpPage
      .locator('.message-panel')
      .getByRole('button', { name: 'Tomar conversación', exact: true })
      .click();
    const text = 'Tu pedido de prueba está listo para retirar. Respuesta humana comprobada.';
    await cpPage.getByLabel('Respuesta simulada', { exact: true }).fill(text);
    await cpPage.getByRole('button', { name: 'Enviar respuesta simulada', exact: true }).click();
    await expect(sp.locator('.message-bubble').getByText(text, { exact: true })).toBeVisible({
      timeout: 15000,
    });
    const messages = (await state()).messages.filter((m) => m.text === text);
    assert.equal(messages.length, 1);
    assert.equal(messages[0].status, 'registered');
    await shot('04-respuesta-humana');
  });
  await step('ACK perdido y reintento conservan un único mensaje/pedido', async () => {
    await sp
      .getByRole('button', { name: 'Abrir chat de Diego · Cliente demo', exact: true })
      .click();
    loseAck = true;
    const m = await send('Quiero 1 Completo italiano (demo) para retiro');
    assert.equal(m.status, 'failed');
    await sp
      .locator('[data-message-id="' + m.id + '"]')
      .getByRole('button', { name: 'Reintentar envío', exact: true })
      .click();
    await expect
      .poll(async () => (await state()).messages.find((n) => n.id === m.id)?.status)
      .toBe('completed');
    const all = await api('/channels/events?limit=100&offset=0');
    assert.equal(all.filter((e) => e.externalEventId === 'sim-' + m.id).length, 1);
    const current = (await state()).messages.find((n) => n.id === m.id);
    assert.ok(current.orderId);
    await expect(sp.locator('[data-message-id="' + m.id + '"] .retry-button')).toHaveCount(0);
  });
  await step('Desconexión temporal preserva texto y permite recuperar el envío', async () => {
    offline = true;
    const m = await send('menú');
    assert.equal(m.status, 'failed');
    offline = false;
    await sp
      .locator('[data-message-id="' + m.id + '"]')
      .getByRole('button', { name: 'Reintentar envío', exact: true })
      .click();
    await expect
      .poll(async () => (await state()).messages.find((n) => n.id === m.id)?.status)
      .toBe('completed');
    assert.equal((await state()).messages.filter((n) => n.id === m.id).length, 1);
  });
  await step('Seis tipos no textuales llegan a revisión sin filtrar sugerencias', async () => {
    await sp
      .getByRole('button', { name: 'Abrir chat de Valentina · Cliente demo', exact: true })
      .click();
    for (const title of [
      'Imagen de ejemplo',
      'Nota de voz de ejemplo',
      'Documento de ejemplo',
      'Sticker de ejemplo',
      'Ubicación de ejemplo',
      'Contacto de ejemplo',
    ]) {
      await sp.getByRole('button', { name: 'Adjuntar ejemplo', exact: true }).click();
      await sp.getByRole('button', { name: new RegExp('^' + title) }).click();
      await expect.poll(async () => (await state()).busy).toBe(false);
      await expect
        .poll(async () => (await state()).messages.filter((n) => n.chatId === 'cliente-003').length)
        .toBeGreaterThan(0);
    }
    const s = await state();
    assert.equal(
      s.messages.filter((m) => m.chatId === 'cliente-003' && m.direction === 'inbound').length,
      6,
    );
    assert.equal(
      s.messages.filter((m) => m.chatId === 'cliente-003' && m.direction === 'outbound').length,
      0,
    );
    assert.ok(
      s.messages
        .filter((m) => m.chatId === 'cliente-003')
        .every((m) => m.status === 'human_required'),
    );
    await shot('05-adjuntos-revision');
  });
  await step(
    'Texto malicioso queda inerte, chats separados y sin sesiones persistidas',
    async () => {
      await send('<img src=x onerror="window.simulatorPwned=1">');
      assert.equal(await sp.evaluate(() => window.simulatorPwned), undefined);
      const storage = await sp.evaluate(() =>
        JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
      );
      assert.ok(!storage.includes(token));
      assert.ok(!storage.includes(cfg.DEMO_ATTENTION_PASSWORD));
      const s = await state();
      assert.equal(
        new Set(s.messages.filter((m) => m.direction === 'inbound').map((m) => m.chatId)).size,
        3,
      );
    },
  );
  await step('Reabrir conserva campaña y mensajes, exige nueva sesión', async () => {
    const before = await state();
    await sim.close();
    sim = null;
    sim = await electron.launch({ executablePath: simExecutable, args: simArgs, env });
    sp = await sim.firstWindow();
    await expect(sp.getByRole('heading', { name: 'Conectar con Copiloto' })).toBeVisible();
    const after = await state();
    assert.equal(after.runId, before.runId);
    assert.equal(after.messages.length, before.messages.length);
    assert.equal(after.user, null);
    await simulatorLogin();
    await shot('06-reinicio-conservado');
  });
  report.status = 'passed';
} catch (error) {
  report.status = 'failed';
  console.error(
    secrets.reduce((s, k) => s.replaceAll(k, '[oculto]'), String(error.message)).slice(0, 1800),
  );
  process.exitCode = 1;
} finally {
  if (sim) await sim.close().catch(() => {});
  if (cp) await cp.close().catch(() => {});
  if (token) await api('/auth/logout', 'POST').catch(() => {});
  await new Promise((resolve) => proxy.close(resolve));
  report.cleanup = {
    simulatorClosed: true,
    copilotClosed: true,
    proxyClosed: true,
    demoApiLeftRunning: true,
  };
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(artifact, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Reporte: ' + path.join(artifact, 'report.json'));
}
