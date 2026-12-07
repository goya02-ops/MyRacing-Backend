import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from '../race/race.entity.js';
import { Simulator } from '../simulator/simulator.entity.js';
import { Category } from '../category/category.entity.js';
import { Circuit } from '../circuit/circuit.entity.js';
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

function tokenFor(owner: User): string {
  return TokenService.generateAccessToken({
    id: owner.id,
    userName: owner.userName,
    type: UserType.COMMON,
  } as User);
}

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

interface CombinationSummary {
  id: number;
  circuit: string;
  category: string;
  simulator: string;
}

interface RaceUserBody {
  id: number;
  race: { id: number; combination: unknown };
}

// seedCatalog solo devuelve ids: los nombres se leen de la base para
// comparar contra los valores reales sembrados.
async function readCombinationSummary(
  catalog: CatalogIds,
  combinationId: number,
): Promise<CombinationSummary> {
  const em = orm.em.fork();
  const [circuit, category, simulator] = await Promise.all([
    em.findOneOrFail(Circuit, { id: catalog.circuitId }),
    em.findOneOrFail(Category, { id: catalog.categoryId }),
    em.findOneOrFail(Simulator, { id: catalog.simulatorId }),
  ]);
  return {
    id: combinationId,
    circuit: circuit.denomination,
    category: category.denomination,
    simulator: simulator.name,
  };
}

// El front muestra circuito, categoria y simulador de cada inscripcion: la
// combinacion debe llegar resuelta, no como un id suelto.
describe('race-user.routes: la inscripcion devuelve la combinacion con circuito, categoria y simulador', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let registeredRaceId: number;
  let openRaceId: number;
  let user: User;
  let raceUserId: number;
  let expectedCombination: CombinationSummary;

  function findSeeded(body: RaceUserBody[]): RaceUserBody | undefined {
    return body.find((raceUser) => raceUser.id === raceUserId);
  }

  beforeAll(async () => {
    catalog = await seedCatalog('rucombo');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;
    const registeredRace = await seedRace(
      combinationId,
      new Date('2026-01-01T02:00:00.000Z'),
      new Date('2026-01-01T01:45:00.000Z'),
    );
    registeredRaceId = registeredRace.id!;
    // Carrera aparte para el POST: la inscripcion es unica por (usuario, carrera).
    const openRace = await seedRace(
      combinationId,
      new Date('2026-01-01T03:00:00.000Z'),
      new Date('2026-01-01T02:45:00.000Z'),
    );
    openRaceId = openRace.id!;
    user = await seedUser('rucombo');

    const em = orm.em.fork();
    const raceUser = em.create(RaceUser, {
      registrationDateTime: new Date(),
      race: em.getReference(Race, registeredRaceId),
      user: em.getReference(User, user.id!),
    });
    await em.flush();
    raceUserId = raceUser.id!;

    expectedCombination = await readCombinationSummary(catalog, combinationId);
  });

  afterAll(async () => {
    const em = orm.em.fork();
    await em.nativeDelete(RaceUser, { user: user.id });
    await em.nativeDelete(Race, { id: [registeredRaceId, openRaceId] });
    await em.nativeDelete(Combination, { id: combinationId });
    await em.nativeDelete(User, { id: user.id });
    await cleanupCatalog(catalog);
  });

  it('GET /api/race-users incluye la combinacion completa en la pagina del registro', async () => {
    // El listado ordena por id ASC: el offset es la cantidad de registros
    // previos, asi la pagina incluye el sembrado aunque haya otros datos.
    const offset = await orm.em.fork().count(RaceUser, { id: { $lt: raceUserId } });

    const res = await request(app)
      .get('/api/race-users')
      .query({ limit: 1, offset })
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    const seeded = findSeeded(res.body.data);
    expect(seeded?.race.combination).toEqual(expectedCombination);
  });

  it('GET /api/race-users/:id devuelve la combinacion completa', async () => {
    const res = await request(app)
      .get(`/api/race-users/${raceUserId}`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data.race.combination).toEqual(expectedCombination);
  });

  it('GET /api/race-users/by-user devuelve la combinacion completa', async () => {
    const res = await request(app)
      .get('/api/race-users/by-user')
      .query({ userId: user.id })
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    const seeded = findSeeded(res.body.data);
    expect(seeded?.race.combination).toEqual(expectedCombination);
  });

  it('GET /api/race-users/my-races devuelve la combinacion completa', async () => {
    const res = await request(app)
      .get('/api/race-users/my-races')
      .set('Authorization', `Bearer ${tokenFor(user)}`);

    expect(res.status).toBe(200);
    const seeded = findSeeded(res.body.data);
    expect(seeded?.race.combination).toEqual(expectedCombination);
  });

  it('POST /api/race-users responde la inscripcion creada con la combinacion completa', async () => {
    const res = await request(app)
      .post('/api/race-users')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ userId: user.id, raceId: openRaceId });

    expect(res.status).toBe(201);
    expect(res.body.data.race.id).toBe(openRaceId);
    expect(res.body.data.race.combination).toEqual(expectedCombination);
  });
});

