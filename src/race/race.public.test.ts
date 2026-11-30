import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from '../race/race.entity.js';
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

// BE-59: la lectura pública por combinación no debe poblar `raceUsers` ni
// filtrar datos de los inscriptos.
describe('GET /api/races/by-combination (BE-59)', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let pastRaceId: number;
  let futureRaceId: number;
  let userId: number;
  let userEmail: string;
  let userName: string;

  beforeAll(async () => {
    catalog = await seedCatalog('be59');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;

    const now = Date.now();
    const past = await seedRace(
      combinationId,
      new Date(now - 60 * 60 * 1000),
      new Date(now - 75 * 60 * 1000),
    );
    const future = await seedRace(
      combinationId,
      new Date(now + 60 * 60 * 1000),
      new Date(now + 45 * 60 * 1000),
    );
    pastRaceId = past.id!;
    futureRaceId = future.id!;

    const user = await seedUser('be59');
    userId = user.id!;
    userEmail = user.email;
    userName = user.userName;

    const em = orm.em.fork();
    const raceUser = em.create(RaceUser, {
      user: em.getReference(User, userId),
      race: em.getReference(Race, pastRaceId),
      registrationDateTime: new Date(),
    });
    await em.persistAndFlush(raceUser);
  });

  afterAll(async () => {
    const em = orm.em.fork();
    await em.nativeDelete(RaceUser, { race: { $in: [pastRaceId, futureRaceId] } });
    await em.nativeDelete(Race, { id: { $in: [pastRaceId, futureRaceId] } });
    await em.nativeDelete(Combination, { id: combinationId });
    await em.nativeDelete(User, { id: userId });
    await cleanupCatalog(catalog);
  });

  it('no devuelve los inscriptos ni datos de usuarios', async () => {
    const res = await request(app).get(
      `/api/races/by-combination/${combinationId}`,
    );

    expect(res.status).toBe(200);
    const races = [
      ...res.body.data.previousRaces,
      ...res.body.data.nextRaces,
    ] as Array<{ raceUsers?: unknown[] }>;
    expect(races.length).toBeGreaterThanOrEqual(2);

    for (const race of races) {
      expect(race.raceUsers ?? []).toHaveLength(0);
    }

    const body = JSON.stringify(res.body);
    expect(body).not.toContain(userEmail);
    expect(body).not.toContain(userName);
  });
});
