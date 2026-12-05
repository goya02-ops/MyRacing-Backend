import { describe, it, expect, afterEach, vi } from 'vitest';
import { orm } from '../shared/orm.js';
import { RaceUser } from './race-user.entity.js';
import {
  getAllRaceUsers,
  getOneRaceUser,
  getRaceUsersByUser,
} from './race-user.service.js';

// BE-54: mapToResponse lee race.combination, por lo que el populate debe
// incluirla en las tres lecturas para evitar cargas perezosas por fila.
const populate = ['race', 'race.combination', 'user'];

describe('race-user.service: populate race.combination (BE-54)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('getAllRaceUsers popula race.combination', async () => {
    const spy = vi.spyOn(orm.em, 'findAndCount').mockResolvedValue([[], 0] as never);

    await getAllRaceUsers({ limit: 10, offset: 0 });

    expect(spy).toHaveBeenCalledWith(
      RaceUser,
      {},
      expect.objectContaining({ populate }),
    );
  });

  it('getOneRaceUser popula race.combination', async () => {
    const spy = vi.spyOn(orm.em, 'findOne').mockResolvedValue(null);

    await getOneRaceUser(1);

    expect(spy).toHaveBeenCalledWith(RaceUser, { id: 1 }, { populate });
  });

  it('getRaceUsersByUser popula race.combination', async () => {
    const spy = vi.spyOn(orm.em, 'find').mockResolvedValue([] as never);

    await getRaceUsersByUser(1);

    expect(spy).toHaveBeenCalledWith(RaceUser, { user: 1 }, { populate });
  });
});
