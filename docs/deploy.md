# Deploy del backend (Railway)

El deploy a producción sale del workflow `.github/workflows/deploy.yml`,
disparado por `workflow_run` cuando el CI de `main` termina en verde. El
workflow verifica el Quality Gate de SonarCloud y luego ejecuta
`railway up --service "$RAILWAY_SERVICE" --detach`.

## Variables y secrets requeridos

- Secret `RAILWAY_TOKEN`: token de Railway con permiso para desplegar el
  servicio `MyRacing-Backend` en el proyecto `MyRacings_Backend`.
- Secret `SONAR_TOKEN`: token de SonarCloud para consultar el Quality Gate.
- Variable de repositorio `RAILWAY_SERVICE`: nombre o ID del servicio en
  Railway. Valor actual: `MyRacing-Backend`.

## Variables de entorno del servicio (Railway)

Configurar en ambos entornos (`preview` y `production`) del servicio
`MyRacing-Backend`:

- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- `JWT_SECRET`, `JWT_REFRESH_SECRET`
- `MERCADOPAGO_ACCESS_TOKEN`
- `URL_FRONTEND`, `URL_BACKEND`, `URL_WEBHOOK_MP`
- `CORS_ALLOWED_ORIGINS` (obligatoria; fail-closed si falta). Ver
  `.env.example` para el formato con patrones.

`CORS_ALLOWED_ORIGINS` ya está seteada en `preview`. Pendiente setearla en
`production` antes del primer release.

## Duplicación con la integración Git de Railway

Railway tiene integración Git configurada (fuente `goya02-ops/MyRacing-Backend`,
rama `main`) que despliega automáticamente al mergear a `main`. Si se deja
activa, cada merge a `main` despliega dos veces: una por la integración y
otra por Actions.

Decisión: el deploy de producción sale **solo** de Actions, para que el gate
de Quality Gate sea obligatorio. Para evitar el duplicado, deshabilitar el
auto-deploy por Git en el entorno `production` del servicio en el dashboard
de Railway (Service → Settings → Source → desactivar auto-deploy en
`production`), dejando la integración solo para `preview`.

## Primer run real

1. Mergear `develop` → `main` y taguear `vX.Y.Z`.
2. Verificar que el workflow `Deploy` corre en `main` y pasa los pasos
   `SonarCloud Quality Gate` y `Deploy a producción (Railway)`.
3. Confirmar en Railway que el deploy nuevo aparece con el commit de release.
4. Si falla, revisar `RAILWAY_TOKEN`/`RAILWAY_SERVICE` y los logs del run.
