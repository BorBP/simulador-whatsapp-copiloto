import { createRequire } from 'node:module';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
const { build, Platform, Arch } = require('electron-builder');
const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'release');
process.env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
await build({
  projectDir: root,
  targets: Platform.WINDOWS.createTarget(['portable', 'nsis'], Arch.x64),
  config: {
    appId: 'cl.copiloto.simulador',
    productName: 'Simulador Mensajeria Copiloto',
    executableName: 'SimuladorCopiloto',
    directories: { output },
    electronDist: path.dirname(require('electron')),
    electronVersion: require('electron/package.json').version,
    asar: true,
    npmRebuild: false,
    files: ['dist/**/*', 'electron/**/*', 'package.json', '!node_modules/**/*'],
    win: { signAndEditExecutable: false },
    nsis: {
      artifactName: 'Simulador-Copiloto-${version}-${arch}-setup.${ext}',
      oneClick: false,
      perMachine: false,
      allowElevation: false,
      allowToChangeInstallationDirectory: true,
      deleteAppDataOnUninstall: false,
    },
    portable: { artifactName: 'Simulador-Copiloto-${version}-${arch}-portable.${ext}' },
  },
});
const sources = [];
async function collect(dir, prefix = '') {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    const name = prefix + entry.name;
    if (entry.isDirectory()) await collect(file, name + '/');
    else if (entry.isFile())
      sources.push({
        file: name,
        sha256: createHash('sha256')
          .update(await readFile(file))
          .digest('hex'),
      });
  }
}
await collect(path.join(root, 'electron'), 'electron/');
await collect(path.join(root, 'dist'), 'dist/');
const artifacts = [];
for (const name of await readdir(output))
  if (name.endsWith('.exe')) {
    const bytes = await readFile(path.join(output, name));
    artifacts.push({
      file: name,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
await writeFile(
  path.join(output, 'manifest.json'),
  JSON.stringify(
    {
      kind: 'educational-message-simulator',
      generatedAt: new Date().toISOString(),
      version: '0.1.0',
      signed: false,
      apiUrl: 'http://127.0.0.1:3002',
      realWhatsApp: false,
      sources,
      artifacts,
    },
    null,
    2,
  ) + '\n',
);
console.log('Instalador, portable y manifest preparados en release/.');
