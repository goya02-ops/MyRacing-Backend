import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// `.env.example` es la plantilla versionada (repo público): documenta el
// usuario de la base de la app y deja la contraseña sin valor, que vive solo
// en el `.env` real. Se lee como texto para no importar código de la app.
const envExample = readFileSync(
  new URL('../../.env.example', import.meta.url),
  'utf-8',
);

function valoresDe(clave: string): string[] {
  return envExample
    .split('\n')
    .filter((line) => line.startsWith(`${clave}=`))
    .map((line) => line.slice(clave.length + 1));
}

describe('.env.example', () => {
  it('declara una sola vez DB_USER con el usuario `adminMyRacing`', () => {
    expect(valoresDe('DB_USER')).toEqual(['adminMyRacing']);
  });

  it('declara una sola vez DB_PASSWORD sin valor', () => {
    expect(valoresDe('DB_PASSWORD')).toEqual(['']);
  });
});
