import { describe, it, expect } from 'vitest';
import { validateIdParam } from './validations.js';

// parseInt truncaba "3.5" y "123abc", dejando pasar IDs malformados.
describe('validateIdParam', () => {
  it.each(['1', '42', '999'])('acepta el entero positivo "%s"', (id) => {
    expect(validateIdParam(id)).toBe(true);
  });

  it.each([1, 42, 999])('acepta el número entero positivo %i', (id) => {
    expect(validateIdParam(id)).toBe(true);
  });

  it.each(['3.5', '123abc', '1e3', '0x10', ' 1', '', 'abc', '0', '-1'])(
    'rechaza la cadena malformada "%s"',
    (id) => {
      expect(validateIdParam(id)).toBe(false);
    },
  );

  it.each([3.5, 0, -1, NaN, Infinity])(
    'rechaza el número inválido %s',
    (id) => {
      expect(validateIdParam(id)).toBe(false);
    },
  );

  // Fuera de Number.MAX_SAFE_INTEGER el entero pierde precision y podria
  // apuntar a otro registro.
  it('rechaza la cadena "99999999999999999999" (no es entero seguro)', () => {
    expect(validateIdParam('99999999999999999999')).toBe(false);
  });

  it('rechaza el número 2**53 (no es entero seguro)', () => {
    expect(validateIdParam(2 ** 53)).toBe(false);
  });

  it.each([null, undefined, true, {}, []])(
    'rechaza el valor no numérico %s',
    (id) => {
      expect(validateIdParam(id)).toBe(false);
    },
  );
});
