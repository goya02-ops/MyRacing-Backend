// Las reglas de negocio se lanzan como ValidationError y
// `handleControllerError` las mapea a 400 con el mismo mensaje.
import bcrypt from 'bcrypt';
import { orm } from '../shared/orm.js';
import { ValidationError } from '../shared/validation-error.js';
import type { Pagination } from '../shared/pagination.js';
import { User, type UserType } from './user.entity.js';
import { isValidEmail, validateRequired } from '../utils/validations.js';
import {
  AUTH_CONFIG,
  PASSWORD_TOO_SHORT_MESSAGE,
} from '../auth/auth.constants.js';
import { RefreshTokenStore } from '../auth/refresh-token.store.js';

export interface UserInput {
  userName: string;
  realName: string;
  email: string;
  password: string;
  // La entity lo define como Enum no anulable: omitirlo hoy responde 500.
  type: UserType;
}

// Único punto por donde una password entra a la DB desde users: valida el
// mínimo (el mismo del registro) y la guarda hasheada, nunca en texto plano.
async function withHashedPassword<T extends Partial<UserInput>>(
  data: T,
): Promise<T> {
  if (data.password === undefined) {
    return data;
  }

  if (data.password.length < AUTH_CONFIG.MIN_PASSWORD_LENGTH) {
    throw new ValidationError(PASSWORD_TOO_SHORT_MESSAGE);
  }

  const password = await bcrypt.hash(data.password, AUTH_CONFIG.BCRYPT_ROUNDS);
  return { ...data, password };
}

export const UserService = {
  async findAll(
    pagination: Pagination,
  ): Promise<{ data: User[]; total: number }> {
    const em = orm.em;
    const [data, total] = await em.findAndCount(User, {}, {
      orderBy: { id: 'ASC' },
      limit: pagination.limit,
      offset: pagination.offset,
    });
    return { data, total };
  },

  async findOne(id: number): Promise<User> {
    const em = orm.em;
    return em.findOneOrFail(User, { id });
  },

  // getMe: el id sale del JWT y puede faltar si el token no lo trae.
  async findProfile(id: number | undefined): Promise<User> {
    const em = orm.em;
    return em.findOneOrFail(User, { id });
  },

  async findByEmailOrUserName(
    email: string,
    userName: string,
  ): Promise<User | null> {
    const em = orm.em;
    return em.findOne(User, { $or: [{ email }, { userName }] });
  },

  async create(data: UserInput): Promise<User> {
    const validationError = validateRequired(
      data as unknown as Record<string, unknown>,
      ['userName', 'realName', 'email', 'password'],
    );
    if (validationError) {
      throw new ValidationError(validationError);
    }

    if (!isValidEmail(data.email)) {
      throw new ValidationError('El formato del email es inválido');
    }

    if (!data.userName || data.userName.length < 3) {
      throw new ValidationError('userName debe tener al menos 3 caracteres');
    }

    const input = await withHashedPassword(data);

    const em = orm.em;

    const existingUser = await em.findOne(User, {
      $or: [{ email: data.email }, { userName: data.userName }],
    });

    if (existingUser) {
      throw new ValidationError(
        'El email o nombre de usuario ya está registrado',
      );
    }

    const user = em.create(User, input);
    await em.flush();
    return user;
  },

  async update(id: number, data: Partial<UserInput>): Promise<User> {
    const em = orm.em;
    const user = await em.findOneOrFail(User, { id });

    if (data.email && !isValidEmail(data.email)) {
      throw new ValidationError('El formato del email es inválido');
    }

    em.assign(user, await withHashedPassword(data));
    await em.flush();
    if (data.password !== undefined && user.id !== undefined) {
      await RefreshTokenStore.revokeByUserId(user.id);
    }
    return user;
  },

  // El usuario no puede elevar su propio tipo: se descarta del payload.
  async updateProfile(
    id: number | undefined,
    data: Partial<UserInput>,
  ): Promise<User> {
    const em = orm.em;
    const user = await em.findOneOrFail(User, { id });

    if (data.email && !isValidEmail(data.email)) {
      throw new ValidationError('El formato del email es inválido');
    }

    const sanitizedInput = await withHashedPassword({ ...data });
    delete sanitizedInput.type;

    em.assign(user, sanitizedInput);
    await em.flush();
    if (data.password !== undefined && user.id !== undefined) {
      await RefreshTokenStore.revokeByUserId(user.id);
    }
    return user;
  },

  async remove(id: number): Promise<User> {
    const em = orm.em;
    const user = await em.findOneOrFail(User, { id });
    await em.removeAndFlush(user);
    return user;
  },
};
