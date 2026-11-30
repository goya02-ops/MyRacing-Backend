import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { User, UserType } from '../user/user.entity.js';
import { TokenService } from './token.service.js';

// BE-57: tras resetear la contraseña, los refresh tokens emitidos antes del
// reset deben quedar revocados (ya no pueden emitir access tokens).
describe('POST /api/auth/reset-password (BE-57)', () => {
  const suffix = `be57_${Date.now()}`;
  const email = `${suffix}@example.com`;
  const oldPassword = 'oldpass123';
  const newPassword = 'newpass123';
  let userId: number;

  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { email });
  });

  it('revoca los refresh tokens previos al reset', async () => {
    const em = orm.em.fork();
    const user = em.create(User, {
      userName: suffix,
      realName: 'BE-57 user',
      email,
      password: await bcrypt.hash(oldPassword, 10),
      type: UserType.COMMON,
    });
    await em.persistAndFlush(user);
    userId = user.id!;

    const login = await request(app)
      .post('/api/auth/login')
      .send({ emailOrUsername: email, password: oldPassword });
    expect(login.status).toBe(200);
    const refreshToken = login.body.refreshToken as string;
    expect(refreshToken).toBeTypeOf('string');

    // Antes del reset el refresh token funciona.
    const before = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(before.status).toBe(200);

    const resetToken = TokenService.createResetToken(userId);
    const reset = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: resetToken, newPassword });
    expect(reset.status).toBe(200);

    // Después del reset el refresh token viejo queda revocado.
    const after = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(after.status).toBe(403);

    // El password viejo ya no sirve y el nuevo sí.
    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ emailOrUsername: email, password: oldPassword });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ emailOrUsername: email, password: newPassword });
    expect(newLogin.status).toBe(200);
  });
});
