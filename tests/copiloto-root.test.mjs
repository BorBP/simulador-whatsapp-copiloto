import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { resolveCopilotoRoot } from '../scripts/copiloto-root.mjs';

function makeSibling(base, folderName) {
  const target = path.join(base, folderName);
  mkdirSync(path.join(target, 'scripts'), { recursive: true });
  writeFileSync(path.join(target, 'scripts', 'demo-lib.mjs'), '');
  return target;
}

test('resolveCopilotoRoot supports copiloto-digital, Copiloto_digital and COPILOTO_ROOT', (t) => {
  const workspace = mkdtempSync(path.join(tmpdir(), 'sim-root-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true }));

  const simDir = path.join(workspace, 'simulador-whatsapp-copiloto');
  mkdirSync(simDir, { recursive: true });

  const underscore = makeSibling(workspace, 'Copiloto_digital');
  assert.equal(resolveCopilotoRoot(simDir, {}), underscore);

  // Cuando coexisten ambas carpetas hermanas, prioriza copiloto-digital.
  const kebab = makeSibling(workspace, 'copiloto-digital');
  assert.equal(resolveCopilotoRoot(simDir, {}), kebab);

  const custom = makeSibling(workspace, 'otra-ubicacion');
  assert.equal(resolveCopilotoRoot(simDir, { COPILOTO_ROOT: custom }), custom);

  assert.throws(
    () => resolveCopilotoRoot(simDir, { COPILOTO_ROOT: path.join(workspace, 'inexistente') }),
    /COPILOTO_ROOT/,
  );
});
