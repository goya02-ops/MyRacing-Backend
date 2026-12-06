import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from '../race/race.entity.js';
import { RaceUser } from './race-user.entity.js';
import { User, UserType } from '../user/user.entity.js';
import { TokenService } from '../auth/token.service.js';
import {
  adminToken,
  seedCatalog,
  cleanupCatalog,
  seedCombination,
  seedRace,
  seedUser,
  type CatalogIds,
  MALFORMED_IDS,
  expectBadRequest,
} from '../test/fixtures.js';

// El POST respondia 201 con `data: undefined`. Debe devolver el recurso creado
// (id, user.id y race.id).
describe('race-user.routes: POST /api/race-users', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let raceId: number;
  let userId: number;

  beforeAll(async () => {
    catalog = await seedCatalog('rupost');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;
    const race = await seedRace(
      combination.id!,
      new Date('2026-01-01T02:00:00.000Z'),
      new Date('2026-01-01T01:45:00.000Z'),
    );
    raceId = race.id!;
    const user = await seedUser('rupost');
    userId = user.id!;
  });

  afterAll(async () => {
    const em = orm.em.fork();
    await em.nativeDelete(RaceUser, { race: raceId });
    await em.nativeDelete(Race, { id: raceId });
    await em.nativeDelete(Combination, { id: combinationId });
    await em.nativeDelete(User, { id: userId });
    await cleanupCatalog(catalog);
  });

  it('1. 201 responde data con el race-user creado (id, user.id y race.id)', async () => {
    const res = await request(app)
      .post('/api/race-users')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ userId, raceId });

    expect(res.status).toBe(201);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.id).toBeTypeOf('number');
    expect(res.body.data.user.id).toBe(userId);
    expect(res.body.data.race.id).toBe(raceId);
  });

  it('2. 409 al registrar dos veces el mismo usuario en la misma carrera', async () => {
    const res = await request(app)
      .post('/api/race-users')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ userId, raceId });

    expect(res.status).toBe(409);
  });
});

describe('race-user.routes: IDs malformados responden 400', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let raceId: number;
  let user: User;
  let raceUserId: number;

  function tokenFor(owner: User): string {
    return TokenService.generateAccessToken({
      id: owner.id,
      userName: owner.userName,
      type: UserType.COMMON,
    } as User);
  }

  // Cada DELETE arranca con su propia inscripcion: si el ID se trunca, borra
  // el registro real y el resto de los casos no puede depender de el.
  async function registerUser(): Promise<number> {
    const em = orm.em.fork();
    const raceUser = em.create(RaceUser, {
      registrationDateTime: new Date(),
      race: em.getReference(Race, raceId),
      user: em.getReference(User, user.id!),
    });
    await em.flush();
    return raceUser.id!;
  }

  // La inscripcion es unica por (usuario, carrera): se recrea si un caso
  // anterior la borro al truncar el ID.
  async function ensureRegistered(): Promise<number> {
    const existing = await orm.em
      .fork()
      .findOne(RaceUser, { race: raceId, user: user.id! });
    return existing?.id ?? registerUser();
  }

  beforeAll(async () => {
    catalog = await seedCatalog('ruids');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;
    const race = await seedRace(
      combinationId,
      new Date('2026-01-01T02:00:00.000Z'),
      new Date('2026-01-01T01:45:00.000Z'),
    );
    raceId = race.id!;
    user = await seedUser('ruids');
    raceUserId = await registerUser();
  });

  afterAll(async () => {
    const em = orm.em.fork();
    await em.nativeDelete(RaceUser, { race: raceId });
    await em.nativeDelete(Race, { id: raceId });
    await em.nativeDelete(Combination, { id: combinationId });
    await em.nativeDelete(User, { id: user.id });
    await cleanupCatalog(catalog);
  });

  // Las rutas admin por ID comparten el mismo contrato: 400 antes de tocar la base.
  const ADMIN_BY_ID_REQUESTS = [
    { method: 'GET', send: (path: string) => request(app).get(path) },
    { method: 'PUT', send: (path: string) => request(app).put(path).send({ startPosition: 3 }) },
    { method: 'DELETE', send: (path: string) => request(app).delete(path) },
  ];

  describe.each(ADMIN_BY_ID_REQUESTS)('$method /api/race-users/:id', ({ send }) => {
    it.each(MALFORMED_IDS)('con $label → 400', async ({ build }) => {
      raceUserId = await ensureRegistered();
      const res = await send(`/api/race-users/${build(raceUserId)}`).set(
        'Authorization',
        `Bearer ${adminToken()}`,
      );
      expectBadRequest(res);
    });
  });

  it.each(MALFORMED_IDS)(
    'DELETE /api/race-users/self/:raceId con $label → 400',
    async ({ build }) => {
      await ensureRegistered();
      const res = await request(app)
        .delete(`/api/race-users/self/${build(raceId)}`)
        .set('Authorization', `Bearer ${tokenFor(user)}`);
      expectBadRequest(res);
    },
  );

  it('GET /api/race-users/by-user con userId no numerico → 400', async () => {
    const res = await request(app)
      .get('/api/race-users/by-user')
      .query({ userId: 'abc' })
      .set('Authorization', `Bearer ${adminToken()}`);
    expectBadRequest(res);
  });
});
