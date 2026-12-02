import bcrypt from 'bcrypt';
import { orm } from '../shared/orm.js';
import { logger } from '../shared/logger.js';
import { isValidEmail } from '../utils/validations.js';
import {
  AUTH_CONFIG,
  PASSWORD_TOO_SHORT_MESSAGE,
} from '../auth/auth.constants.js';
import { User, UserType } from './user.entity.js';

export interface AdminSeedCredentials {
  email?: string;
  password?: string;
}

export const ADMIN_REAL_NAME = 'Administrador';

const INCOMPLETE_CONFIG_MESSAGE =
  'Configuración incompleta del admin inicial: SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD deben definirse juntas';

function assertValidCredentials(email: string, password: string): void {
  if (!isValidEmail(email)) {
    throw new Error('SEED_ADMIN_EMAIL inválido: el formato del email es incorrecto');
  }
  if (password.length < AUTH_CONFIG.MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_ADMIN_PASSWORD inválida: ${PASSWORD_TOO_SHORT_MESSAGE}`);
  }
}

export async function seedAdmin({ email, password }: AdminSeedCredentials): Promise<void> {
  if (!email && !password) {
    return;
  }
  if (!email || !password) {
    throw new Error(INCOMPLETE_CONFIG_MESSAGE);
  }
  assertValidCredentials(email, password);

  // Corre al arrancar, fuera de cualquier RequestContext: necesita su propio EntityManager.
  const em = orm.em.fork();

  // El admin se crea con userName = email: un usuario que ya tenga ese email como
  // userName también choca (mismo criterio que el registro).
  const existingUser = await em.findOne(User, {
    $or: [{ email }, { userName: email }],
  });
  if (existingUser) {
    // Nunca se pisa un usuario existente: cambiar su password o rol por env sería un efecto silencioso.
    logger.info('Admin inicial ya existe, no se modifica', { email });
    return;
  }

  const admin = em.create(User, {
    userName: email,
    realName: ADMIN_REAL_NAME,
    email,
    password: await bcrypt.hash(password, AUTH_CONFIG.BCRYPT_ROUNDS),
    type: UserType.ADMIN,
  });
  await em.flush();

  logger.info('Admin inicial creado', { userId: admin.id, email });
}
