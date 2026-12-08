# CLAUDE.md - MyRacing Backend

Las convenciones de este repo están en `AGENTS.md` y la metodología del equipo
en el `AGENTS.md` de `MyRacing-DevOps` (carpeta hermana). Claude Code carga
los dos:

@AGENTS.md
@../MyRacing-DevOps/AGENTS.md

Si `MyRacing-DevOps` no está clonado al lado, el segundo import no carga:
leé ese `AGENTS.md` en GitHub (`goya02-ops/MyRacing-DevOps`, rama `main`)
antes de empezar.

## Solo para Claude Code

- Roles del pipeline TDD como subagentes en `.claude/agents/` (`tester`,
  `programador`, `juez`). El cuerpo es el mismo que en `.opencode/agents/`:
  si cambiás uno, cambiá el otro (`src/shared/agent-roles.test.ts` lo exige).
- Skills: `.claude/skills` es un symlink a `.agents/skills/` para listarlas e
  invocarlas (`/tdd`, `/mysql`, ...) sin duplicarlas. Agregar skills siempre
  en `.agents/skills/`. En Windows el symlink requiere
  `git config core.symlinks true` y modo desarrollador.
- MCPs: `.mcp.json` (Claude Code) y `opencode.json` (OpenCode) declaran los
  mismos servers; si cambia uno, cambian los dos en el mismo commit. Sintaxis
  de variables: `${VAR}` acá, `{env:VAR}` en OpenCode.
- `.claude/settings.local.json` es personal y está en `.gitignore`.
