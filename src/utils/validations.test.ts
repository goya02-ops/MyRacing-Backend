import { describe, it, expect } from 'vitest';
import { validateIdParam } from './validations.js';

// BE-54: parseInt truncaba "3.5" y "123abc", dejando pasar IDs malformados.
describe('validateIdParam (BE-54)', () => {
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

  it.each([null, undefined, true, {}, []])(
    'rechaza el valor no numérico %s',
    (id) => {
      expect(validateIdParam(id)).toBe(false);
    },
  );
});
