import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { JWT_SECRET } from '../shared/config.js';
import { Membership } from './membership.entity.js';
import { MembershipService } from './membership.service.js';

// BE-10: `/current_membership` devuelve la membresía más reciente (limit 1) y
// responde 404 cuando no hay ninguna configurada.
describe('GET /api/membership/current_membership (BE-10)', () => {
  const token = jwt.sign(
    { id: 1, userName: 'test-admin', type: 'admin' },
    JWT_SECRET,
  );
  const ids: number[] = [];
  let latestId: number;

  const getCurrent = () =>
    request(app)
      .get('/api/membership/current_membership')
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    const em = orm.em.fork();
    const older = em.create(Membership, {
      dateFrom: new Date('2999-01-01T00:00:00.000Z'),
      price: 1000,
    });
    const latest = em.create(Membership, {
      dateFrom: new Date('2999-06-01T00:00:00.000Z'),
      price: 2500,
    });
    await em.persistAndFlush([older, latest]);
    ids.push(older.id!, latest.id!);
    latestId = latest.id!;
  });

  afterAll(async () => {
    await orm.em.fork().nativeDelete(Membership, { id: { $in: ids } });
  });

  it('devuelve solo la membresía vigente más reciente', async () => {
    const res = await getCurrent();

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(latestId);
    expect(res.body.data.price).toBe(2500);
  });

  it('responde 404 cuando no hay membresía configurada', async () => {
    const spy = vi
      .spyOn(MembershipService, 'getCurrent')
      .mockResolvedValueOnce(undefined);

    const res = await getCurrent();

    expect(res.status).toBe(404);
    expect(res.body.message).toBeTypeOf('string');

    spy.mockRestore();
  });
});
