import { app } from './app.js';
import { syncSchema, orm } from './shared/orm.js';
import { RequestContext } from '@mikro-orm/mysql';
import { UserService } from './user/user.service.js';
import { UserType } from './user/user.entity.js';

await syncSchema(); //never in production

// Seed opcional para entornos de CI/E2E: crea un usuario admin si
// SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD están definidos y no existe.
const seedAdminEmail = process.env.SEED_ADMIN_EMAIL;
const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD;
if (seedAdminEmail && seedAdminPassword) {
  try {
    await RequestContext.create(orm.em, async () => {
      const existing = await UserService.findByEmailOrUserName(
        seedAdminEmail,
        seedAdminEmail,
      );
      if (!existing) {
        await UserService.create({
          userName: 'seed_admin',
          realName: 'Seed Admin',
          email: seedAdminEmail,
          password: seedAdminPassword,
          type: UserType.ADMIN,
        });
        console.log(`Seeded admin user: ${seedAdminEmail}`);
      }
    });
  } catch (error) {
    console.error('Failed to seed admin user:', error);
  }
}

app.listen(3000, () => {
  console.log('Server is running on port 3000');
});
