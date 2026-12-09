import { describe, it, expect } from 'vitest';
import { resolveJwtSecrets } from './config.js';

describe('resolveJwtSecrets', () => {
  it('devuelve los secretos cuando ambos existen y son distintos', () => {
    const result = resolveJwtSecrets({
      JWT_SECRET: 'access_secret_value',
      JWT_REFRESH_SECRET: 'refresh_secret_value',
    });

    expect(result).toEqual({
      jwtSecret: 'access_secret_value',
      jwtRefreshSecret: 'refresh_secret_value',
    });
  });

  it('falla si falta JWT_SECRET o está vacío', () => {
    expect(() =>
      resolveJwtSecrets({ JWT_REFRESH_SECRET: 'refresh_secret_value' }),
    ).toThrow('JWT_SECRET is required');
    expect(() =>
      resolveJwtSecrets({
        JWT_SECRET: '   ',
        JWT_REFRESH_SECRET: 'refresh_secret_value',
      }),
    ).toThrow('JWT_SECRET is required');
  });

  it('falla si falta JWT_REFRESH_SECRET o está vacío', () => {
    expect(() =>
      resolveJwtSecrets({ JWT_SECRET: 'access_secret_value' }),
    ).toThrow('JWT_REFRESH_SECRET is required');
    expect(() =>
      resolveJwtSecrets({
        JWT_SECRET: 'access_secret_value',
        JWT_REFRESH_SECRET: '   ',
      }),
    ).toThrow('JWT_REFRESH_SECRET is required');
  });

  it('falla si JWT_SECRET y JWT_REFRESH_SECRET son iguales', () => {
    expect(() =>
      resolveJwtSecrets({
        JWT_SECRET: 'misma_clave',
        JWT_REFRESH_SECRET: 'misma_clave',
      }),
    ).toThrow('JWT_SECRET and JWT_REFRESH_SECRET must be different');
  });
});