// Con varias inscripciones de combinaciones distintas, cada una debe traer
// su propia combinacion: un solo catalogo no detecta datos cruzados.
describe('race-user.routes: cada inscripcion devuelve su propia combinacion', () => {
  const RACE_TIMES = [
    { raceDateTime: '2026-01-01T02:00:00.000Z', deadline: '2026-01-01T01:45:00.000Z' },
    { raceDateTime: '2026-01-01T03:00:00.000Z', deadline: '2026-01-01T02:45:00.000Z' },
  ];
  const catalogs: CatalogIds[] = [];
  const combinationIds: number[] = [];
  const raceIds: number[] = [];
  const expectedByRaceUserId = new Map<number, CombinationSummary>();
  let user: User;

  function combinationsOf(body: RaceUserBody[]): Map<number, unknown> {
    const seeded = body.filter((raceUser) => expectedByRaceUserId.has(raceUser.id));
    return new Map(seeded.map((raceUser) => [raceUser.id, raceUser.race.combination]));
  }

  beforeAll(async () => {
    user = await seedUser('rucombos');
    for (const [index, times] of RACE_TIMES.entries()) {
      const catalog = await seedCatalog(`rucombos${index}`);
      catalogs.push(catalog);
      const combination = await seedCombination(catalog);
      combinationIds.push(combination.id!);
      const race = await seedRace(
        combination.id!,
        new Date(times.raceDateTime),
        new Date(times.deadline),
      );
      raceIds.push(race.id!);

      const em = orm.em.fork();
      const raceUser = em.create(RaceUser, {
        registrationDateTime: new Date(),
        race: em.getReference(Race, race.id!),
        user: em.getReference(User, user.id!),
      });
      await em.flush();
      expectedByRaceUserId.set(
        raceUser.id!,
        await readCombinationSummary(catalog, combination.id!),
      );
    }
  });

  afterAll(async () => {
    const em = orm.em.fork();
    await em.nativeDelete(RaceUser, { user: user.id });
    await em.nativeDelete(Race, { id: raceIds });
    await em.nativeDelete(Combination, { id: combinationIds });
    await em.nativeDelete(User, { id: user.id });
    for (const catalog of catalogs) {
      await cleanupCatalog(catalog);
    }
  });

  it('GET /api/race-users/by-user asocia cada inscripcion con su combinacion', async () => {
    const res = await request(app)
      .get('/api/race-users/by-user')
      .query({ userId: user.id })
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(combinationsOf(res.body.data)).toEqual(expectedByRaceUserId);
  });

  it('GET /api/race-users asocia cada inscripcion de la pagina con su combinacion', async () => {
    // Otros archivos de test pueden insertar inscripciones en paralelo: la
    // pagina cubre todo el rango de ids sembrados, no solo dos filas.
    const seededIds = [...expectedByRaceUserId.keys()];
    const em = orm.em.fork();
    const offset = await em.count(RaceUser, { id: { $lt: Math.min(...seededIds) } });
    const limit = await em.count(RaceUser, {
      id: { $gte: Math.min(...seededIds), $lte: Math.max(...seededIds) },
    });

    const res = await request(app)
      .get('/api/race-users')
      .query({ limit, offset })
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(combinationsOf(res.body.data)).toEqual(expectedByRaceUserId);
  });
});
