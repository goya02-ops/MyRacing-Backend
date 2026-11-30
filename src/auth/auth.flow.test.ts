import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { User } from '../user/user.entity.js';

// BE-4: flujo completo register → login → refresh → logout.
const suffix = `be4_${Date.now()}`;
const email = `${suffix}@example.com`;
const userName = suffix;
const password = 'password123';

describe('Auth flow (BE-4)', () => {
  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { email });
  });

  it('register → login → refresh → logout', async () => {
    const register = await request(app).post('/api/auth/register').send({
      userName,
      realName: 'BE-4 user',
      email,
      password,
    });
    expect(register.status).toBe(201);
    expect(register.body.success).toBe(true);
    const refreshToken = register.body.refreshToken as string;
    expect(refreshToken).toBeTypeOf('string');

    const login = await request(app).post('/api/auth/login').send({
      emailOrUsername: email,
      password,
    });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeTypeOf('string');
    expect(login.body.refreshToken).toBeTypeOf('string');

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(refresh.status).toBe(200);
    expect(refresh.body.accessToken).toBeTypeOf('string');

    const logout = await request(app)
      .post('/api/auth/logout')
      .send({ refreshToken: login.body.refreshToken });
    expect(logout.status).toBe(200);

    // Después del logout el refresh token queda revocado.
    const after = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });
    expect(after.status).toBe(403);
  });
});
