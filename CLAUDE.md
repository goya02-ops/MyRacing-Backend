# CLAUDE.md

@AGENTS.md

## Solo para Claude Code

- Skills: `.claude/skills` es un symlink a `.agents/skills/` para listarlas e
  invocarlas (`/tdd`, `/mysql`, ...). Las skills se agregan siempre en
  `.agents/skills/`. En Windows el symlink requiere
  `git config core.symlinks true` y modo desarrollador.
