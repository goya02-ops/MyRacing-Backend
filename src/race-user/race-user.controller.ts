
import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.middleware.js';
import { handleControllerError } from '../shared/error.util.js';
import {
  addRaceUser,
  getAllRaceUsers,
  getOneRaceUser,
  updateRaceUser,
  removeRaceUser,
  getRaceUsersByUser,
} from './race-user.service.js';
import { sanitizeRaceUserInput, parseSanitizedInput } from './race-user.utils.js';
import { parsePagination } from '../shared/pagination.js';
import { parseIdParam } from '../utils/validations.js';

export async function getAll(req: Request, res: Response): Promise<void> {
  try {
    const pagination = parsePagination(req.query);
    const { data, total } = await getAllRaceUsers(pagination);
    res.status(200).json({
      message: 'Find all race users',
      data,
      total,
      limit: pagination.limit,
      offset: pagination.offset,
    });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export async function getOne(req: Request, res: Response): Promise<void> {
  try {
    const id = parseIdParam(req.params.id);
    if (id === null) {
      res.status(400).json({ message: 'ID inválido' });
      return;
    }
    const data = await getOneRaceUser(id);
    
    if (!data) {
      res.status(404).json({ message: 'Race user not found' });
      return;
    }
    
    res.status(200).json({ message: 'Race user found', data });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export async function add(req: Request, res: Response): Promise<void> {
  try {
    const input = sanitizeRaceUserInput(req);
    const { userId, raceId } = parseSanitizedInput(input);
    
    const result = await addRaceUser({ userId, raceId });
    
    if (!result.success) {
      if (result.error === 'User already registered for this race') {
        res.status(409).json({ message: result.error });
        return;
      }
      res.status(400).json({ message: result.error });
      return;
    }

    res.status(201).json({ message: 'Race user created', data: result.data });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export async function update(req: Request, res: Response): Promise<void> {
  try {
    const id = parseIdParam(req.params.id);
    if (id === null) {
      res.status(400).json({ message: 'ID inválido' });
      return;
    }
    const input = sanitizeRaceUserInput(req);
    
    const result = await updateRaceUser(id, input);
    
    if (!result.success) {
      res.status(404).json({ message: result.error });
      return;
    }

    res.status(200).json({ message: 'Race user updated' });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export async function remove(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const id = parseIdParam(req.params.id);
    if (id === null) {
      res.status(400).json({ message: 'ID inválido' });
      return;
    }
    const userPayload = req.user;
    const isAdmin = userPayload?.type === 'admin';

    if (userPayload?.id === undefined) {
      res.status(401).json({ message: 'Usuario no autenticado' });
      return;
    }

    const result = await removeRaceUser(id, userPayload.id, isAdmin);
    
    if (!result.success) {
      if (result.error === 'RaceUser not found') {
        res.status(404).json({ message: result.error });
        return;
      }
      res.status(403).json({ message: result.error });
      return;
    }

    res.status(200).json({ message: 'Race user deleted' });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export async function getByUser(req: Request, res: Response): Promise<void> {
  try {
    const userId = parseIdParam(req.query.userId);
    if (userId === null) {
      res.status(400).json({ message: 'ID inválido' });
      return;
    }
    const data = await getRaceUsersByUser(userId);
    res.status(200).json({ message: 'Race users found', data });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export async function getMyRaces(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userPayload = req.user;

    if (userPayload?.id === undefined) {
      res.status(401).json({ message: 'Usuario no autenticado' });
      return;
    }

    const data = await getRaceUsersByUser(userPayload.id);
    res.status(200).json({ message: 'My races found', data });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export async function removeSelf(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const raceId = parseIdParam(req.params.raceId);
    if (raceId === null) {
      res.status(400).json({ message: 'ID inválido' });
      return;
    }
    const userId = req.user?.id;

    if (userId === undefined) {
      res.status(401).json({ message: 'Usuario no autenticado' });
      return;
    }
    
    const myRaces = await getRaceUsersByUser(userId);
    const raceUser = myRaces.find(ru => ru.race.id === raceId);
    
    if (!raceUser) {
      res.status(404).json({ message: 'Not registered for this race' });
      return;
    }
    
    const result = await removeRaceUser(raceUser.id, userId, false);
    
    if (!result.success) {
      res.status(400).json({ message: result.error });
      return;
    }

    res.status(200).json({ message: 'Unregistered successfully' });
  } catch (error) {
    handleControllerError(error, res);
  }
}

export const RaceUserController = {
  getAll,
  getOne,
  add,
  update,
  remove,
  getByUser,
  getMyRaces,
  removeSelf,
};