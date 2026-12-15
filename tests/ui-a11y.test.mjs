import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const styles = readFileSync(path.join(rootDir, 'src/styles.css'), 'utf8');
const mainTsx = readFileSync(path.join(rootDir, 'src/main.tsx'), 'utf8');
const indexHtml = readFileSync(path.join(rootDir, 'index.html'), 'utf8');

test('styles.css conserva foco visible sin anular outlines de campos ni usar puntos decorativos', () => {
  assert.match(styles, /:focus-visible/);
  assert.doesNotMatch(styles, /\.search-box input\s*\{[^}]*outline:\s*none/);
  assert.doesNotMatch(styles, /\.composer textarea:focus-visible\s*\{[^}]*outline:\s*none/);
  assert.doesNotMatch(styles, /\.connection-dot\b/);
  assert.match(styles, /@media \(hover: hover\) and \(pointer: fine\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /touch-action:\s*manipulation/);
  assert.match(styles, /font-variant-numeric:\s*tabular-nums/);
});

test('main.tsx e index.html mantienen accesibilidad, labels y soporte móvil', () => {
  assert.match(indexHtml, /<meta\s+name="theme-color"/);
  assert.match(mainTsx, /aria-label="Usuario"/);
  assert.match(mainTsx, /aria-label="Contraseña"/);
  assert.match(mainTsx, /aria-label="Mensaje"/);
  assert.match(mainTsx, /connection-badge/);
  assert.doesNotMatch(mainTsx, /connection-dot/);
});
