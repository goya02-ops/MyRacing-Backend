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

* Imports ESM con extensión `.js` (`./race.logic.js` aunque el archivo sea `race.logic.ts`).
* Entidades `*.entity.ts` con alta explícita en `src/shared/orm.ts` (sin globs): si no se agrega, no se registra.
* `src/shared/orm.ts` conecta con top-level await: importarlo exige MySQL alcanzable; usa `dbName: DB_NAME`.
* `src/server.ts` llama a `syncSchema()` (sin migraciones). Nunca `dev`/`start` contra DB productiva.
* `src/app.ts` solo exporta `app` (sin `listen` ni `syncSchema`) para supertest; `reflect-metadata` va primero.
* Todo request corre en `RequestContext.create(orm.em)`: usar `orm.em` del contexto y `em.flush()`.
* `src/shared/config.ts` falla al importar si faltan `JWT_SECRET`/`JWT_REFRESH_SECRET` (o son iguales) o `DB_USER`/`DB_PASSWORD`. `BREVO_API_KEY`/`FROM_EMAIL` son opcionales.
* `BaseEntity` da id `number` autoincremental (sin UUID ni timestamps).

## Entorno

Ver `.env.example`: `DB_*`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `MERCADOPAGO_ACCESS_TOKEN`, `URL_FRONTEND/BACKEND/WEBHOOK_MP`; opcionales `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (crean el admin inicial al arrancar si no existe).
* El admin semilla es un usuario de la app, distinto del usuario de MySQL (`DB_USER`). El E2E del front se loguea con él: cambiar los nombres de `SEED_ADMIN_*`, el rol o el momento en que se crea rompe ese E2E. Ese cambio se trabaja en dos issues: la del backend y una del front, bloqueada por la primera, que adapta el E2E.
* Dev: cualquier MySQL 8 en el puerto **3307**, base `myracing`, usuario `adminMyRacing`. `DB_USER`/`DB_PASSWORD` son obligatorios y sin default: el arranque falla si faltan. Con Docker, exportando antes `MYSQL_PASSWORD` (igual a `DB_PASSWORD`) y `MYSQL_ROOT_PASSWORD` en la shell:
  ```bash
  docker run -d --name myracing-mysql -p 3307:3306 -e MYSQL_DATABASE=myracing -e MYSQL_USER=adminMyRacing -e MYSQL_PASSWORD -e MYSQL_ROOT_PASSWORD mysql:8.0
  ```
* **Nunca** agregar un `Dockerfile` acá: Railway lo usaría para el deploy en vez del buildpack.
* CI (`.github/workflows/ci.yml`): MySQL efímera con `docker run` → puerto **3306** (sin `services:`; secrets solo vía `env:` del step, nunca en `run:`). Checks: `Secrets scan` (gitleaks sobre los commits nuevos), `Lint`, `Build`, `Tests` y `SonarCloud scan` en `develop` y `main`; `Coverage` y `Quality Gate (proyecto)` solo en `main`. El análisis de Sonar corre desde CI con `sonar-project.properties` para importar la cobertura.

## Contrato de la API

`docs/contrato/openapi.yaml` es la fuente de verdad de la API. Un cambio de ruta, auth, body, respuesta o error actualiza el contrato en el mismo PR.

## Estructura

* `src/<feature>/`: `*.entity` / `*.routes` / `*.controller` (+ `*.service/logic/utils` opcional), montado en `/api/...` (el prefijo exacto, a veces en plural, está en `src/app.ts`). Compartido en `src/shared/` y `src/utils/`. Prueba manual en `*.http` por módulo.
* Errores → `error-handler.middleware.ts` (antes del 404 `{ message: 'Not Found' }`).

## Arquitectura (flujo de un request)

`server.ts` (`syncSchema()` + `listen`) → `app.ts` → middlewares globales
(`express.json`, CORS con whitelist de `URL_FRONTEND`, `RequestContext`) →
router `/api/...` → `authenticateToken` / `requireAdmin` (si aplica) →
`sanitize<X>Input` → controller → service → MikroORM (`orm.em`).

- **Routes** (`*.routes.ts`): solo cablean middlewares y controller. Auth en
  `src/auth/auth.middleware.ts` (`authenticateToken` lee `Authorization: Bearer`,
  401 sin token o con token inválido; `requireAdmin` exige `type === 'admin'`).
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

## Metodología

### TDD y roles
- Test en rojo → código mínimo en verde → refactor → todo verde. En código existente, tests de caracterización primero.
- tester: escribe primero el test que falla y verifica ejecutando, no afirmando.
- programador: código mínimo para pasar a verde, refactor y commits atómicos.
- juez: solo lectura. Veredicto APROBADO o CAMBIOS con archivo:línea. La legibilidad es criterio de veto.
- Los subagentes no pushean ni abren PRs.

### Qué se testea
- Sí: lógica de negocio, validaciones, endpoints, permisos y cada bug corregido (el test reproduce el bug antes del fix).
- No: configuración, variables de entorno, cableado (montaje de rutas, alta de entidades, arranque) ni infraestructura (CI, Docker). No se escriben tests de relleno para subir la cobertura: esos archivos están fuera del cálculo (`sonar.coverage.exclusions` y `coverage.exclude` de `vitest.config.ts`, con la misma lista). Los tests de CI que ya existen (`ci-gate.test.ts`) se mantienen.
- El nivel Sin pipeline no agrega tests.
- Cobertura total ≥80% solo en el release `develop` → `main`. En `develop`, Sonar mide la cobertura del código nuevo del PR.
- El E2E vive en el front y cubre solo los flujos críticos; acá los endpoints se prueban con supertest.

### Niveles de proceso
- Completo (lógica de negocio, pagos, auth, contrato): tester → programador → tester → juez. Máximo 3 rondas de juez; después se escala a una persona.
- Ligero (CRUD, validaciones, UI con tests existentes): tester → programador, con gates verdes antes del PR.
- Sin pipeline (docs, configuración, CI, dependencias): cambio directo con gates verdes.
- El nivel se indica en el issue y en la descripción del PR.

### Ramas y commits
- feature/<id>-<tema> para issues, chore/<tema> para el resto, siempre desde develop.
- Commits atómicos y convencionales (feat:, fix:, test:, refactor:, chore:), en español.
- Prohibido referenciar issues en código, comentarios o nombres de tests: solo en commits, PRs e issues.

### PRs y merge
- Los agentes pueden pushear solo a su rama. Abren el PR como draft y lo pasan a listo cuando los checks están en verde, siempre con confirmación de una persona.
- develop: sin aprobaciones, alcanza con los checks en verde. main (releases): 2 aprobaciones de integrantes distintos del autor.
- El merge lo hace una persona con el botón. Sin auto-merge. Ningún agente mergea.
- Si un check obligatorio falla, no se mergea.

### Permisos de los agentes
- Sin confirmación: leer, correr tests, lint, build y el stack de dev, commitear y pushear a su rama.
- Con confirmación de una persona: abrir PR, push a develop o main, force push, borrar ramas, dependencias nuevas, cambios en CI, .github o Docker, escrituras en Railway o Vercel, leer o escribir .env.
- Nunca escribir credenciales en archivos versionados ni en el chat.

### Definición de terminado
PR mergeado con checks verdes, rama borrada, worktree eliminado si se usó, contrato actualizado si cambió, issue cerrada en el Kanban.

## Convenciones de código

* Comentarios en español, solo para el *porqué*. Las referencias `BE-NN` que ya existen en `src/` son anteriores a la regla de no citar issues en código: no agregar nuevas y quitarlas al tocar ese archivo.
* Workflows de CI: secrets solo en `env:` del step, nunca expandidos en `run:` (Sonar S7636); nunca `npx`, usar `pnpm exec` (S6505/S8543).

## MCPs

`opencode.json` (OpenCode) y `.mcp.json` (Claude Code) declaran los mismos servers, sin credenciales. Hoy: `mercadopago`, autenticado con el Access Token de la cuenta de **prueba** leído de la variable de entorno `MERCADOPAGO_ACCESS_TOKEN`, exportada en la shell que lanza la herramienta (ninguna de las dos lee el `.env` del repo para esto).

## Referencias

Roles del pipeline en `.claude/agents/` (Claude Code) y `.opencode/agents/` (OpenCode): el frontmatter difiere y el cuerpo tiene que ser el mismo (`src/shared/agent-roles.test.ts`). Skills vendoreadas en `.agents/skills/` (cargar solo si aplica); tests solo con Vitest + supertest.

Tablero Kanban `MyRacing`: al abrir la PR contra `develop`, la issue pasa a **In review** (flujo completo en `README.md`).
