import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { User, UserType } from '../user/user.entity.js';
import { AUTH_CONFIG } from './auth.constants.js';
import { TokenService } from './token.service.js';

// Los usuarios se crean directo en la DB para no pasar por el limitador de
// registro; el token de reset se pide al TokenService porque el real viaja
// por email.
const PASSWORD = 'Password123!';
const NEW_PASSWORD = 'NuevaPassword456!';
const createdEmails: string[] = [];

interface LoggedUser {
  id: number;
  refreshToken: string;
}

async function createUserAndLogin(tag: string): Promise<LoggedUser> {
  const suffix = randomUUID().slice(0, 8);
  const email = `${tag}-${suffix}@test.com`;
  createdEmails.push(email);

  const em = orm.em.fork();
  const user = em.create(User, {
    userName: `${tag}_${suffix}`,
    realName: 'Usuario de Prueba',
    email,
    password: await bcrypt.hash(PASSWORD, AUTH_CONFIG.BCRYPT_ROUNDS),
    type: UserType.COMMON,
  });
  await em.flush();

  const res = await request(app)
    .post('/api/auth/login')
    .send({ emailOrUsername: email, password: PASSWORD });
  expect(res.status).toBe(200);

  return { id: user.id as number, refreshToken: res.body.refreshToken };
}

async function resetPassword(userId: number): Promise<void> {
  const token = TokenService.createResetToken(userId);
  const res = await request(app)
    .post('/api/auth/reset-password')
    .send({ token, newPassword: NEW_PASSWORD });
  expect(res.status).toBe(200);
}

function refresh(refreshToken: string) {
  return request(app).post('/api/auth/refresh').send({ refreshToken });
}

describe('POST /api/auth/reset-password: revocación de refresh tokens', () => {
  let resetter: LoggedUser;
  let bystander: LoggedUser;

  beforeAll(async () => {
    resetter = await createUserAndLogin('reset');
    bystander = await createUserAndLogin('bystander');
    await resetPassword(resetter.id);
  });

  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { email: { $in: createdEmails } });
  });

  it('rechaza el refresh token emitido antes del reset', async () => {
    const res = await refresh(resetter.refreshToken);

    expect(res.status).toBe(403);
    expect(res.body.accessToken).toBeUndefined();
  });

  it('no revoca el refresh token de otro usuario', async () => {
    const res = await refresh(bystander.refreshToken);

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
  });

  it('rechaza con 400 una nueva contraseña menor a 8 caracteres', async () => {
    const token = TokenService.createResetToken(bystander.id);
    const res = await request(app)
      .post('/api/auth/reset-password')
      .send({ token, newPassword: '123' });

    expect(res.status).toBe(400);
    TokenService.removeResetToken(token);
  });
});
