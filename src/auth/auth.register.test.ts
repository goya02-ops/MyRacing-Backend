import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { User, UserType } from '../user/user.entity.js';

// El limitador de registro admite pocas altas por IP y por hora; este archivo
// hace solo dos para no chocar con él (cada archivo de Vitest tiene su propia
// instancia en memoria del limitador).
const createdEmails: string[] = [];

function uniqueRegisterPayload(extra: Record<string, string> = {}) {
  const suffix = randomUUID().slice(0, 8);
  const email = `register-${suffix}@test.com`;
  createdEmails.push(email);
  return {
    userName: `reg_${suffix}`,
    realName: 'Usuario de Prueba',
    email,
    password: 'Password123!',
    ...extra,
  };
}

async function findPersistedUser(email: string): Promise<User> {
  return orm.em.fork().findOneOrFail(User, { email });
}

describe('POST /api/auth/register: tipo de usuario', () => {
  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { email: { $in: createdEmails } });
  });

  it('ignora type admin enviado en el body y crea el usuario como common', async () => {
    const payload = uniqueRegisterPayload({ type: UserType.ADMIN });

    const res = await request(app).post('/api/auth/register').send(payload);

    expect(res.status).toBe(201);
    expect(res.body.user.type).toBe(UserType.COMMON);
    const persisted = await findPersistedUser(payload.email);
    expect(persisted.type).toBe(UserType.COMMON);
  });

  it('sin type en el body crea el usuario como common', async () => {
    const payload = uniqueRegisterPayload();

    const res = await request(app).post('/api/auth/register').send(payload);

    expect(res.status).toBe(201);
    expect(res.body.user.type).toBe(UserType.COMMON);
    const persisted = await findPersistedUser(payload.email);
    expect(persisted.type).toBe(UserType.COMMON);
  });

  it('sin realName responde 400 en vez de 500', async () => {
    const { realName: _omitted, ...payload } = uniqueRegisterPayload();
    void _omitted;

    const res = await request(app).post('/api/auth/register').send(payload);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
