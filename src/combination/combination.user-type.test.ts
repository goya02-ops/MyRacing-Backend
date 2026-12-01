import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { Combination } from './combination.entity.js';
import { Race } from '../race/race.entity.js';
import { UserType } from '../user/user.entity.js';
import {
  adminToken,
  seedCatalog,
  cleanupCatalog,
  type CatalogIds,
} from '../test/fixtures.js';
import {
  isCombinationUserType,
  COMBINATION_USER_TYPES,
} from './combination.logic.js';

// Los únicos tipos de usuario válidos para una combinación son los del enum
// UserType sin `admin`. "Común"/"Premium" son solo texto de la UI del front.
describe('combination: userType restringido a common/premium', () => {
  let catalog: CatalogIds;

  beforeAll(async () => {
    catalog = await seedCatalog('comb_user_type');
  });

  afterAll(async () => {
    // Se borra por catalog (no por ids devueltos) para limpiar también lo que
    // un request inválido haya llegado a persistir. nativeDelete en orden de
    // dependencias: el cascade no dispara sin la colección `races` cargada.
    const em = orm.em.fork();
    const combinations = await em.find(Combination, {
      categoryVersion: catalog.categoryVersionId,
    });
    const ids = combinations.map((combination) => combination.id);
    if (ids.length > 0) {
      await em.nativeDelete(Race, { combination: { $in: ids } });
      await em.nativeDelete(Combination, { id: { $in: ids } });
    }
    await cleanupCatalog(catalog);
  });

  function payload(overrides: Record<string, unknown> = {}) {
    return {
      dateFrom: '2026-01-01T00:00:00.000Z',
      dateTo: '2026-01-01T01:00:00.000Z',
      lapsNumber: 3,
      obligatoryStopsQuantity: 1,
      userType: UserType.COMMON,
      raceIntervalMinutes: 60,
      categoryVersion: catalog.categoryVersionId,
      circuitVersion: catalog.circuitVersionId,
      ...overrides,
    };
  }

  // Acotado al catalog de este archivo: contar todas las combinaciones es
  // flaky con otros archivos de test creando las suyas en paralelo.
  async function countCombinations(): Promise<number> {
    return orm.em.fork().count(Combination, {
      categoryVersion: catalog.categoryVersionId,
    });
  }

  async function storedUserType(id: number): Promise<string> {
    const combination = await orm.em
      .fork()
      .findOneOrFail(Combination, { id });
    return combination.userType;
  }

  async function createCombination(): Promise<number> {
    const res = await request(app)
      .post('/api/combinations')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send(payload());
    expect(res.status).toBe(201);
    return res.body.data.id as number;
  }

  describe('isCombinationUserType (sin DB)', () => {
    it('solo acepta common y premium', () => {
      expect(COMBINATION_USER_TYPES).toEqual([
        UserType.COMMON,
        UserType.PREMIUM,
      ]);
    });

    it.each([UserType.COMMON, UserType.PREMIUM])('"%s" → true', (value) => {
      expect(isCombinationUserType(value)).toBe(true);
    });

    it.each([UserType.ADMIN, 'Común', 'Premium', 'COMMON', '', undefined, null, 1])(
      '%j → false',
      (value) => {
        expect(isCombinationUserType(value)).toBe(false);
      },
    );
  });

  describe('POST /api/combinations', () => {
    it.each([UserType.COMMON, UserType.PREMIUM])(
      'userType "%s" → 201 y persiste el mismo valor',
      async (userType) => {
        const res = await request(app)
          .post('/api/combinations')
          .set('Authorization', `Bearer ${adminToken()}`)
          .send(payload({ userType }));

        expect(res.status).toBe(201);
        expect(res.body.data.userType).toBe(userType);
        expect(await storedUserType(res.body.data.id as number)).toBe(userType);
      },
    );

    it.each(['Común', 'Premium', 'admin', ''])(
      'userType "%s" → 400 y no crea la combinación',
      async (userType) => {
        const before = await countCombinations();

        const res = await request(app)
          .post('/api/combinations')
          .set('Authorization', `Bearer ${adminToken()}`)
          .send(payload({ userType }));

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/userType/);
        expect(await countCombinations()).toBe(before);
      },
    );

    it('sin userType → 400 (campo obligatorio) y no crea la combinación', async () => {
      const before = await countCombinations();

      const res = await request(app)
        .post('/api/combinations')
        .set('Authorization', `Bearer ${adminToken()}`)
        .send(payload({ userType: undefined }));

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/userType/);
      expect(await countCombinations()).toBe(before);
    });
  });

  describe('PUT /api/combinations/:id', () => {
    it('userType "Premium" → 400 y el valor guardado no cambia', async () => {
      const id = await createCombination();

      const res = await request(app)
        .put(`/api/combinations/${id}`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send(payload({ userType: 'Premium' }));

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/userType/);
      expect(await storedUserType(id)).toBe(UserType.COMMON);
    });
  });

  describe('PATCH /api/combinations/:id', () => {
    it('userType "Premium" → 400 y el valor guardado no cambia', async () => {
      const id = await createCombination();

      const res = await request(app)
        .patch(`/api/combinations/${id}`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({ userType: 'Premium' });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/userType/);
      expect(await storedUserType(id)).toBe(UserType.COMMON);
    });

    it('userType "premium" → 200 y persiste el cambio', async () => {
      const id = await createCombination();

      const res = await request(app)
        .patch(`/api/combinations/${id}`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({ userType: UserType.PREMIUM });

      expect(res.status).toBe(200);
      expect(await storedUserType(id)).toBe(UserType.PREMIUM);
    });

    it('sin userType (cambiando lapsNumber) → 200 y conserva el userType', async () => {
      const id = await createCombination();

      const res = await request(app)
        .patch(`/api/combinations/${id}`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({ lapsNumber: 5 });

      expect(res.status).toBe(200);
      expect(res.body.data.lapsNumber).toBe(5);
      expect(await storedUserType(id)).toBe(UserType.COMMON);
    });
  });
});
