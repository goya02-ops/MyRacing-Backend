# AGENTS.md - MyRacing Backend

API REST Express 5 + TypeScript, MikroORM 6 + MySQL 8, auth JWT, pagos Mercado Pago. ESM (`"type": "module"`), pnpm 12, Node 22.

## Comandos

| Comando | Descripción |
|---|---|
| `pnpm dev` | `tsx watch src/server.ts` |
| `pnpm build` | `tsc` a `dist/` (gate de CI) |
| `pnpm lint` | `eslint . --max-warnings 0` (gate de CI) |
| `pnpm start` | `node dist/server.js` |
| `pnpm test` | `vitest run` (requiere MySQL viva) |
| `pnpm test:coverage` | Thresholds 80 (solo gate de `main`) |
| `pnpm test:coverage:report` | Mide cobertura sin exigir el umbral (job Tests de CI; `lcov` para Sonar) |

Verificación antes de commitear: `pnpm lint && pnpm build`.

## Quirks

* Imports ESM con extensión `.js` (`../user/user.entity.js` aunque el archivo sea `.ts`).
* Entidades `*.entity.ts` con alta explícita en `src/shared/orm.ts` (sin globs): si no se agrega, no se registra.
* `src/shared/orm.ts` conecta con top-level await: importarlo exige MySQL alcanzable; usa `dbName: DB_NAME`.
* `src/server.ts` llama a `syncSchema()` (sin migraciones). Nunca `dev`/`start` contra DB productiva.
* `src/app.ts` solo exporta `app` (sin `listen` ni `syncSchema`) para supertest; `reflect-metadata` va primero.
* Todo request corre en `RequestContext.create(orm.em)`: usar `orm.em` del contexto y `em.flush()`.
* `src/shared/config.ts` trae fallbacks JWT inseguros: usar `.env` real. `BREVO_API_KEY`/`FROM_EMAIL` son opcionales.
* `BaseEntity` da id `number` autoincremental (sin UUID ni timestamps).

## Entorno

Ver `.env.example`: `DB_*`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `MERCADOPAGO_ACCESS_TOKEN`, `URL_FRONTEND/BACKEND/WEBHOOK_MP`; opcionales `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (crean el admin inicial al arrancar si no existe).
* Dev: `docker compose -f ../MyRacing-DevOps/compose.dev.yaml up -d` → puerto **3307**, user `adminMyRacing` (contraseña en el `.env` de DevOps). `DB_USER`/`DB_PASSWORD` son obligatorios y sin default: el arranque falla si faltan.
* Dos modos de dev (README de DevOps): local (lo de arriba + `pnpm dev`) o todo en Docker (`docker compose up --build` desde DevOps). El Dockerfile de dev vive en DevOps: **nunca** agregar un `Dockerfile` acá (Railway lo usaría para el deploy en vez del buildpack).
* CI (`.github/workflows/ci.yml`): MySQL efímera con `docker run` → puerto **3306** (sin `services:`; secrets solo vía `env:` del step, nunca en `run:`). Checks: `Secrets scan` (gitleaks sobre los commits nuevos), `Lint`, `Build`, `Tests` y `SonarCloud scan` en `develop` y `main`; `Coverage` y `Quality Gate (proyecto)` solo en `main`. El análisis de Sonar corre desde CI con `sonar-project.properties` para importar la cobertura.

## Estructura

* `src/<feature>/`: `*.entity` / `*.routes` / `*.controller` (+ `*.service/logic/utils` opcional), montado en `/api/<feature>`. Compartido en `src/shared/` y `src/utils/`. Prueba manual en `*.http` por módulo.
* Errores → `error-handler.middleware.ts` (antes del 404 `{ message: 'Not Found' }`).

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
- Sin MySQL local (ver "Entorno") los tests fallan al importar `orm.ts`; en ese caso al menos correr
  `pnpm lint && pnpm build` y avisar que los tests no se ejecutaron.

## Convenciones de código

* Comentarios en español, solo para el *porqué*. Las referencias `BE-NN` que ya existen en `src/` son anteriores a la regla de no citar issues en código: no agregar nuevas y quitarlas al tocar ese archivo.
* Workflows de CI: secrets solo en `env:` del step, nunca expandidos en `run:` (Sonar S7636); nunca `npx`, usar `pnpm exec` (S6505/S8543).

## MCPs

`opencode.json` (OpenCode) y `.mcp.json` (Claude Code) declaran los mismos servers, sin credenciales. Hoy: `mercadopago`, autenticado con el Access Token de la cuenta de **prueba** leído de la variable de entorno `MERCADOPAGO_ACCESS_TOKEN`, exportada en la shell que lanza la herramienta (ninguna de las dos lee el `.env` del repo para esto).

## Referencias

Metodología, gates, roles TDD, sesiones y E2E: única fuente en el `AGENTS.md` de `MyRacing-DevOps` (carpeta hermana `../MyRacing-DevOps/`). Roles del pipeline en `.claude/agents/` y `.opencode/agents/`: copias generadas desde `docs/roles/` de DevOps (`scripts/generar-agentes.sh`), no se editan a mano. Plantillas de issue y PR en `.github/`, copiadas desde DevOps. Skills vendoreadas en `.agents/skills/` (cargar solo si aplica); tests solo con Vitest + supertest.

Tablero Kanban `MyRacing`: al abrir la PR contra `develop`, la issue pasa a **In review** (flujo completo en `README.md`).
