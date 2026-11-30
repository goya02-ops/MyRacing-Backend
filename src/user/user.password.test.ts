import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { JWT_SECRET } from '../shared/config.js';
import { User, UserType } from './user.entity.js';
import { RaceUser } from '../race-user/race-user.entity.js';
import { Race } from '../race/race.entity.js';
import { Combination } from '../combination/combination.entity.js';
import {
  adminToken,
  seedCatalog,
  cleanupCatalog,
  seedCombination,
  seedRace,
  type CatalogIds,
} from '../test/fixtures.js';

// BE-51: ningún endpoint de usuarios ni de race-user puede devolver el hash
// de la contraseña, y la ruta admin debe guardarla hasheada.
const suffix = `be51_${Date.now()}`;
const createdUserIds: number[] = [];
let seq = 0;

function userToken(user: User): string {
  return jwt.sign(
    { id: user.id, userName: user.userName, type: user.type },
    JWT_SECRET,
  );
}

async function createUser(
  overrides: Partial<{ password: string; type: UserType }> = {},
): Promise<User> {
  seq += 1;
  const em = orm.em.fork();
  const user = em.create(User, {
    userName: `${suffix}_${seq}`,
    realName: 'BE-51 user',
    email: `${suffix}_${seq}@example.com`,
    password: overrides.password ?? 'hashed',
    type: overrides.type ?? UserType.COMMON,
  });
  await em.persistAndFlush(user);
  createdUserIds.push(user.id!);
  return user;
}

function expectNoPassword(body: unknown): void {
  expect(JSON.stringify(body)).not.toContain('"password"');
}

describe('BE-51: passwords no se exponen ni se guardan en claro', () => {
  afterAll(async () => {
    const em = orm.em.fork();
    for (const id of createdUserIds) {
      await em.nativeDelete(User, { id });
    }
  });

  it('GET /api/users no incluye password', async () => {
    await createUser();
    const res = await request(app)
      .get('/api/users?limit=50')
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expectNoPassword(res.body);
  });

  it('GET /api/users/:id no incluye password', async () => {
    const user = await createUser();
    const res = await request(app)
      .get(`/api/users/${user.id}`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(user.id);
    expectNoPassword(res.body);
  });

  it('POST /api/users hashea el password y no lo devuelve', async () => {
    seq += 1;
    const plain = 'adminpass123';
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({
        userName: `${suffix}_admin_${seq}`,
        realName: 'Admin creado',
        email: `${suffix}_admin_${seq}@example.com`,
        password: plain,
        type: UserType.ADMIN,
      });

    expect(res.status).toBe(201);
    expectNoPassword(res.body);

    const id = res.body.data.id as number;
    createdUserIds.push(id);
    const stored = await orm.em.fork().findOneOrFail(User, { id });
    expect(stored.password).not.toBe(plain);
    expect(await bcrypt.compare(plain, stored.password)).toBe(true);
  });

  it('PUT /api/users/:id hashea el nuevo password y no lo devuelve', async () => {
    const user = await createUser();
    const plain = 'newadminpass123';
    const res = await request(app)
      .put(`/api/users/${user.id}`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ password: plain });

    expect(res.status).toBe(200);
    expectNoPassword(res.body);

    const stored = await orm.em.fork().findOneOrFail(User, { id: user.id });
    expect(stored.password).not.toBe(plain);
    expect(await bcrypt.compare(plain, stored.password)).toBe(true);
  });

  it('DELETE /api/users/:id no devuelve password', async () => {
    const user = await createUser();
    const res = await request(app)
      .delete(`/api/users/${user.id}`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expectNoPassword(res.body);
  });

  it('GET /api/users/me no devuelve password', async () => {
    const user = await createUser();
    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${userToken(user)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(user.id);
    expectNoPassword(res.body);
  });

  it('PUT /api/users/me hashea el password y no lo devuelve', async () => {
    const user = await createUser();
    const plain = 'newprofilepass123';
    const res = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${userToken(user)}`)
      .send({ password: plain });

    expect(res.status).toBe(200);
    expectNoPassword(res.body);

    const stored = await orm.em.fork().findOneOrFail(User, { id: user.id });
    expect(stored.password).not.toBe(plain);
    expect(await bcrypt.compare(plain, stored.password)).toBe(true);
  });

  describe('race-user', () => {
    let catalog: CatalogIds;
    let combinationId: number;
    let raceId: number;
    let userId: number;

    beforeAll(async () => {
      catalog = await seedCatalog('be51');
      const combination = await seedCombination(catalog);
      combinationId = combination.id!;
      const race = await seedRace(
        combination.id!,
        new Date('2026-01-01T02:00:00.000Z'),
        new Date('2026-01-01T01:45:00.000Z'),
      );
      raceId = race.id!;
      const user = await createUser({ password: 'racesecret' });
      userId = user.id!;

      const em = orm.em.fork();
      const raceUser = em.create(RaceUser, {
        user: em.getReference(User, userId),
        race: em.getReference(Race, raceId),
        registrationDateTime: new Date(),
      });
      await em.persistAndFlush(raceUser);
    });

    afterAll(async () => {
      const em = orm.em.fork();
      await em.nativeDelete(RaceUser, { race: raceId });
      await em.nativeDelete(Race, { id: raceId });
      await em.nativeDelete(Combination, { id: combinationId });
      await cleanupCatalog(catalog);
    });

    it('GET /api/race-users/by-user no incluye password del usuario', async () => {
      const res = await request(app)
        .get(`/api/race-users/by-user?userId=${userId}`)
        .set('Authorization', `Bearer ${adminToken()}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].user.id).toBe(userId);
      expectNoPassword(res.body);
    });
  });
});
