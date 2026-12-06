import { describe, it, expect, vi } from 'vitest';
import type { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { TokenService } from './token.service.js';
import {
  authenticateToken,
  requireAdmin,
  type AuthenticatedRequest,
} from './auth.middleware.js';
import { TOKEN_TYPES } from './auth.constants.js';
import { JWT_SECRET, JWT_REFRESH_SECRET } from '../shared/config.js';
import { UserType, type User } from '../user/user.entity.js';

const mockUser = {
  id: 42,
  userName: 'driver_42',
  type: UserType.COMMON,
} as User;

describe('TokenService JWT hardening', () => {
  it('verifica un access token válido con tokenType=access', () => {
    const token = TokenService.generateAccessToken(mockUser);
    const decoded = TokenService.verifyAccessToken(token);

    expect(decoded).toMatchObject({
      id: 42,
      userName: 'driver_42',
      type: UserType.COMMON,
      tokenType: TOKEN_TYPES.ACCESS,
    });
  });

  it('verifica un refresh token válido con tokenType=refresh', () => {
    const token = TokenService.generateRefreshToken(mockUser);
    const decoded = TokenService.verifyRefreshToken(token);

    expect(decoded).toMatchObject({
      id: 42,
      userName: 'driver_42',
      type: UserType.COMMON,
      tokenType: TOKEN_TYPES.REFRESH,
    });
    expect(TokenService.hasRefreshToken(token)).toBe(true);

    TokenService.removeRefreshToken(token);
  });

  it('rechaza un refresh token en verifyAccessToken y viceversa', () => {
    const accessToken = TokenService.generateAccessToken(mockUser);
    const refreshToken = TokenService.generateRefreshToken(mockUser);

    expect(TokenService.verifyAccessToken(refreshToken)).toBeNull();
    expect(TokenService.verifyRefreshToken(accessToken)).toBeNull();

    TokenService.removeRefreshToken(refreshToken);
  });

  it('rechaza tokens firmados con el secreto correcto pero sin tokenType o con tokenType inválido', () => {
    const legacyAccess = jwt.sign(
      { id: 42, userName: 'driver_42', type: UserType.COMMON },
      JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const swappedTypeOnAccessSecret = jwt.sign(
      {
        id: 42,
        userName: 'driver_42',
        type: UserType.COMMON,
        tokenType: TOKEN_TYPES.REFRESH,
      },
      JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const swappedTypeOnRefreshSecret = jwt.sign(
      {
        id: 42,
        userName: 'driver_42',
        type: UserType.COMMON,
        tokenType: TOKEN_TYPES.ACCESS,
      },
      JWT_REFRESH_SECRET,
      { algorithm: 'HS256' },
    );

    expect(TokenService.verifyAccessToken(legacyAccess)).toBeNull();
    expect(TokenService.verifyAccessToken(swappedTypeOnAccessSecret)).toBeNull();
    expect(TokenService.verifyRefreshToken(swappedTypeOnRefreshSecret)).toBeNull();
  });

  it('rechaza tokens firmados con algoritmo distinto a HS256 o con secreto incorrecto', () => {
    const wrongSecret = jwt.sign(
      {
        id: 42,
        userName: 'driver_42',
        type: UserType.COMMON,
        tokenType: TOKEN_TYPES.ACCESS,
      },
      'otro_secreto_cualquiera',
      { algorithm: 'HS256' },
    );
    const hs512Token = jwt.sign(
      {
        id: 42,
        userName: 'driver_42',
        type: UserType.COMMON,
        tokenType: TOKEN_TYPES.ACCESS,
      },
      JWT_SECRET,
      { algorithm: 'HS512' },
    );

    expect(TokenService.verifyAccessToken(wrongSecret)).toBeNull();
    expect(TokenService.verifyAccessToken(hs512Token)).toBeNull();
  });

  it('rechaza y purga refresh tokens expirados en el store', () => {
    const expiredToken = 'expired-refresh-token-test';
    const pastDate = new Date(Date.now() - 1000);

    TokenService.addRefreshToken(expiredToken, 99, pastDate);
    expect(TokenService.hasRefreshToken(expiredToken)).toBe(false);

    TokenService.addRefreshToken(expiredToken, 99, pastDate);
    TokenService.cleanupExpiredTokens();
    expect(TokenService.hasRefreshToken(expiredToken)).toBe(false);
  });

  it('invalida el reset token anterior cuando se genera uno nuevo para el mismo usuario', () => {
    const first = TokenService.createResetToken(77);
    const second = TokenService.createResetToken(77);

    expect(first).not.toBe(second);
    expect(TokenService.validateResetToken(first)).toEqual({
      valid: false,
      error: 'Token inválido',
    });
    expect(TokenService.validateResetToken(second)).toEqual({
      valid: true,
      userId: 77,
    });

    TokenService.removeResetToken(second);
  });
});

describe('authenticateToken middleware', () => {
  function mockResponse() {
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    return res as unknown as Response & {
      status: ReturnType<typeof vi.fn>;
      json: ReturnType<typeof vi.fn>;
    };
  }

  it('acepta un access token válido, setea req.user y llama a next', () => {
    const token = TokenService.generateAccessToken(mockUser);
    const req = {
      headers: { authorization: `Bearer ${token}` },
    } as AuthenticatedRequest;
    const res = mockResponse();
    const next = vi.fn() as unknown as NextFunction;

    authenticateToken(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toMatchObject({
      id: 42,
      userName: 'driver_42',
      type: UserType.COMMON,
      tokenType: TOKEN_TYPES.ACCESS,
    });
  });

  it('rechaza con 401 si se envía un refresh token en lugar de un access token', () => {
    const refreshToken = TokenService.generateRefreshToken(mockUser);
    const req = {
      headers: { authorization: `Bearer ${refreshToken}` },
    } as AuthenticatedRequest;
    const res = mockResponse();
    const next = vi.fn() as unknown as NextFunction;

    authenticateToken(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);

    TokenService.removeRefreshToken(refreshToken);
  });

  it('requireAdmin rechaza con 403 cuando el usuario autenticado no es admin', () => {
    const req = {
      user: {
        id: 42,
        userName: 'driver_42',
        type: UserType.COMMON,
        tokenType: TOKEN_TYPES.ACCESS,
      },
    } as AuthenticatedRequest;
    const res = mockResponse();
    const next = vi.fn() as unknown as NextFunction;

    requireAdmin(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
