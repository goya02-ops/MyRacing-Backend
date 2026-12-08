import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// Los roles del pipeline TDD se definen dos veces porque Claude Code
// (`.claude/agents/`) y OpenCode (`.opencode/agents/`) no comparten formato
// de frontmatter. Las instrucciones (el cuerpo) tienen que ser las mismas
// para que el equipo trabaje igual con cualquiera de las dos herramientas.
const ROLES = ['tester', 'programador', 'juez'] as const;

function cuerpoSinFrontmatter(ruta: string): string {
  const contenido = readFileSync(new URL(`../../${ruta}`, import.meta.url), 'utf-8');
  const partes = contenido.split(/^---$/m);
  expect(partes.length).toBeGreaterThanOrEqual(3);
  return partes.slice(2).join('---').trim();
}

describe('definición de roles de agentes', () => {
  it.each(ROLES)('`%s` tiene el mismo cuerpo en Claude Code y en OpenCode', (rol) => {
    const claude = cuerpoSinFrontmatter(`.claude/agents/${rol}.md`);
    const opencode = cuerpoSinFrontmatter(`.opencode/agents/${rol}.md`);
    expect(claude.length).toBeGreaterThan(0);
    expect(claude).toBe(opencode);
  });
});
