import dotenv from 'dotenv';
dotenv.config();

/**
 * Resolves and validates JWT secrets from the environment, failing fast if any is missing or reused.
 */
export function resolveJwtSecrets(
  env: NodeJS.ProcessEnv = process.env,
): { jwtSecret: string; jwtRefreshSecret: string } {
  const jwtSecret = env.JWT_SECRET?.trim();
  const jwtRefreshSecret = env.JWT_REFRESH_SECRET?.trim();

  if (!jwtSecret) {
    throw new Error('JWT_SECRET is required');
  }
  if (!jwtRefreshSecret) {
    throw new Error('JWT_REFRESH_SECRET is required');
  }
  if (jwtSecret === jwtRefreshSecret) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different');
  }

  return { jwtSecret, jwtRefreshSecret };
}

const { jwtSecret, jwtRefreshSecret } = resolveJwtSecrets();

export const JWT_SECRET = jwtSecret;
export const JWT_REFRESH_SECRET = jwtRefreshSecret;
export const JWT_EXPIRES_IN = '15m';
export const JWT_REFRESH_EXPIRES_IN = '7d';
export const MERCADOPAGO_ACCESS_TOKEN = process.env.MERCADOPAGO_ACCESS_TOKEN;

export const URL_FRONTEND = process.env.URL_FRONTEND;
export const URL_BACKEND = process.env.URL_BACKEND;
export const URL_WEBHOOK_MP = process.env.URL_WEBHOOK_MP;
export const BREVO_API_KEY = process.env.BREVO_API_KEY || '';
export const FROM_EMAIL = process.env.FROM_EMAIL || '';

export const DB_HOST = process.env.DB_HOST || 'localhost';
export const DB_PORT = process.env.DB_PORT || '3306';
export const DB_NAME = process.env.DB_NAME || 'myracing';
export const DB_USER = process.env.DB_USER || '';
export const DB_PASSWORD = process.env.DB_PASSWORD || '';

// Opcionales: si se definen las dos, al arrancar se crea ese admin si no existe.
export const SEED_ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL;
export const SEED_ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;
