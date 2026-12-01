export const AUTH_CONFIG = {
  BCRYPT_ROUNDS: 10,
  MIN_PASSWORD_LENGTH: 8,
  RESET_TOKEN_EXPIRY_MS: 30 * 60 * 1000,
  RESET_TOKEN_BYTES: 32,
} as const;

export const PASSWORD_TOO_SHORT_MESSAGE = `La contraseña debe tener al menos ${AUTH_CONFIG.MIN_PASSWORD_LENGTH} caracteres`;

export const TOKEN_PAYLOAD_KEYS = {
  ID: 'id',
  USER_NAME: 'userName',
  TYPE: 'type',
} as const;