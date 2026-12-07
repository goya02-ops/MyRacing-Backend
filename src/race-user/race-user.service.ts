/**
 * Servicio de lógica de negocio para RaceUser.
 */

import type { Loaded } from '@mikro-orm/mysql';
import { orm } from '../shared/orm.js';
import type { Pagination } from '../shared/pagination.js';
import { RaceUser } from './race-user.entity.js';
import { User } from '../user/user.entity.js';
import { Race } from '../race/race.entity.js';
import type {
  RaceUserAddRequest,
  RaceUserUpdateRequest,
  RaceUserResponse,
  RaceCombinationSummary,
} from './race-user.types.js';
import { logger } from '../shared/logger.js';

// La respuesta incluye los nombres de circuito, categoría y simulador de la
// combinación: se cargan en la misma consulta para no resolverlos uno por uno.
const RACE_USER_POPULATE = [
  'user',
  'race.combination.circuitVersion.circuit',
  'race.combination.circuitVersion.simulator',
  'race.combination.categoryVersion.category',
] as const;

type PopulatedRaceUser = Loaded<RaceUser, (typeof RACE_USER_POPULATE)[number]>;

export async function getAllRaceUsers(
  pagination: Pagination,
): Promise<{ data: RaceUserResponse[]; total: number }> {
  const em = orm.em;
  const [raceUsers, total] = await em.findAndCount(
    RaceUser,
    {},
    {
      populate: RACE_USER_POPULATE,
      orderBy: { id: 'ASC' },
      limit: pagination.limit,
      offset: pagination.offset,
    },
  );
  return { data: raceUsers.map(mapToResponse), total };
}

export async function getOneRaceUser(id: number): Promise<RaceUserResponse | null> {
  const em = orm.em;
  const raceUser = await em.findOne(RaceUser, { id }, { populate: RACE_USER_POPULATE });
  return raceUser ? mapToResponse(raceUser) : null;
}

export async function addRaceUser(data: RaceUserAddRequest): Promise<{ success: boolean; data?: RaceUserResponse; error?: string }> {
  const em = orm.em;
  const userId = Number(data.userId);
  const raceId = Number(data.raceId);

  if (isNaN(userId) || isNaN(raceId)) {
    return { success: false, error: 'User ID and Race ID are required' };
  }

  const user = await em.findOne(User, { id: userId });
  if (!user) {
    return { success: false, error: 'User not found' };
  }

  const race = await em.findOne(Race, { id: raceId });
  if (!race) {
    return { success: false, error: 'Race not found' };
  }

  const existing = await em.findOne(RaceUser, { user: userId, race: raceId });
  if (existing) {
    logger.warn('User already registered for this race', { userId, raceId });
    return { success: false, error: 'User already registered for this race' };
  }

  const raceUser = em.create(RaceUser, {
    user,
    race,
    registrationDateTime: new Date(),
  });

  await em.flush();
  logger.info('Race user created', { raceUserId: raceUser.id, userId, raceId });

  const populated = await em.populate(raceUser, RACE_USER_POPULATE);
  return { success: true, data: mapToResponse(populated) };
}

export async function updateRaceUser(id: number, data: RaceUserUpdateRequest): Promise<{ success: boolean; error?: string }> {
  const em = orm.em;
  const raceUser = await em.findOne(RaceUser, { id });
  
  if (!raceUser) {
    return { success: false, error: 'RaceUser not found' };
  }

  em.assign(raceUser, data);
  await em.flush();
  logger.info('Race user updated', { raceUserId: id });

  return { success: true };
}

export async function removeRaceUser(id: number, requestingUserId: number, isAdmin: boolean): Promise<{ success: boolean; error?: string }> {
  const em = orm.em;
  const raceUser = await em.findOne(RaceUser, { id }, { populate: ['user'] });

  if (!raceUser) {
    return { success: false, error: 'RaceUser not found' };
  }

  if (!isAdmin && raceUser.user.id !== requestingUserId) {
    logger.warn('Unauthorized delete attempt', { requestingUserId, raceUserId: id });
    return { success: false, error: 'Unauthorized to delete this race user' };
  }

  await em.removeAndFlush(raceUser);
  logger.info('Race user deleted', { raceUserId: id });

  return { success: true };
}

export async function getRaceUsersByUser(userId: number): Promise<RaceUserResponse[]> {
  const em = orm.em;
  const raceUsers = await em.find(RaceUser, { user: userId }, { populate: RACE_USER_POPULATE });
  return raceUsers.map(mapToResponse);
}

function mapCombination(
  combination: PopulatedRaceUser['race']['combination'],
): RaceCombinationSummary {
  // El simulador se toma de la versión de circuito: el alta de combinaciones
  // exige que coincida con el de la versión de categoría.
  return {
    id: combination.id!,
    circuit: combination.circuitVersion.circuit.denomination,
    category: combination.categoryVersion.category.denomination,
    simulator: combination.circuitVersion.simulator.name,
  };
}

function mapToResponse(raceUser: PopulatedRaceUser): RaceUserResponse {
  return {
    id: raceUser.id!,
    startPosition: raceUser.startPosition,
    finishPosition: raceUser.finishPosition,
    registrationDateTime: raceUser.registrationDateTime,
    user: {
      id: raceUser.user.id!,
      userName: raceUser.user.userName,
      realName: raceUser.user.realName,
      email: raceUser.user.email,
      type: raceUser.user.type as string,
    },
    race: {
      id: raceUser.race.id!,
      raceDateTime: raceUser.race.raceDateTime,
      registrationDeadline: raceUser.race.registrationDeadline,
      combination: mapCombination(raceUser.race.combination),
    },
  };
}