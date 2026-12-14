import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { databaseUrl } from './src/database-url.js';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node prisma/seed.js --test' },
  datasource: { url: databaseUrl('test') },
});
