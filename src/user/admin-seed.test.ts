import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { AUTH_CONFIG } from '../auth/auth.constants.js';
import { User, UserType } from './user.entity.js';
import { seedAdmin, ADMIN_REAL_NAME } from './admin-seed.js';

// El seed del admin toma email y password de variables de entorno al arrancar.
// Este archivo hace un solo login para no chocar con el limitador de login
// (5 intentos por IP cada 15 minutos).

const INCOMPLETE_CONFIG_ERROR = /SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD/;
const INVALID_EMAIL_ERROR = /SEED_ADMIN_EMAIL inválido/;
const INVALID_PASSWORD_ERROR = /SEED_ADMIN_PASSWORD inválida/;

const createdEmails: string[] = [];

function uniqueAdminEmail(): string {
  const email = `admin-seed-${randomUUID().slice(0, 8)}@test.com`;
  createdEmails.push(email);
  return email;
}

function uniquePassword(): string {
  return `Admin_${randomUUID().slice(0, 8)}`;
}

async function findUsersByEmail(email: string): Promise<User[]> {
  return orm.em.fork().find(User, { email });
}

// Otros archivos de test crean usuarios en paralelo: contar todos los usuarios
// sería inestable. Solo el seed crea usuarios con este realName.
async function countSeededAdmins(): Promise<number> {
  return orm.em.fork().count(User, { realName: ADMIN_REAL_NAME });
}

