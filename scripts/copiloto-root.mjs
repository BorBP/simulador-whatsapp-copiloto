import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Resuelve la carpeta hermana de Copiloto Digital aceptando COPILOTO_ROOT
 * o los nombres habituales copiloto-digital y Copiloto_digital.
 */
export function resolveCopilotoRoot(simulatorDir, env = process.env) {
  const override = env.COPILOTO_ROOT?.trim();
  if (override) {
    const resolved = path.resolve(override);
    if (!existsSync(path.join(resolved, 'scripts/demo-lib.mjs'))) {
      throw new Error(
        `COPILOTO_ROOT no apunta a una copia válida de Copiloto Digital: ${resolved}`,
      );
    }
    return resolved;
  }

  const candidates = [
    path.resolve(simulatorDir, '../copiloto-digital'),
    path.resolve(simulatorDir, '../Copiloto_digital'),
  ];
  const match = candidates.find((candidate) =>
    existsSync(path.join(candidate, 'scripts/demo-lib.mjs')),
  );
  if (!match) {
    throw new Error(
      'No se encontró la carpeta hermana copiloto-digital ni Copiloto_digital. Define COPILOTO_ROOT si usas otra ubicación.',
    );
  }
  return match;
}
