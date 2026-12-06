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

// Un ID malformado que empieza con un ID real (ej. "12abc") no debe truncarse
// a ese registro: tiene que cortar con 400 antes de tocar la base.
interface MalformedIdCase {
  label: string;
  build: (realId: number) => string;
}

const MALFORMED_IDS: MalformedIdCase[] = [
  { label: 'decimal sobre un id real', build: (id) => `${id}.5` },
  { label: 'sufijo de letras sobre un id real', build: (id) => `${id}abc` },
  { label: 'solo letras', build: () => 'abc' },
  { label: 'cero', build: () => '0' },
  { label: 'negativo', build: () => '-1' },
  { label: 'fuera del rango de enteros seguros', build: () => '99999999999999999999' },
];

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

  function expectBadRequest(res: request.Response): void {
    expect(res.status).toBe(400);
    expect(res.body.message).toBeTypeOf('string');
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

  it.each(MALFORMED_IDS)('GET /api/race-users/:id con $label → 400', async ({ build }) => {
    raceUserId = await ensureRegistered();
    const res = await request(app)
      .get(`/api/race-users/${build(raceUserId)}`)
      .set('Authorization', `Bearer ${adminToken()}`);
    expectBadRequest(res);
  });

  it.each(MALFORMED_IDS)('PUT /api/race-users/:id con $label → 400', async ({ build }) => {
    raceUserId = await ensureRegistered();
    const res = await request(app)
      .put(`/api/race-users/${build(raceUserId)}`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ startPosition: 3 });
    expectBadRequest(res);
  });

  it.each(MALFORMED_IDS)('DELETE /api/race-users/:id con $label → 400', async ({ build }) => {
    raceUserId = await ensureRegistered();
    const res = await request(app)
      .delete(`/api/race-users/${build(raceUserId)}`)
      .set('Authorization', `Bearer ${adminToken()}`);
    expectBadRequest(res);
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
