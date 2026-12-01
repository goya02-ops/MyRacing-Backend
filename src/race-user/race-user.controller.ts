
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
    const id = Number.parseInt(req.params.id as string);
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
    const userPayload = (req as any).user;
    const isAdmin = userPayload?.type === 'admin';
    const requestingUserId = userPayload?.id;

    const input = sanitizeRaceUserInput(req);
    const parsed = parseSanitizedInput(input);
    const raceId = parsed.raceId;
    const userId = !isNaN(parsed.userId) && parsed.userId > 0 ? parsed.userId : requestingUserId;

    if (!isAdmin && requestingUserId !== undefined && userId !== requestingUserId) {
      res.status(403).json({ message: 'Unauthorized to enroll another user' });
      return;
    }

    const result = await addRaceUser({ userId, raceId }, requestingUserId, isAdmin);
    
    if (!result.success) {
      if (result.error === 'User already registered for this race') {
        res.status(409).json({ message: result.error });
        return;
      }
      if (result.error === 'Unauthorized to enroll another user' || result.error?.includes('Unauthorized')) {
        res.status(403).json({ message: result.error });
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
    const id = Number.parseInt(req.params.id as string);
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
    const id = Number.parseInt(req.params.id as string);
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
    const userId = Number(req.query.userId);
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
    const raceId = Number.parseInt(req.params.raceId as string);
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