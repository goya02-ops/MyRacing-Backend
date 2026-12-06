import { app } from './app.js';
import { syncSchema } from './shared/orm.js';
import { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } from './shared/config.js';
import { seedAdmin } from './user/admin-seed.js';

await syncSchema(); //never in production
await seedAdmin({ email: SEED_ADMIN_EMAIL, password: SEED_ADMIN_PASSWORD });

app.listen(3000, () => {
  console.log('Server is running on port 3000');
});
