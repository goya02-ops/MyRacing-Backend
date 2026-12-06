import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from './race.entity.js';
import { RaceUser } from '../race-user/race-user.entity.js';
import { User } from '../user/user.entity.js';
import {
  adminToken,
  seedCatalog,
  cleanupCatalog,
  seedCombination,
  seedRace,
  seedUser,
  type CatalogIds,
} from '../test/fixtures.js';

// La ruta by-combination es publica (la usa la home sin login): no puede
// exponer quien esta inscripto, solo cuantos.
interface PublicRace {
  id: number;
  registeredCount?: unknown;
  [key: string]: unknown;
}

interface CurrentRacesBody {
  data: {
    limitPrev: number;
    limitNext: number;
    previousRaces: PublicRace[];
    nextRaces: PublicRace[];
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DEADLINE_OFFSET_MS = 15 * 60 * 1000;

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * DAY_MS);
}

describe('race.routes: GET publico de carreras por combinacion', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let futureWithTwoId: number;
  let futureEmptyId: number;
  let pastWithOneId: number;
  const userIds: number[] = [];

  async function register(raceId: number, userId: number): Promise<void> {
    const em = orm.em.fork();
    em.create(RaceUser, {
      registrationDateTime: new Date(),
      race: em.getReference(Race, raceId),
      user: em.getReference(User, userId),
    });
    await em.flush();
  }

  async function seedRaceAt(raceDateTime: Date): Promise<number> {
    const race = await seedRace(
      combinationId,
      raceDateTime,
      new Date(raceDateTime.getTime() - DEADLINE_OFFSET_MS),
    );
    return race.id!;
  }

  beforeAll(async () => {
    catalog = await seedCatalog('racepub');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;

    futureWithTwoId = await seedRaceAt(daysFromNow(2));
    futureEmptyId = await seedRaceAt(daysFromNow(3));
    pastWithOneId = await seedRaceAt(daysFromNow(-2));

    for (let i = 0; i < 2; i += 1) {
      const user = await seedUser('racepub');
      userIds.push(user.id!);
    }
    await register(futureWithTwoId, userIds[0]);
    await register(futureWithTwoId, userIds[1]);
    await register(pastWithOneId, userIds[0]);
  });

  afterAll(async () => {
    const em = orm.em.fork();
    const raceIds = [futureWithTwoId, futureEmptyId, pastWithOneId];
    await em.nativeDelete(RaceUser, { race: { $in: raceIds } });
    await em.nativeDelete(Race, { id: { $in: raceIds } });
    await em.nativeDelete(Combination, { id: combinationId });
    await em.nativeDelete(User, { id: { $in: userIds } });
    await cleanupCatalog(catalog);
  });

  async function getPublic(
    previousLimit: string,
    nextLimit: string,
  ): Promise<{ status: number; body: CurrentRacesBody }> {
    const res = await request(app).get(
      `/api/races/by-combination/${combinationId}/${previousLimit}/${nextLimit}`,
    );
    return { status: res.status, body: res.body as CurrentRacesBody };
  }

  function findRace(races: PublicRace[], id: number): PublicRace {
    const race = races.find((candidate) => candidate.id === id);
    if (!race) {
      throw new Error(`La carrera ${id} no vino en la respuesta`);
    }
    return race;
  }

  it('1. responde 200 sin token', async () => {
    const { status } = await getPublic('5', '5');
    expect(status).toBe(200);
  });

  it('2. ninguna carrera expone la lista de inscriptos (raceUsers)', async () => {
    const { body } = await getPublic('5', '5');
    const races = [...body.data.previousRaces, ...body.data.nextRaces];

    expect(races.length).toBe(3);
    for (const race of races) {
      expect(race).not.toHaveProperty('raceUsers');
    }
  });

  it('3. cada carrera informa registeredCount con la cantidad de inscriptos', async () => {
    const { body } = await getPublic('5', '5');
    const { previousRaces, nextRaces } = body.data;

    expect(findRace(nextRaces, futureWithTwoId).registeredCount).toBe(2);
    expect(findRace(nextRaces, futureEmptyId).registeredCount).toBe(0);
    expect(findRace(previousRaces, pastWithOneId).registeredCount).toBe(1);
  });

  it('4. limites enormes se acotan a 50', async () => {
    const { status, body } = await getPublic('999', '999');
    expect(status).toBe(200);
    expect(body.data.limitPrev).toBe(50);
    expect(body.data.limitNext).toBe(50);
  });

  it('5. limites no numericos caen al default 5', async () => {
    const { status, body } = await getPublic('abc', 'abc');
    expect(status).toBe(200);
    expect(body.data.limitPrev).toBe(5);
    expect(body.data.limitNext).toBe(5);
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

describe('race.routes: IDs malformados responden 400', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let raceId: number;

  const RACE_AT = new Date('2026-01-01T02:00:00.000Z');
  const DEADLINE = new Date('2026-01-01T01:45:00.000Z');

  function auth(req: request.Test): request.Test {
    return req.set('Authorization', `Bearer ${adminToken()}`);
  }

  function expectBadRequest(res: request.Response): void {
    expect(res.status).toBe(400);
    expect(res.body.message).toBeTypeOf('string');
  }

  // Cada caso arranca con su propia carrera: si el DELETE trunca el ID, borra
  // el registro real y el resto de los casos no puede depender de el.
  async function seedOwnRace(): Promise<number> {
    const race = await seedRace(combinationId, RACE_AT, DEADLINE);
    return race.id!;
  }

  beforeAll(async () => {
    catalog = await seedCatalog('raceids');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;
    raceId = await seedOwnRace();
  });

  afterAll(async () => {
    const em = orm.em.fork();
    // Tambien barre las carreras que un POST mal validado haya creado.
    await em.nativeDelete(Race, { combination: combinationId });
    await em.nativeDelete(Combination, { id: combinationId });
    await cleanupCatalog(catalog);
  });

  it.each(MALFORMED_IDS)('GET /api/races/:id con $label → 400', async ({ build }) => {
    const res = await auth(request(app).get(`/api/races/${build(raceId)}`));
    expectBadRequest(res);
  });

  it.each(MALFORMED_IDS)('PUT /api/races/:id con $label → 400', async ({ build }) => {
    const res = await auth(
      request(app).put(`/api/races/${build(raceId)}`),
    ).send({ description: 'no deberia actualizarse' });
    expectBadRequest(res);
  });

  it.each(MALFORMED_IDS)('DELETE /api/races/:id con $label → 400', async ({ build }) => {
    const ownRaceId = await seedOwnRace();
    const res = await auth(request(app).delete(`/api/races/${build(ownRaceId)}`));
    expectBadRequest(res);
  });

  it.each(MALFORMED_IDS)(
    'GET /api/races/by-combination/:combination con $label → 400',
    async ({ build }) => {
      const res = await request(app).get(
        `/api/races/by-combination/${build(combinationId)}`,
      );
      expectBadRequest(res);
    },
  );

  it.each([
    { label: 'decimal', build: (id: number) => `${id}.5` },
    { label: 'sufijo de letras', build: (id: number) => `${id}abc` },
  ])('POST /api/races con combination $label en el body → 400', async ({ build }) => {
    const res = await auth(request(app).post('/api/races')).send({
      raceDateTime: RACE_AT.toISOString(),
      registrationDeadline: DEADLINE.toISOString(),
      combination: build(combinationId),
    });
    expectBadRequest(res);
  });

  it('PUT /api/races/:id con combination con sufijo de letras en el body → 400', async () => {
    const res = await auth(request(app).put(`/api/races/${raceId}`)).send({
      combination: `${combinationId}abc`,
    });
    expectBadRequest(res);
  });
});
