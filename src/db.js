import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/index.js';
import { databaseUrl } from './database-url.js';

export function createClient(target) {
  const adapter = new PrismaPg({ connectionString: databaseUrl(target) }, { schema: 'norm_final' });
  return new PrismaClient({ adapter });
}
