import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { User } from '../user/user.entity.js';

const suffix = `${Date.now()}`;
const email = `be52_${suffix}@example.com`;
const userName = `be52_${suffix}`;

// BE-52: el registro público no debe permitir escalar privilegios enviando
// `type: 'admin'`. El rol se fuerza a común; los admins se crean por la ruta
// administrativa.
describe('POST /api/auth/register (BE-52)', () => {
  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { email });
  });

  it('ignora type=admin y crea un usuario común', async () => {
    const res = await request(app).post('/api/auth/register').send({
      userName,
      realName: 'Be 52',
      email,
      password: 'password123',
      type: 'admin',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.user.type).toBe('common');
  });
});
