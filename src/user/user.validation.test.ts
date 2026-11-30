import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { JWT_SECRET } from '../shared/config.js';
import { User } from './user.entity.js';

// BE-9: validaciones de usuario (email duplicado, password corto, etc.).
const token = jwt.sign({ id: 1, userName: 'test-admin', type: 'admin' }, JWT_SECRET);
const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

const suffix = `be9_${Date.now()}`;
const email = `${suffix}@example.com`;
const userName = `${suffix}_name`;
const createdIds: number[] = [];

describe('Validaciones de usuario (BE-9)', () => {
  beforeAll(async () => {
    const res = await auth(
      request(app).post('/api/users').send({
        userName,
        realName: 'BE-9 user',
        email,
        password: 'password123',
        type: 'common',
      }),
    );
    expect(res.status).toBe(201);
    createdIds.push(res.body.data.id);
  });

  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { id: { $in: createdIds } });
  });

  it('rechaza email duplicado con 400', async () => {
    const res = await auth(
      request(app).post('/api/users').send({
        userName: `${suffix}_dup`,
        realName: 'dup',
        email,
        password: 'password123',
        type: 'common',
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rechaza password corto con 400', async () => {
    const res = await auth(
      request(app).post('/api/users').send({
        userName: `${suffix}_short`,
        realName: 'short',
        email: `${suffix}_short@example.com`,
        password: 'abc',
        type: 'common',
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rechaza email inválido con 400', async () => {
    const res = await auth(
      request(app).post('/api/users').send({
        userName: `${suffix}_bademail`,
        realName: 'bademail',
        email: 'no-es-email',
        password: 'password123',
        type: 'common',
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rechaza userName corto con 400', async () => {
    const res = await auth(
      request(app).post('/api/users').send({
        userName: 'ab',
        realName: 'shortname',
        email: `${suffix}_shortname@example.com`,
        password: 'password123',
        type: 'common',
      }),
    );
    expect(res.status).toBe(400);
  });
});
