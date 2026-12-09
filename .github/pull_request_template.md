<!--
Abrí el PR como draft. Pasalo a "Ready for review" cuando el checklist esté
completo y los checks en verde. Nunca incluyas credenciales ni valores de un .env.
-->

## Issue

Closes #<número> <!-- Sin issue (chore/docs/setup): explicá el motivo en una línea. -->

## Nivel de proceso

<!-- Completo | Ligero | Sin pipeline (ver docs/roles/README.md de MyRacing-DevOps) -->

## Qué cambia

-

## Cómo se verificó

<!-- Pegá la salida de los comandos (resumen de lint, build y tests), no una afirmación. -->

```text

```

## Contrato de la API

<!-- "No cambia", o el link al PR de MyRacing-DevOps que modificó docs/contratos/openapi.yaml. -->

## Checklist

- [ ] La rama sale de `develop` (en DevOps, de `main`) y el PR apunta ahí.
- [ ] Commits atómicos con prefijo convencional (`feat:`, `fix:`, `test:`, `refactor:`, `chore:`, `docs:`).
- [ ] Gates del repo en verde localmente (tabla "Verificación" del `AGENTS.md` de DevOps).
- [ ] Tests que cubren el cambio (niveles completo y ligero) y veredicto APROBADO del `juez` (nivel completo).
- [ ] Contrato actualizado antes, si el cambio lo toca.
- [ ] Nota de traspaso creada o borrada en `docs/traspasos/` de DevOps, si corresponde.
- [ ] Sin credenciales, tokens ni valores de `.env` en el diff.
