import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { JWT_SECRET } from '../shared/config.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from '../race/race.entity.js';
import { RaceUser } from './race-user.entity.js';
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

// BE-7: un usuario común no puede eliminar la inscripción de otro (403),
// pero sí la propia; un admin puede eliminar cualquiera.
describe('Autorización en DELETE /api/race-users (BE-7)', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let raceId: number;
  let ownerId: number;
  let attackerId: number;
  let raceUserId: number;

  const attackerToken = () =>
    jwt.sign({ id: attackerId, userName: 'attacker', type: 'common' }, JWT_SECRET);

  beforeAll(async () => {
    catalog = await seedCatalog('be7');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;
    const race = await seedRace(
      combination.id!,
      new Date('2026-01-01T02:00:00.000Z'),
      new Date('2026-01-01T01:45:00.000Z'),
    );
    raceId = race.id!;

    const owner = await seedUser('be7owner');
    const attacker = await seedUser('be7attacker');
    ownerId = owner.id!;
    attackerId = attacker.id!;

    const em = orm.em.fork();
    const ru = em.create(RaceUser, {
      user: em.getReference(User, ownerId),
      race: em.getReference(Race, raceId),
      registrationDateTime: new Date(),
    });
    await em.persistAndFlush(ru);
    raceUserId = ru.id!;
  });

  afterAll(async () => {
    const em = orm.em.fork();
    await em.nativeDelete(RaceUser, { id: raceUserId });
    await em.nativeDelete(Race, { id: raceId });
    await em.nativeDelete(Combination, { id: combinationId });
    await em.nativeDelete(User, { id: { $in: [ownerId, attackerId] } });
    await cleanupCatalog(catalog);
  });

  it('403 si un usuario común intenta eliminar la inscripción de otro', async () => {
    const res = await request(app)
      .delete(`/api/race-users/${raceUserId}`)
      .set('Authorization', `Bearer ${attackerToken()}`);

    expect(res.status).toBe(403);
  });

  it('200 si un admin elimina cualquier inscripción', async () => {
    const res = await request(app)
      .delete(`/api/race-users/${raceUserId}`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
  });
});
