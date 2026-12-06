import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { app } from '../app.js';
import { orm } from '../shared/orm.js';
import { TokenService } from '../auth/token.service.js';
import { RefreshTokenStore } from '../auth/refresh-token.store.js';
import { User, UserType } from './user.entity.js';
import { Combination } from '../combination/combination.entity.js';
import { Race } from '../race/race.entity.js';
import { RaceUser } from '../race-user/race-user.entity.js';
import {
  adminToken,
  seedCatalog,
  cleanupCatalog,
  seedCombination,
  seedRace,
  seedUser,
  type CatalogIds,
} from '../test/fixtures.js';

// Ninguna respuesta de la API debe exponer la password, y toda password que
// entra por las rutas de users se guarda hasheada (mínimo de 8 caracteres,
// igual que el registro). Este archivo hace un solo login para no chocar con
// el limitador de login (5 intentos por IP cada 15 minutos).

const createdEmails: string[] = [];

interface UserPayload {
  userName: string;
  realName: string;
  email: string;
  password: string;
  type: UserType;
}

function uniqueUserPayload(passwordLength = 12): UserPayload {
  const suffix = randomUUID().slice(0, 8);
  const email = `pwd-${suffix}@test.com`;
  createdEmails.push(email);
  return {
    userName: `pwd_${suffix}`,
    realName: 'Usuario de Prueba',
    email,
    password: randomUUID().replaceAll('-', '').slice(0, passwordLength),
    type: UserType.COMMON,
  };
}

function uniquePassword(): string {
  return `Nueva_${randomUUID().slice(0, 8)}`;
}

function userToken(user: User): string {
  return TokenService.generateAccessToken({
    id: user.id,
    userName: user.userName,
    type: UserType.COMMON,
  } as User);
}

async function findPersistedUser(id: number): Promise<User> {
  return orm.em.fork().findOneOrFail(User, { id });
}

describe('rutas de users: la password nunca aparece en la respuesta', () => {
  let user: User;
  let userToDelete: User;

  beforeAll(async () => {
    user = await seedUser('pwd-hide');
    userToDelete = await seedUser('pwd-hide-del');
  });

  afterAll(async () => {
    await orm.em
      .fork()
      .nativeDelete(User, { id: { $in: [user.id!, userToDelete.id!] } });
    await orm.em.fork().nativeDelete(User, { email: { $in: createdEmails } });
  });

  it('GET /api/users no incluye password en ningún item', async () => {
    const res = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    const items: Record<string, unknown>[] = res.body.data;
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item).not.toHaveProperty('password');
    }
  });

  it('GET /api/users/:id no incluye password', async () => {
    const res = await request(app)
      .get(`/api/users/${user.id}`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('password');
  });

  it('POST /api/users no incluye password', async () => {
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send(uniqueUserPayload());

    expect(res.status).toBe(201);
    expect(res.body.data).not.toHaveProperty('password');
  });

  it('PUT /api/users/:id no incluye password', async () => {
    const res = await request(app)
      .put(`/api/users/${user.id}`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ realName: 'Nombre Actualizado' });

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('password');
  });

  it('DELETE /api/users/:id no incluye password', async () => {
    const res = await request(app)
      .delete(`/api/users/${userToDelete.id}`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('password');
  });
});

describe('rutas de users: la password se guarda hasheada', () => {
  let user: User;

  beforeAll(async () => {
    user = await seedUser('pwd-hash');
  });

  afterAll(async () => {
    await orm.em.fork().nativeDelete(User, { id: user.id! });
    await orm.em.fork().nativeDelete(User, { email: { $in: createdEmails } });
  });

  it('POST /api/users guarda la password hasheada y el usuario puede loguearse', async () => {
    const payload = uniqueUserPayload();

    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send(payload);

    expect(res.status).toBe(201);
    const persisted = await orm.em
      .fork()
      .findOneOrFail(User, { email: payload.email });
    expect(persisted.password).not.toBe(payload.password);
    expect(await bcrypt.compare(payload.password, persisted.password)).toBe(
      true,
    );

    const login = await request(app)
      .post('/api/auth/login')
      .send({ emailOrUsername: payload.email, password: payload.password });

    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeTypeOf('string');
  });

  it('PUT /api/users/:id guarda la password nueva hasheada', async () => {
    const newPassword = uniquePassword();

    const res = await request(app)
      .put(`/api/users/${user.id}`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ password: newPassword });

    expect(res.status).toBe(200);
    const persisted = await findPersistedUser(user.id!);
    expect(persisted.password).not.toBe(newPassword);
    expect(await bcrypt.compare(newPassword, persisted.password)).toBe(true);
  });

  it('PUT /api/users/me guarda la password nueva hasheada, revoca refresh tokens y no la devuelve', async () => {
    const newPassword = uniquePassword();
    const priorRefreshToken = TokenService.generateRefreshToken(user);
    await RefreshTokenStore.save(priorRefreshToken, user.id!);

    const res = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${userToken(user)}`)
      .send({ password: newPassword });

    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('password');
    const persisted = await findPersistedUser(user.id!);
    expect(persisted.password).not.toBe(newPassword);
    expect(await bcrypt.compare(newPassword, persisted.password)).toBe(true);

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: priorRefreshToken });
    expect(refreshRes.status).toBe(403);
  });

  it('POST /api/users con password de 7 caracteres responde 400', async () => {
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken()}`)
      .send(uniqueUserPayload(7));

    expect(res.status).toBe(400);
  });
});

describe('rutas de race-users: el user embebido no trae password', () => {
  let catalog: CatalogIds;
  let combinationId: number;
  let raceId: number;
  let raceUserId: number;
  let user: User;

  beforeAll(async () => {
    catalog = await seedCatalog('pwd-ru');
    const combination = await seedCombination(catalog);
    combinationId = combination.id!;
    const race = await seedRace(
      combination.id!,
      new Date('2026-01-01T02:00:00.000Z'),
      new Date('2026-01-01T01:45:00.000Z'),
    );
    raceId = race.id!;
    user = await seedUser('pwd-ru');

    const em = orm.em.fork();
    const raceUser = em.create(RaceUser, {
      registrationDateTime: new Date('2026-01-01T01:00:00.000Z'),
      user: em.getReference(User, user.id!),
      race: em.getReference(Race, raceId),
    });
    await em.persistAndFlush(raceUser);
    raceUserId = raceUser.id!;
  });

  afterAll(async () => {
    const em = orm.em.fork();
    await em.nativeDelete(RaceUser, { id: raceUserId });
    await em.nativeDelete(Race, { id: raceId });
    await em.nativeDelete(Combination, { id: combinationId });
    await em.nativeDelete(User, { id: user.id! });
    await cleanupCatalog(catalog);
  });

  it('GET /api/race-users/my-races no incluye user.password', async () => {
    const res = await request(app)
      .get('/api/race-users/my-races')
      .set('Authorization', `Bearer ${userToken(user)}`);

    expect(res.status).toBe(200);
    const items: { user: Record<string, unknown> }[] = res.body.data;
    expect(items).toHaveLength(1);
    expect(items[0].user).not.toHaveProperty('password');
  });

  it('GET /api/race-users/:id no incluye user.password', async () => {
    const res = await request(app)
      .get(`/api/race-users/${raceUserId}`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data.user).not.toHaveProperty('password');
  });
});