describe('seedAdmin: alta del usuario admin desde variables de entorno', () => {
  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { email: { $in: createdEmails } });
  });

  describe('configuración ausente o incompleta', () => {
    it('sin email ni password no hace nada', async () => {
      const usersBefore = await countSeededAdmins();

      await expect(seedAdmin({})).resolves.toBeUndefined();

      expect(await countSeededAdmins()).toBe(usersBefore);
    });

    it('con email y password vacíos no hace nada', async () => {
      const usersBefore = await countSeededAdmins();

      await expect(
        seedAdmin({ email: '', password: '' }),
      ).resolves.toBeUndefined();

      expect(await countSeededAdmins()).toBe(usersBefore);
    });

    it('con email pero sin password lanza error y no crea el usuario', async () => {
      const email = uniqueAdminEmail();

      await expect(seedAdmin({ email })).rejects.toThrow(
        INCOMPLETE_CONFIG_ERROR,
      );

      expect(await findUsersByEmail(email)).toHaveLength(0);
    });

    it('con password pero sin email lanza error y no crea ningún usuario', async () => {
      const usersBefore = await countSeededAdmins();

      await expect(seedAdmin({ password: uniquePassword() })).rejects.toThrow(
        INCOMPLETE_CONFIG_ERROR,
      );

      expect(await countSeededAdmins()).toBe(usersBefore);
    });
  });

  describe('validación de credenciales', () => {
    it('con email de formato inválido lanza error y no crea el usuario', async () => {
      const invalidEmail = `admin-seed-${randomUUID().slice(0, 8)}-sin-arroba`;
      createdEmails.push(invalidEmail);

      await expect(
        seedAdmin({ email: invalidEmail, password: uniquePassword() }),
      ).rejects.toThrow(INVALID_EMAIL_ERROR);

      expect(await findUsersByEmail(invalidEmail)).toHaveLength(0);
    });

    it('con password más corta que el mínimo lanza error y no crea el usuario', async () => {
      const email = uniqueAdminEmail();
      const shortPassword = 'x'.repeat(AUTH_CONFIG.MIN_PASSWORD_LENGTH - 1);

      await expect(
        seedAdmin({ email, password: shortPassword }),
      ).rejects.toThrow(INVALID_PASSWORD_ERROR);

      expect(await findUsersByEmail(email)).toHaveLength(0);
    });

    it('con password de exactamente el largo mínimo crea el admin', async () => {
      const email = uniqueAdminEmail();
      const minLengthPassword = 'x'.repeat(AUTH_CONFIG.MIN_PASSWORD_LENGTH);

      await seedAdmin({ email, password: minLengthPassword });

      const users = await findUsersByEmail(email);
      expect(users).toHaveLength(1);
      expect(users[0].type).toBe(UserType.ADMIN);
    });
  });

  describe('alta del admin', () => {
    it('crea un usuario admin con el email como userName y la password hasheada', async () => {
      const email = uniqueAdminEmail();
      const password = uniquePassword();

      await seedAdmin({ email, password });

      const users = await findUsersByEmail(email);
      expect(users).toHaveLength(1);
      const [admin] = users;
      expect(admin.type).toBe(UserType.ADMIN);
      expect(admin.userName).toBe(email);
      expect(admin.realName).toBe(ADMIN_REAL_NAME);
      expect(admin.password).not.toBe(password);
      await expect(bcrypt.compare(password, admin.password)).resolves.toBe(
        true,
      );
    });

    it('el admin creado puede iniciar sesión con su email y password', async () => {
      const email = uniqueAdminEmail();
      const password = uniquePassword();
      await seedAdmin({ email, password });

      const res = await request(app)
        .post('/api/auth/login')
        .send({ emailOrUsername: email, password });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTypeOf('string');
      expect(res.body.user.type).toBe(UserType.ADMIN);
    });
  });

  describe('admin ya existente', () => {
    it('correrlo dos veces deja un solo usuario y la password original sigue valiendo', async () => {
      const email = uniqueAdminEmail();
      const password = uniquePassword();

      await seedAdmin({ email, password });
      await seedAdmin({ email, password });

      const users = await findUsersByEmail(email);
      expect(users).toHaveLength(1);
      await expect(bcrypt.compare(password, users[0].password)).resolves.toBe(
        true,
      );
    });

    it('una segunda llamada con otra password no cambia la password guardada', async () => {
      const email = uniqueAdminEmail();
      const originalPassword = uniquePassword();
      const otherPassword = uniquePassword();

      await seedAdmin({ email, password: originalPassword });
      await seedAdmin({ email, password: otherPassword });

      const users = await findUsersByEmail(email);
      expect(users).toHaveLength(1);
      await expect(
        bcrypt.compare(originalPassword, users[0].password),
      ).resolves.toBe(true);
      await expect(
        bcrypt.compare(otherPassword, users[0].password),
      ).resolves.toBe(false);
    });

    it('no modifica el tipo de un usuario existente con ese email', async () => {
      const email = uniqueAdminEmail();
      const em = orm.em.fork();
      const existing = em.create(User, {
        userName: `existente_${randomUUID().slice(0, 8)}`,
        realName: 'Usuario Existente',
        email,
        password: await bcrypt.hash(
          uniquePassword(),
          AUTH_CONFIG.BCRYPT_ROUNDS,
        ),
        type: UserType.COMMON,
      });
      await em.persistAndFlush(existing);

      await seedAdmin({ email, password: uniquePassword() });

      const users = await findUsersByEmail(email);
      expect(users).toHaveLength(1);
      expect(users[0].type).toBe(UserType.COMMON);
      expect(users[0].password).toBe(existing.password);
    });

    it('no crea el admin si otro usuario ya usa ese email como userName', async () => {
      const seedEmail = uniqueAdminEmail();
      const em = orm.em.fork();
      const existing = em.create(User, {
        userName: seedEmail,
        realName: 'Usuario Existente',
        email: uniqueAdminEmail(),
        password: await bcrypt.hash(
          uniquePassword(),
          AUTH_CONFIG.BCRYPT_ROUNDS,
        ),
        type: UserType.COMMON,
      });
      await em.persistAndFlush(existing);

      await seedAdmin({ email: seedEmail, password: uniquePassword() });

      expect(await findUsersByEmail(seedEmail)).toHaveLength(0);
      const usersWithUserName = await orm.em
        .fork()
        .find(User, { userName: seedEmail });
      expect(usersWithUserName).toHaveLength(1);
      expect(usersWithUserName[0].type).toBe(UserType.COMMON);
      expect(usersWithUserName[0].password).toBe(existing.password);
    });
  });
});
