import jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';
import {
  JWT_SECRET,
  JWT_EXPIRES_IN,
  JWT_REFRESH_SECRET,
  JWT_REFRESH_EXPIRES_IN,
} from '../shared/config.js';
import {
  AUTH_CONFIG,
  TOKEN_PAYLOAD_KEYS,
  TOKEN_TYPES,
  type TokenType,
} from './auth.constants.js';
import { User } from '../user/user.entity.js';
import { logger } from '../shared/logger.js';

export interface TokenPayload {
  [TOKEN_PAYLOAD_KEYS.ID]: number;
  [TOKEN_PAYLOAD_KEYS.USER_NAME]: string;
  [TOKEN_PAYLOAD_KEYS.TYPE]: string;
  [TOKEN_PAYLOAD_KEYS.TOKEN_TYPE]: TokenType;
}

interface RefreshTokenEntry {
  userId: number;
  expiresAt: Date;
}

interface ResetToken {
  token: string;
  userId: number;
  expiresAt: Date;
}

// token → { userId, expiresAt }, para poder revocar sesiones y purgar vencidos.
const refreshTokenStore = new Map<string, RefreshTokenEntry>();
const resetTokens = new Map<string, ResetToken>();

function buildPayload(user: User, tokenType: TokenType): TokenPayload {
  return {
    [TOKEN_PAYLOAD_KEYS.ID]: user.id as number,
    [TOKEN_PAYLOAD_KEYS.USER_NAME]: user.userName,
    [TOKEN_PAYLOAD_KEYS.TYPE]: user.type as string,
    [TOKEN_PAYLOAD_KEYS.TOKEN_TYPE]: tokenType,
  };
}

function verifyJwt(
  token: string,
  secret: string,
  expectedType: TokenType,
): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: [AUTH_CONFIG.JWT_ALGORITHM],
    }) as Partial<TokenPayload>;

    if (
      typeof decoded.id !== 'number' ||
      typeof decoded.userName !== 'string' ||
      typeof decoded.type !== 'string' ||
      decoded.tokenType !== expectedType
    ) {
      return null;
    }

    return decoded as TokenPayload;
  } catch {
    return null;
  }
}

function pruneExpiredEntries<T extends { expiresAt: Date }>(
  store: Map<string, T>,
  now: Date,
): number {
  let cleaned = 0;
  for (const [token, entry] of store.entries()) {
    if (entry.expiresAt < now) {
      store.delete(token);
      cleaned++;
    }
  }
  return cleaned;
}

export const TokenService = {
  generateAccessToken(user: User): string {
    return jwt.sign(buildPayload(user, TOKEN_TYPES.ACCESS), JWT_SECRET, {
      algorithm: AUTH_CONFIG.JWT_ALGORITHM,
      expiresIn: JWT_EXPIRES_IN,
    });
  },

  generateRefreshToken(user: User): string {
    const token = jwt.sign(
      buildPayload(user, TOKEN_TYPES.REFRESH),
      JWT_REFRESH_SECRET,
      {
        algorithm: AUTH_CONFIG.JWT_ALGORITHM,
        expiresIn: JWT_REFRESH_EXPIRES_IN,
      },
    );
    this.addRefreshToken(token, user.id as number);
    return token;
  },

  verifyAccessToken(token: string): TokenPayload | null {
    return verifyJwt(token, JWT_SECRET, TOKEN_TYPES.ACCESS);
  },

  verifyRefreshToken(token: string): TokenPayload | null {
    return verifyJwt(token, JWT_REFRESH_SECRET, TOKEN_TYPES.REFRESH);
  },

  addRefreshToken(
    token: string,
    userId: number,
    expiresAt: Date = new Date(Date.now() + AUTH_CONFIG.REFRESH_TOKEN_EXPIRY_MS),
  ): void {
    pruneExpiredEntries(refreshTokenStore, new Date());
    refreshTokenStore.set(token, { userId, expiresAt });
  },

  removeRefreshToken(token: string): void {
    refreshTokenStore.delete(token);
  },

  hasRefreshToken(token: string): boolean {
    const entry = refreshTokenStore.get(token);
    if (!entry) {
      return false;
    }
    if (entry.expiresAt < new Date()) {
      refreshTokenStore.delete(token);
      return false;
    }
    return true;
  },

  revokeRefreshTokensByUserId(userId: number): void {
    for (const [token, entry] of refreshTokenStore.entries()) {
      if (entry.userId === userId) {
        refreshTokenStore.delete(token);
      }
    }
  },

  createResetToken(userId: number): string {
    for (const [existingToken, data] of resetTokens.entries()) {
      if (data.userId === userId) {
        resetTokens.delete(existingToken);
      }
    }

    const token = randomBytes(AUTH_CONFIG.RESET_TOKEN_BYTES).toString('hex');
    const expiresAt = new Date(Date.now() + AUTH_CONFIG.RESET_TOKEN_EXPIRY_MS);

    resetTokens.set(token, { token, userId, expiresAt });
    logger.info('Reset token created', { userId, expiresAt });

    return token;
  },

  validateResetToken(token: string): { valid: boolean; userId?: number; error?: string } {
    const tokenData = resetTokens.get(token);

    if (!tokenData) {
      return { valid: false, error: 'Token inválido' };
    }

    if (tokenData.expiresAt < new Date()) {
      resetTokens.delete(token);
      return { valid: false, error: 'Token expirado' };
    }

    return { valid: true, userId: tokenData.userId };
  },

  removeResetToken(token: string): void {
    resetTokens.delete(token);
  },

  cleanupExpiredTokens(): void {
    const now = new Date();
    const cleanedReset = pruneExpiredEntries(resetTokens, now);
    const cleanedRefresh = pruneExpiredEntries(refreshTokenStore, now);

    if (cleanedReset > 0 || cleanedRefresh > 0) {
      logger.info('Expired tokens cleaned', {
        resetCount: cleanedReset,
        refreshCount: cleanedRefresh,
      });
    }
  },

  getResetTokensCount(): number {
    return resetTokens.size;
  },

  getRefreshTokensCount(): number {
    return refreshTokenStore.size;
  },
};