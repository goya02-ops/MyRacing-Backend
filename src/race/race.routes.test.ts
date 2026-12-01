import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from './race.entity.js';
import { RaceUser } from '../race-user/race-user.entity.js';
import { User } from '../user/user.entity.js';
import {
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
