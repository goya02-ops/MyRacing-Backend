import type { User } from './user.entity.js';

export type PublicUser = Omit<User, 'password'>;

// Forma de un usuario apta para responder: la password (aunque esté
// hasheada) nunca sale de la API. Se copia para no tocar la entidad que
// MikroORM sigue trackeando.
export function toPublicUser(user: User): PublicUser {
  const publicUser: PublicUser & Partial<Pick<User, 'password'>> = { ...user };
  delete publicUser.password;
  return publicUser;
}
