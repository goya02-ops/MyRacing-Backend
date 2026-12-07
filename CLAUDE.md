# CLAUDE.md - MyRacing Backend

Guía para Claude Code en este repo. La fuente de verdad de comandos y quirks es
`AGENTS.md` (heredado de OpenCode), que se importa acá para no duplicarlo:

@AGENTS.md

Lo que sigue complementa a `AGENTS.md` con la arquitectura y el flujo de trabajo.

## Arquitectura (flujo de un request)

`server.ts` (`syncSchema()` + `listen`) → `app.ts` → middlewares globales
(`express.json`, CORS con whitelist de `URL_FRONTEND`, `RequestContext`) →
router `/api/<feature>` → `authenticateToken` / `requireAdmin` (si aplica) →
`sanitize<X>Input` → controller → service → MikroORM (`orm.em`).

- **Routes** (`*.routes.ts`): solo cablean middlewares y controller. Auth en
  `src/auth/auth.middleware.ts` (`authenticateToken` lee `Authorization: Bearer`,
  401 sin token / 403 inválido; `requireAdmin` exige `type === 'admin'`).
- **Controller** (`*.controller.ts`): delgado. Un `sanitize<X>Input` copia a
  `req.body.sanitizeInput` solo los campos permitidos y borra los `undefined`.
  Cada handler hace `try { ... } catch (e) { handleControllerError(e, res) }` y
  responde `{ message, data }`. Se exporta como objeto `XController = { ... }`.
- **Service** (`*.service.ts`): objeto `XService = { async findAll() ... }` con
  todo el acceso a datos vía `orm.em`. Usa `findOneOrFail` (lanza
  `NotFoundError`) y lanza `ValidationError` (`src/shared/validation-error.ts`)
  para reglas de negocio. Molde de referencia: `src/circuit/`.
- **Logic / utils** (`*.logic.ts`, `*.utils.ts`): funciones puras de negocio
  (ej. `race.logic.ts`, `combination.logic.ts`), testeables sin DB.
- **Errores**: `handleControllerError` (`src/shared/error.util.ts`) mapea
  `ValidationError` → 400, `NotFoundError` → 404, resto → 500. Lo no capturado
  cae en `errorHandler` (500). Logging vía `src/shared/logger.ts`, no `console`.
- **Paginación** compartida en `src/shared/pagination.ts`.

Módulos: `auth`, `user`, `membership`, `simulator`, `category`,
`category-version`, `circuit`, `circuit-version`, `combination`, `race`,
`race-user`, `payment` (Mercado Pago: preferencias + webhook en
`/api/payment/wh-mp`).

## Tests

- Vitest + supertest contra `app` real y MySQL real (no hay mocks de DB).
  `src/test/setup.ts` sincroniza el esquema una vez con `GET_LOCK` (workers en
  paralelo). Helpers en `src/test/fixtures.ts` (`adminToken()`, `seedCatalog()`).
- Tests junto al código: `src/<feature>/*.test.ts`; los transversales en `src/`.
- Cada test crea sus datos con sufijo único y los borra en `afterAll` con
  `orm.em.fork()`; no depender de datos preexistentes.
- Correr un archivo: `pnpm vitest run src/circuit/circuit.routes.test.ts`.
- Sin MySQL local (ver "Entorno" en `AGENTS.md`) los tests fallan al importar `orm.ts`; en ese caso al menos correr
  `pnpm lint && pnpm build` y avisar que los tests no se ejecutaron.

## Flujo de trabajo

- Ramas: `feature/<id-tema>` → PR a `develop` → PR a `main`. No pushear directo
  a `develop` ni `main`. Gates de `develop`: Lint/Build/Tests. Gates de `main`:
  además coverage ≥80% y Quality Gate de SonarCloud.
- Commits atómicos y convencionales (`feat:`, `fix:`, `test:`, `refactor:`,
  `chore:`), en español, citando el issue (ej. `(#7)` o el código `BE-NN`).
- TDD: test en rojo → código mínimo en verde → refactor. En código existente,
  primero tests de caracterización. Los roles `tester` / `programador` / `juez`
  están descritos en `.opencode/agents/` y en el `AGENTS.md` de
  `MyRacing-DevOps`; aplican igual al trabajar con Claude.
- Rúbrica de revisión (veto): legibilidad, estructura de feature folder, cero
  hardcodeo (todo por `src/shared/config.ts` / `.env`), sin `any` injustificado,
  sin código muerto, cambio cubierto por tests.
- Comentarios en español, solo para el *porqué*. Prohibido referenciar issues
  (`BE-20`, `#7`) en código, comentarios o nombres de tests: van solo en
  commits, PRs e issues (regla del `AGENTS.md` de DevOps). Las referencias
  `BE-NN` que ya existen en `src/` son anteriores a la regla: no agregar
  nuevas y quitarlas al tocar ese archivo.
- Workflows de CI: secrets solo en `env:` del step, nunca expandidos en `run:`
  (Sonar S7636); nunca `npx`, usar `pnpm exec` (S6505/S8543).

## Skills

- Vendoreadas en `.agents/skills/` (las usa OpenCode). `.claude/skills` es un
  symlink a esa carpeta para que Claude Code las liste e invoque (`/tdd`,
  `/mysql`, ...) sin duplicarlas. Agregar skills siempre en `.agents/skills/`.
- En Windows el symlink requiere `git config core.symlinks true` y modo
  desarrollador; sin eso Claude no ve las skills (OpenCode no se afecta).

## MCPs

- `opencode.json` (OpenCode) y `.mcp.json` (Claude Code) declaran los mismos
  servers, sin credenciales. Hoy: `mercadopago`.
- Mercado Pago se autentica con el Access Token de la cuenta de **prueba**,
  leído de la variable de entorno `MERCADOPAGO_ACCESS_TOKEN` (la misma que usa
  la app). Tiene que estar exportada en la shell que lanza la herramienta: ni
  OpenCode ni Claude leen el `.env` del repo para esto.
