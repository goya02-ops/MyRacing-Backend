import { orm } from '../shared/orm.js';
import { User } from '../user/user.entity.js';
import { AUTH_CONFIG } from './auth.constants.js';
import { RefreshToken } from './refresh-token.entity.js';
import { TokenService } from './token.service.js';

export const RefreshTokenStore = {
  async save(
    token: string,
    userId: number,
    expiresAt: Date = new Date(Date.now() + AUTH_CONFIG.REFRESH_TOKEN_EXPIRY_MS),
  ): Promise<void> {
    const em = orm.em.fork();
    await em.nativeDelete(RefreshToken, { expiresAt: { $lt: new Date() } });
    const entity = em.create(RefreshToken, {
      tokenHash: TokenService.hashToken(token),
      user: em.getReference(User, userId),
      expiresAt,
    });
    await em.persistAndFlush(entity);
  },

  async has(token: string): Promise<boolean> {
    const em = orm.em.fork();
    const entry = await em.findOne(RefreshToken, {
      tokenHash: TokenService.hashToken(token),
    });
    if (!entry) {
      return false;
    }
    if (entry.expiresAt < new Date()) {
      await em.nativeDelete(RefreshToken, { id: entry.id });
      return false;
    }
    return true;
  },

  async remove(token: string): Promise<void> {
    const em = orm.em.fork();
    await em.nativeDelete(RefreshToken, {
      tokenHash: TokenService.hashToken(token),
    });
  },

  async revokeByUserId(userId: number): Promise<void> {
    const em = orm.em.fork();
    await em.nativeDelete(RefreshToken, { user: userId });
  },
};
