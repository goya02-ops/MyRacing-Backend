import { expect } from 'vitest';
import type { Response } from 'supertest';
import { orm } from '../shared/orm.js';
import { TokenService } from '../auth/token.service.js';
import { Simulator } from '../simulator/simulator.entity.js';
import { Category } from '../category/category.entity.js';
import { Circuit } from '../circuit/circuit.entity.js';
import { CategoryVersion } from '../category-version/category-version.entity.js';
import { CircuitVersion } from '../circuit-version/circuit-version.entity.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from '../race/race.entity.js';
import { RaceUser } from '../race-user/race-user.entity.js';
import { User, UserType } from '../user/user.entity.js';

// Helpers compartidos por los tests de integracion: evitan duplicar el armado
// del catalogo (Simulator/Category/Circuit + versiones) y el seed de
// combinaciones/carreras entre archivos de test.

// `authenticateToken` solo verifica la firma; `requireAdmin` exige type admin.
export function adminToken(): string {
  return TokenService.generateAccessToken({
    id: 1,
    userName: 'test-admin',
    type: UserType.ADMIN,
  } as User);
}

export interface CatalogIds {
  simulatorId: number;
  categoryId: number;
  circuitId: number;
  categoryVersionId: number;
  circuitVersionId: number;
}

// Contador en vez de Math.random para evitar S2245 y asegurar unicidad.
let seedSequence = 0;

function uniqueSuffix(tag: string): string {
  seedSequence += 1;
  return `${tag}_${Date.now()}_${seedSequence}`;
}

// Crea Simulator + Category + Circuit + sus versiones (mismo simulador para
// ambas versiones, como exige el POST de combinaciones).
export async function seedCatalog(tag: string): Promise<CatalogIds> {
  const em = orm.em.fork();
  const suffix = uniqueSuffix(tag);

  const simulator = em.create(Simulator, {
    name: `sim_${suffix}`,
    status: 'active',
  });
  const category = em.create(Category, {
    denomination: `cat_${suffix}`,
    description: `${tag} category`,
    abbreviation: 'TSTC',
  });
  const circuit = em.create(Circuit, {
    denomination: `cir_${suffix}`,
    description: `${tag} circuit`,
    abbreviation: 'TSTR',
  });
  await em.persistAndFlush([simulator, category, circuit]);

  const categoryVersion = em.create(CategoryVersion, {
    status: 'active',
    category,
    simulator,
  });
  const circuitVersion = em.create(CircuitVersion, {
    status: 'active',
    circuit,
    simulator,
  });
  await em.persistAndFlush([categoryVersion, circuitVersion]);

  return {
    simulatorId: simulator.id!,
    categoryId: category.id!,
    circuitId: circuit.id!,
    categoryVersionId: categoryVersion.id!,
    circuitVersionId: circuitVersion.id!,
  };
}

// nativeDelete en orden de dependencias (las carreras/combinaciones se borran
// en cada test, aca solo el catalogo).
export async function cleanupCatalog(ids: CatalogIds): Promise<void> {
  const em = orm.em.fork();
  await em.nativeDelete(CategoryVersion, { id: ids.categoryVersionId });
  await em.nativeDelete(CircuitVersion, { id: ids.circuitVersionId });
  await em.nativeDelete(Category, { id: ids.categoryId });
  await em.nativeDelete(Circuit, { id: ids.circuitId });
  await em.nativeDelete(Simulator, { id: ids.simulatorId });
}

export interface CombinationSeed {
  dateFrom?: Date;
  dateTo?: Date;
}

export async function seedCombination(
  ids: CatalogIds,
  seed: CombinationSeed = {},
): Promise<Combination> {
  const em = orm.em.fork();
  const combination = em.create(Combination, {
    dateFrom: seed.dateFrom ?? new Date('2026-01-01T00:00:00.000Z'),
    dateTo: seed.dateTo ?? new Date('2026-01-01T04:00:00.000Z'),
    lapsNumber: 3,
    raceIntervalMinutes: 60,
    obligatoryStopsQuantity: 1,
    userType: UserType.COMMON,
    categoryVersion: em.getReference(CategoryVersion, ids.categoryVersionId),
    circuitVersion: em.getReference(CircuitVersion, ids.circuitVersionId),
  });
  await em.persistAndFlush(combination);
  return combination;
}

export async function seedUser(
  tag: string,
  type: UserType = UserType.COMMON,
): Promise<User> {
  const em = orm.em.fork();
  const suffix = uniqueSuffix(tag);
  const user = em.create(User, {
    userName: `user_${suffix}`,
    realName: `${tag} user`,
    email: `${suffix}@example.com`,
    password: 'hashed',
    type,
  });
  await em.persistAndFlush(user);
  return user;
}

export async function seedRace(
  combinationId: number,
  raceDateTime: Date,
  registrationDeadline: Date,
): Promise<Race> {
  const em = orm.em.fork();
  const race = em.create(Race, {
    raceDateTime,
    registrationDeadline,
    combination: em.getReference(Combination, combinationId),
  });
  await em.persistAndFlush(race);
  return race;
}

// Inscribe directo en la base, sin pasar por el POST ni sus validaciones.
export async function seedRaceUser(raceId: number, userId: number): Promise<number> {
  const em = orm.em.fork();
  const raceUser = em.create(RaceUser, {
    registrationDateTime: new Date(),
    race: em.getReference(Race, raceId),
    user: em.getReference(User, userId),
  });
  await em.flush();
  return raceUser.id!;
}

// Un ID malformado que empieza con un ID real (ej. "12abc") no debe truncarse
// a ese registro: tiene que cortar con 400 antes de tocar la base.
export interface MalformedIdCase {
  label: string;
  build: (realId: number) => string;
}

export const MALFORMED_IDS: MalformedIdCase[] = [
  { label: 'decimal sobre un id real', build: (id) => `${id}.5` },
  { label: 'sufijo de letras sobre un id real', build: (id) => `${id}abc` },
  { label: 'solo letras', build: () => 'abc' },
  { label: 'cero', build: () => '0' },
  { label: 'negativo', build: () => '-1' },
  { label: 'fuera del rango de enteros seguros', build: () => '99999999999999999999' },
];

export function expectBadRequest(res: Response): void {
  expect(res.status).toBe(400);
  expect(res.body.message).toBeTypeOf('string');
}
