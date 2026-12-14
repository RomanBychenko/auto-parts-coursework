import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { databaseUrl } from '../src/database-url.js';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--test')) {
  throw new Error('Usage: node prisma/seed.js [--test]');
}
const target = args[0] === '--test' ? 'test' : 'work';
const connectionString = databaseUrl(target);
const sql = await readFile(new URL('./seed.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString });

await client.connect();
try {
  await client.query('BEGIN');
  await client.query('SET LOCAL search_path TO norm_final');
  const { rows: [state] } = await client.query(`
    SELECT current_database() AS db, current_schema() AS schema
  `);
  if ('/' + state.db !== new URL(connectionString).pathname || state.schema !== 'norm_final') {
    throw new Error('Unexpected database or schema');
  }
  // Лише на час ініціалізації. Другий одночасний seed дочекається першого.
  await client.query(`
    LOCK TABLE customers, categories, suppliers, products, product_details,
      orders, order_items, payments IN SHARE ROW EXCLUSIVE MODE
  `);
  const { rows: [data] } = await client.query(`
    SELECT EXISTS (
      SELECT 1 FROM customers UNION ALL SELECT 1 FROM categories
      UNION ALL SELECT 1 FROM suppliers UNION ALL SELECT 1 FROM products
      UNION ALL SELECT 1 FROM product_details UNION ALL SELECT 1 FROM orders
      UNION ALL SELECT 1 FROM order_items UNION ALL SELECT 1 FROM payments
    ) AS populated
  `);
  if (!data.populated) await client.query(sql);
  await client.query('COMMIT');
  console.log(state.db, data.populated ? 'Seed skipped: database is not empty.' : 'Seed applied.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
