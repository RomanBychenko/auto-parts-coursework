import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { databaseUrl } from './src/database-url.js';

// Перевірка моделей і генерація клієнта працюють без з'єднання з БД.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node prisma/seed.js' },
  datasource: process.env.DATABASE_URL ? { url: databaseUrl('work') } : undefined,
});
