import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '../../src/db.js';

const db = createClient('test');
after(() => db.$disconnect());

test('The test database contains all eight populated models', async () => {
  const [info] = await db.$queryRaw`SELECT current_database() AS name`;
  assert.equal(info.name, 'auto_parts_coursework_test');
  const expected = { customers: 5, categories: 5, suppliers: 5, products: 10,
    orders: 5, order_items: 10, payments: 6, product_details: 10 };
  for (const [model, count] of Object.entries(expected)) {
    assert.equal(await db[model].count(), count, model);
  }
});

test('Eight validated CHECK constraints and three query indexes exist', async () => {
  const [row] = await db.$queryRaw`
    SELECT count(*)::int AS checks FROM pg_constraint
    WHERE connamespace = 'norm_final'::regnamespace AND contype = 'c' AND convalidated
  `;
  assert.equal(row.checks, 8);
  const indexes = await db.$queryRaw`
    SELECT indexname FROM pg_indexes WHERE schemaname = 'norm_final'
    AND indexname IN ('idx_products_catalog', 'idx_orders_customer_date', 'idx_payments_order_status')
  `;
  assert.equal(indexes.length, 3);
});

test('The filter keeps its old price and its description', async () => {
  const item = await db.order_items.findUniqueOrThrow({
    where: { order_id_product_id: { order_id: 1, product_id: 3 } },
    include: { products: { include: { product_details: true } } },
  });
  assert.equal(item.unit_price.toFixed(2), '400.00');
  assert.equal(item.products.price.toFixed(2), '500.00');
  assert.equal(item.products.product_details.description, 'Engine oil filter');
});

test('Only successful payment attempts contribute to receipts', async () => {
  const payments = await db.payments.aggregate({
    where: { status: 'successful' }, _sum: { amount: true }, _count: true,
  });
  assert.equal(payments._count, 3);
  assert.equal(payments._sum.amount.toFixed(2), '8350.00');
});

test('Each order has items and the correct amount paid for its status', async () => {
  const orders = await db.$queryRaw`
    WITH totals AS (
      SELECT order_id, SUM(quantity * unit_price) AS total
      FROM norm_final.order_items GROUP BY order_id
    ), paid AS (
      SELECT order_id, SUM(amount) AS amount
      FROM norm_final.payments WHERE status = 'successful' GROUP BY order_id
    )
    SELECT o.order_id FROM norm_final.orders o
    LEFT JOIN totals t USING (order_id)
    LEFT JOIN paid p USING (order_id)
    WHERE t.total IS NULL OR COALESCE(p.amount, 0) <>
      CASE WHEN o.status IN ('confirmed', 'completed') THEN t.total ELSE 0 END
  `;
  assert.deepEqual(orders, []);
});
