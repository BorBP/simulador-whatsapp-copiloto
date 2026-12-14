import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.SIMULATOR_HIDDEN;
const child = spawn(require('electron'), [fileURLToPath(new URL('../', import.meta.url))], {
  stdio: 'inherit',
  env,
  windowsHide: false,
});
child.on('exit', (code) => process.exit(code ?? 1));
child.on('error', () => {
  console.error('No se pudo abrir Electron.');
  process.exit(1);
});
