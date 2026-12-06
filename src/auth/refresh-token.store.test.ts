import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { User, UserType } from '../user/user.entity.js';
import { AUTH_CONFIG } from './auth.constants.js';
import { RefreshToken } from './refresh-token.entity.js';
import { RefreshTokenStore } from './refresh-token.store.js';
import { TokenService } from './token.service.js';

const PASSWORD = 'Password123!';

describe('RefreshTokenStore (MySQL)', () => {
  let user: User;

  beforeAll(async () => {
    const suffix = randomUUID().slice(0, 8);
    const em = orm.em.fork();
    user = em.create(User, {
      userName: `rt_${suffix}`,
      realName: 'Refresh Test',
      email: `rt-${suffix}@test.com`,
      password: await bcrypt.hash(PASSWORD, AUTH_CONFIG.BCRYPT_ROUNDS),
      type: UserType.COMMON,
    });
    await em.persistAndFlush(user);
  });

  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { id: user.id! });
  });

  it('persiste token hasheado en DB y valida login -> refresh -> logout', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ emailOrUsername: user.email, password: PASSWORD });

    expect(loginRes.status).toBe(200);
    const refreshToken = loginRes.body.refreshToken as string;
    expect(refreshToken).toEqual(expect.any(String));

    const persisted = await orm.em
      .fork()
      .findOne(RefreshToken, { tokenHash: TokenService.hashToken(refreshToken) });
    expect(persisted).not.toBeNull();
    expect(persisted?.tokenHash).not.toBe(refreshToken);

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toEqual(expect.any(String));

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .send({ refreshToken });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken });
    expect(afterLogout.status).toBe(403);
  });

  it('rechaza y purga refresh tokens expirados de la DB', async () => {
    const expiredToken = TokenService.generateRefreshToken(user);
    await RefreshTokenStore.save(
      expiredToken,
      user.id!,
      new Date(Date.now() - 1000),
    );

    expect(await RefreshTokenStore.has(expiredToken)).toBe(false);
    const remaining = await orm.em
      .fork()
      .findOne(RefreshToken, { tokenHash: TokenService.hashToken(expiredToken) });
    expect(remaining).toBeNull();
  });
});
