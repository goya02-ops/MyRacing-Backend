import { describe, it, expect } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from './app.js';
import { JWT_SECRET } from './shared/config.js';

// BE-53: los CRUDs admin deben validar path IDs y bodies, respondiendo 400
// (nunca 500) ante entradas malformadas o incompletas.
const token = jwt.sign({ id: 1, userName: 'test-admin', type: 'admin' }, JWT_SECRET);
const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

const modules = [
  { name: 'categories', path: '/api/categories' },
  { name: 'circuits', path: '/api/circuits' },
  { name: 'simulators', path: '/api/simulators' },
  { name: 'membership', path: '/api/membership' },
  { name: 'categories-version', path: '/api/categories-version' },
  { name: 'circuits-version', path: '/api/circuits-version' },
  { name: 'combinations', path: '/api/combinations' },
];

describe('Validación de CRUDs admin (BE-53)', () => {
  for (const m of modules) {
    describe(m.name, () => {
      it('GET /:id con ID malformado → 400', async () => {
        const res = await auth(request(app).get(`${m.path}/abc`));
        expect(res.status).toBe(400);
      });

      it('PUT /:id con ID malformado → 400', async () => {
        const res = await auth(
          request(app).put(`${m.path}/abc`).send({}),
        );
        expect(res.status).toBe(400);
      });

      it('DELETE /:id con ID malformado → 400', async () => {
        const res = await auth(request(app).delete(`${m.path}/abc`));
        expect(res.status).toBe(400);
      });

      it('POST con body vacío → 400', async () => {
        const res = await auth(request(app).post(m.path).send({}));
        expect(res.status).toBe(400);
      });
    });
  }
});
