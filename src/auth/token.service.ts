import jwt from 'jsonwebtoken';
import { createHash, randomBytes, randomUUID } from 'crypto';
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

interface ResetToken {
  token: string;
  userId: number;
  expiresAt: Date;
}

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

export const TokenService = {
  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  },

  generateAccessToken(user: User): string {
    return jwt.sign(buildPayload(user, TOKEN_TYPES.ACCESS), JWT_SECRET, {
      algorithm: AUTH_CONFIG.JWT_ALGORITHM,
      expiresIn: JWT_EXPIRES_IN,
    });
  },

  generateRefreshToken(user: User): string {
    return jwt.sign(
      buildPayload(user, TOKEN_TYPES.REFRESH),
      JWT_REFRESH_SECRET,
      {
        algorithm: AUTH_CONFIG.JWT_ALGORITHM,
        expiresIn: JWT_REFRESH_EXPIRES_IN,
        jwtid: randomUUID(),
      },
    );
  },

  verifyAccessToken(token: string): TokenPayload | null {
    return verifyJwt(token, JWT_SECRET, TOKEN_TYPES.ACCESS);
  },

  verifyRefreshToken(token: string): TokenPayload | null {
    return verifyJwt(token, JWT_REFRESH_SECRET, TOKEN_TYPES.REFRESH);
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
    let cleanedReset = 0;

    for (const [token, entry] of resetTokens.entries()) {
      if (entry.expiresAt < now) {
        resetTokens.delete(token);
        cleanedReset++;
      }
    }

    if (cleanedReset > 0) {
      logger.info('Expired reset tokens cleaned', {
        resetCount: cleanedReset,
      });
    }
  },

  getResetTokensCount(): number {
    return resetTokens.size;
  },
};