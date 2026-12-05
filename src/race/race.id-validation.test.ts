import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';

// BE-54: IDs malformados deben responder 400 antes de tocar la base.
describe('IDs malformados en rutas (BE-54)', () => {
  it.each(['3.5', '123abc', 'abc', '0', '-1'])(
    'GET /api/races/by-combination/%s → 400',
    async (id) => {
      const res = await request(app).get(`/api/races/by-combination/${id}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toBeTypeOf('string');
    },
  );
});
