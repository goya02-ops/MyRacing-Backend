import { describe, it, expect } from 'vitest';
import { resolveDbCredentials, resolveJwtSecrets } from './config.js';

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

// Las credenciales de la base salen solo del entorno, sin valores por defecto.
// Se rechaza el valor ausente, vacío o de solo espacios. Para valores válidos
// solo se fija el caso sin espacios: no se exige recortar la contraseña.
describe('resolveDbCredentials', () => {
  it('devuelve usuario y contraseña cuando ambos existen', () => {
    const result = resolveDbCredentials({
      DB_USER: 'adminMyRacing',
      DB_PASSWORD: 'clave_de_prueba',
    });

    expect(result).toEqual({
      dbUser: 'adminMyRacing',
      dbPassword: 'clave_de_prueba',
    });
  });

  it('falla si falta DB_USER, está vacío o es solo espacios', () => {
    expect(() =>
      resolveDbCredentials({ DB_PASSWORD: 'clave_de_prueba' }),
    ).toThrow('DB_USER is required');
    expect(() =>
      resolveDbCredentials({ DB_USER: '', DB_PASSWORD: 'clave_de_prueba' }),
    ).toThrow('DB_USER is required');
    expect(() =>
      resolveDbCredentials({ DB_USER: '   ', DB_PASSWORD: 'clave_de_prueba' }),
    ).toThrow('DB_USER is required');
  });

  it('falla si falta DB_PASSWORD, está vacía o es solo espacios', () => {
    expect(() =>
      resolveDbCredentials({ DB_USER: 'adminMyRacing' }),
    ).toThrow('DB_PASSWORD is required');
    expect(() =>
      resolveDbCredentials({ DB_USER: 'adminMyRacing', DB_PASSWORD: '' }),
    ).toThrow('DB_PASSWORD is required');
    expect(() =>
      resolveDbCredentials({ DB_USER: 'adminMyRacing', DB_PASSWORD: '   ' }),
    ).toThrow('DB_PASSWORD is required');
  });

  it('valida DB_USER antes que DB_PASSWORD cuando faltan los dos', () => {
    expect(() => resolveDbCredentials({})).toThrow('DB_USER is required');
  });

});
