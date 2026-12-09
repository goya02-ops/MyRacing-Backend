# MyRacing - Backend API

Este repositorio contiene el servicio de API REST desarrollado en Node.js y TypeScript para la plataforma MyRacing. Gestiona la lógica de negocio, la persistencia de datos y la autenticación.

## Integrantes

- Chiesa, Máximo
- Goya, Santiago
- Marini, Luciano
- Teglia, Lisandro

---

## Tablero Kanban

Las issues de los repos se siguen en el tablero **MyRacing** de GitHub
Projects. Además de actualizar la issue, cada integrante mueve su tarjeta
cuando cambia de estado:

| Columna | Cuándo |
| ------- | ------ |
| **Backlog** | Sin priorizar, o bloqueada (etiqueta `bloqueada` + comentario `Bloqueada por #N`). |
| **Ready** | Lista para tomar, sin bloqueos. |
| **In progress** | Al empezar a trabajarla, o cuando la revisión deja correcciones pendientes. |
| **In review** | Al terminar y abrir la PR contra `develop`. |
| **Done** | Al mergearse la PR. Cerrar la issue a mano: contra `develop` no se cierra sola. |

Al mergear una issue que bloquea a otras, sacarles la etiqueta `bloqueada` a
las que quedan libres y pasarlas a **Ready**.

---

## 🛠️ Tecnologías Clave

- **Lenguaje:** Node.js / TypeScript
- **Framework:** Express.js
- **ORM:** MikroORM
- **Base de Datos:** MySQL
- **Autenticación:** JWT (JSON Web Tokens)
- **Gestor de Paquetes:** pnpm
- **Dev Runtime:** tsx (hot reload sin compilación)

---

## 🚀 Instalación y Ejecución

### Formas de levantar

Hay dos opciones, documentadas en el README de
[`MyRacing-DevOps`](https://github.com/goya02-ops/MyRacing-DevOps#formas-de-levantar-el-proyecto):

- **(A) Local por consola** (recomendada para iterar): MySQL con
  `compose.dev.yaml` de DevOps y `pnpm dev` acá. Son los pasos de abajo.
- **(B) Todo en Docker**: desde DevOps, `cp .env.example .env` (completar
  JWT y token de MP) y después `docker compose up --build` levanta MySQL,
  backend y frontend con hot reload. No necesita Node ni pnpm locales.

### 1. Requisitos Previos

- **Node.js:** v22.
- **pnpm:** v12, fijado en `packageManager` de `package.json`. Con `corepack enable` se resuelve solo.
- **MySQL 8:** en desarrollo se levanta con `docker compose -f compose.dev.yaml up -d` desde el repo `MyRacing-DevOps` (puerto `3307`, base `myracing`).

### 2. Obtener el Código e Instalar Dependencias

1.  **Clonar y Acceder:**
    ```bash
    git clone [URL_DEL_REPOSITORIO_BACKEND]
    cd myracing-backend
    ```
2.  **Instalar Dependencias:**
    ```bash
    pnpm install
    ```

### 3. Configuración del Entorno (`.env`)

Copiar `.env.example` a `.env` en la raíz del proyecto y completar los valores (base de datos, secretos JWT, Access Token de prueba de Mercado Pago y URLs):

```bash
cp .env.example .env
```

`DB_USER` (`adminMyRacing` en dev) y `DB_PASSWORD` son obligatorios y deben coincidir con los del `.env` de DevOps: si falta alguno, el backend no arranca.

Opcional: `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD` crean un usuario admin al arrancar si todavía no existe (hay que definir las dos; password de al menos 8 caracteres).

### 4. Preparar la Base de Datos

El proyecto utiliza **MikroORM** para la gestión del esquema.

1.  **Crear la Base de Datos:** Asegurarse de que la base de datos configurada en `DB_NAME` exista en tu servidor MySQL.
2.  **Sincronizar el Esquema (Crear/Actualizar Tablas):**
    El arranque (`src/server.ts`) llama a `await syncSchema()` al inicio, que automáticamente crea o actualiza las tablas necesarias en la base de datos.

### 5. Ejecutar el Proyecto

```bash
pnpm dev      # Desarrollo con tsx (hot reload)
pnpm build    # Compilar TypeScript
pnpm start    # Producción
```
