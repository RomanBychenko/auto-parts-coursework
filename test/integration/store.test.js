import { test, before, after } from 'node:test';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createClient } from '../../src/db.js';
import { createApp } from '../../src/app.js';
import { createOrder, changeStatus } from '../../src/services/orders.js';

const db = createClient('test');
const other = createClient('test');
let server;
before(async () => {
  const [row] = await db.$queryRaw`SELECT current_database() AS name`;
  assert.equal(row.name, 'auto_parts_coursework_test');
  server = createApp(db).listen(0, '127.0.0.1');
  await once(server, 'listening');
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await Promise.all([db.$disconnect(), other.$disconnect()]);
});

async function api(path, status = 200, method = 'GET', data) {
  const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
    method, headers: { 'Content-Type': 'application/json' },
    body: typeof data === 'string' ? data : JSON.stringify(data),
  });
  const body = await res.text();
  assert.equal(res.status, status, path + ' ' + body);
  return body ? JSON.parse(body) : null;
}

// Для змін створюємо власні записи. Після тесту видаляємо лише ці ID.
async function fixture(t, stock = 3) {
  const key = randomUUID();
  const { customer_id: customerId } = await db.customers.create({
    data: { first_name: 'Test', last_name: 'Customer', email: key + '@example.org' },
  });
  const ids = [];
  t.after(async () => {
    await db.$transaction(async tx => {
      const where = { orders: { customer_id: customerId } };
      await tx.payments.deleteMany({ where });
      await tx.order_items.deleteMany({ where });
      await tx.orders.deleteMany({ where: { customer_id: customerId } });
      await tx.customers.delete({ where: { customer_id: customerId } });
      await tx.products.deleteMany({ where: { product_id: { in: ids } } });
    });
  });
  for (const [i, price] of ['10.10', '12.51'].entries()) {
    const product = await db.products.create({ data: {
      category_id: 1, supplier_id: 1, name: 'Test part', sku: key + '-' + i,
      price, stock_quantity: stock, product_details: { create: { description: 'Temporary' } },
    } });
    ids.push(product.product_id);
  }
  const [id, second] = ids;
  const input = { customerId, items: [{ productId: id, quantity: 1 }] };
  const stockOf = async (product_id = id) =>
    (await db.products.findUniqueOrThrow({ where: { product_id } })).stock_quantity;
  const count = () => db.orders.count({ where: { customer_id: customerId } });
  return { id, second, key, input, stockOf, count };
}
const patch = (id, status, code = 200) => api('/orders/' + id + '/status', code, 'PATCH', { status });
const post = (body, code = 201) => api('/orders', code, 'POST', body);

test('Health endpoint uses the connected database', async () => {
  assert.equal((await api('/health')).database, 'connected');
});
test('The catalog joins descriptions, filters by category and price, sorts descending', async () => {
  const { items } = await api('/products?category=2&minPrice=350&maxPrice=500&direction=desc');
  assert.deepEqual(items.map(p => p.sku), ['FL-001', 'FL-002']);
  assert.equal(items[0].description, 'Engine oil filter');
  assert.equal(items[1].category, 'Filters');
});
test('Stock filters include and exclude zero stock', async () => {
  assert.deepEqual((await api('/products?inStock=false')).items.map(p => p.sku), ['EL-002']);
  assert.equal((await api('/products?inStock=true')).items.length, 9);
});
test('Two pages are disjoint and in SKU order', async () => {
  const a = await api('/products?sort=sku&limit=2');
  const b = await api('/products?sort=sku&limit=2&page=2');
  assert.deepEqual([...a.items, ...b.items].map(p => p.sku), ['BR-001','BR-002','CO-001','CO-002']);
});
test('Search by text and SKU ignores case and treats wildcards literally', async () => {
  assert.equal((await api('/products/search?q=FILTER')).items.length, 2);
  assert.equal((await api('/products/search?q=fl-002')).items[0].name, 'Air filter');
  assert.deepEqual((await api('/products/search?q=%25')).items, []);
});
test('Invalid filters and unreadable JSON produce client errors', async () => {
  await api('/products?limit=101', 400);
  await api('/products/search', 400);
  await api('/analytics/categories?minRevenue=-1', 400);
  await post('{', 400);
});
test('One transaction creates two items, calculates the payment and decrements both stocks', async t => {
  const f = await fixture(t);
  f.input.items.push({ productId: f.second, quantity: 2 });
  const order = await post(f.input);
  assert.equal(order.customers.customer_id, f.input.customerId);
  assert.equal(order.total, '35.12');
  assert.equal(order.payments[0].status, 'successful');
  assert.equal(order.payments[0].amount, '35.12');
  assert.equal(order.order_items.length, 2);
  assert.equal(await f.stockOf(), 2);
  assert.equal(await f.stockOf(f.second), 1);
});
test('Past line prices survive catalog changes', async t => {
  const f = await fixture(t);
  const order = await post(f.input);
  await db.products.update({ where: { product_id: f.id }, data: { price: '21.10' } });
  const read = await api('/orders/' + order.order_id);
  assert.equal(read.total, '10.10');
  assert.equal(read.order_items[0].unit_price, '10.1');
});
test('Missing customer, product or order returns 404', async t => {
  const f = await fixture(t);
  await post({ ...f.input, customerId: 2147483647 }, 404);
  await post({ ...f.input, items: [{ productId: 2147483647, quantity: 1 }] }, 404);
  await api('/orders/2147483647', 404);
  await patch(2147483647, 'cancelled', 404);
  assert.equal(await f.count(), 0);
});
test('Invalid quantities and duplicate positions cannot create an order', async t => {
  const f = await fixture(t);
  await post({ ...f.input, items: [...f.input.items, ...f.input.items] }, 400);
  f.input.items[0].quantity = 0;
  await post(f.input, 400);
  assert.equal(await f.count(), 0);
});
test('Insufficient stock in the second line leaves both products unchanged', async t => {
  const f = await fixture(t);
  f.input.items.push({ productId: f.second, quantity: 4 });
  await post(f.input, 409);
  assert.equal(await f.stockOf(), 3);
  assert.equal(await f.stockOf(f.second), 3);
  assert.equal(await f.count(), 0);
});
test('A real CHECK failure after the stock write rolls back order, items and payment', async t => {
  const f = await fixture(t);
  const before = await Promise.all([db.order_items.count(), db.payments.count()]);
  let paymentWritten = false;
  const faulty = db.$extends({ query: { payments: {
    async updateMany({ args, query }) {
      const res = await query(args);
      paymentWritten = res.count === 1;
      return res;
    },
  }, orders: {
    updateMany({ args, query }) {
      args.data.status = 'invalid';
      return query(args);
    },
  } } });
  await assert.rejects(createOrder(faulty, f.input), /orders_status_check|check constraint|P2004/i);
  assert.equal(paymentWritten, true);
  assert.equal(await f.count(), 0);
  assert.deepEqual(await Promise.all([db.order_items.count(), db.payments.count()]), before);
  assert.equal(await f.stockOf(), 3);
});
test('Deferred payment checks stock again and uses the historical price', async t => {
  const f = await fixture(t);
  const order = await post({ ...f.input, payNow: false, method: 'cash' });
  assert.equal(order.status, 'pending');
  assert.equal(await f.stockOf(), 3);
  await db.products.update({ where: { product_id: f.id }, data: { price: '12.99' } });
  const paid = await patch(order.order_id, 'confirmed');
  assert.equal(paid.payments[0].status, 'successful');
  assert.equal(paid.total, '10.10');
  assert.equal(await f.stockOf(), 2);
});
test('Confirmation cannot oversell an unpaid order', async t => {
  const f = await fixture(t, 1);
  const pending = await post({ ...f.input, payNow: false });
  await post(f.input);
  await patch(pending.order_id, 'confirmed', 409);
  assert.equal((await api('/orders/' + pending.order_id)).payments[0].status, 'pending');
  assert.equal(await f.stockOf(), 0);
});
test('Cancelling a pending order adds no stock', async t => {
  const f = await fixture(t);
  const order = await post({ ...f.input, payNow: false });
  const cancelled = await patch(order.order_id, 'cancelled');
  assert.equal(cancelled.payments[0].status, 'cancelled');
  assert.equal(await f.stockOf(), 3);
});
test('Confirmed cancellation restores stock exactly once and marks a refund', async t => {
  const f = await fixture(t);
  const order = await post(f.input);
  const cancelled = await patch(order.order_id, 'cancelled');
  assert.equal(cancelled.payments[0].status, 'refunded');
  await patch(order.order_id, 'cancelled', 409);
  assert.equal(await f.stockOf(), 3);
});
test('Completion is final and never decrements twice', async t => {
  const f = await fixture(t);
  const order = await post(f.input);
  assert.equal((await patch(order.order_id, 'completed')).status, 'completed');
  await patch(order.order_id, 'cancelled', 409);
  assert.equal(await f.stockOf(), 2);
});
test('A wrong payment amount blocks confirmation', async t => {
  const f = await fixture(t);
  const order = await post({ ...f.input, payNow: false });
  await db.payments.updateMany({ where: { order_id: order.order_id }, data: { amount: '1' } });
  await patch(order.order_id, 'confirmed', 409);
  assert.equal(await f.stockOf(), 3);
});
test('Two independent connections compete for the last unit', async t => {
  const f = await fixture(t, 1);
  const result = await Promise.allSettled([createOrder(db, f.input), createOrder(other, f.input)]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(result.find(r => r.status === 'rejected').reason.status, 409);
  assert.equal(await f.stockOf(), 0);
  assert.equal(await f.count(), 1);
});
test('Concurrent cancellations produce one refund and one conflict', async t => {
  const f = await fixture(t);
  const order = await post(f.input);
  const result = await Promise.allSettled([db, other].map(c => changeStatus(c, order.order_id, 'cancelled')));
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(result.find(r => r.status === 'rejected').reason.status, 409);
  assert.equal(await f.stockOf(), 3);
  assert.equal((await api('/orders/' + order.order_id)).payments[0].status, 'refunded');
});
test('Archive hides a product, keeps older orders and blocks new orders', async t => {
  const f = await fixture(t);
  const order = await post(f.input);
  await api('/products/' + f.id, 204, 'DELETE');
  assert.equal((await api('/products/search?q=' + f.key + '-0')).items.length, 0);
  assert.ok(!(await api('/products?limit=100')).items.some(p => p.product_id === f.id));
  assert.equal((await api('/orders/' + order.order_id)).order_items[0].product_id, f.id);
  await post(f.input, 409);
  await api('/products/' + f.id, 404, 'DELETE');
  await patch(order.order_id, 'cancelled');
  assert.equal(await f.stockOf(), 3);
});
test('FK protects history, an unused product cascades to its description', async t => {
  const f = await fixture(t);
  await post(f.input);
  await assert.rejects(db.products.delete({ where: { product_id: f.id } }), { code: 'P2003' });
  await db.products.delete({ where: { product_id: f.second } });
  assert.equal(await db.product_details.count({ where: { product_id: f.second } }), 0);
});
test('PostgreSQL enforces unique SKU, email and order/product pair', async t => {
  const f = await fixture(t);
  const order = await post(f.input);
  await assert.rejects(db.products.update({ where: { product_id: f.id }, data: { sku: 'BR-001' } }), { code: 'P2002' });
  await assert.rejects(db.customers.update({ where: { customer_id: f.input.customerId },
    data: { email: 'ivan@example.com' } }), { code: 'P2002' });
  await assert.rejects(db.order_items.create({ data: {
    order_id: order.order_id, product_id: f.id, quantity: 2, unit_price: '1.00',
  } }), { code: 'P2002' });
});
test('Database rejects negative stock and zero price', async t => {
  const f = await fixture(t);
  const where = { product_id: f.id };

  // Текст помилки залежить від мови PostgreSQL.
  const checkError = name => error =>
    error.meta?.driverAdapterError?.cause?.originalCode === '23514' &&
    error.message.includes(name);

  await assert.rejects(
    db.products.update({ where, data: { stock_quantity: -1 } }),
    checkError('products_stock_quantity_check'),
  );
  await assert.rejects(
    db.products.update({ where, data: { price: 0 } }),
    checkError('products_price_check'),
  );
  const product = await db.products.findUniqueOrThrow({ where });
  assert.equal(product.price.toFixed(2), '10.10');
  assert.equal(product.stock_quantity, 3);
});
test('Sales by category include zeros and apply the revenue threshold', async () => {
  const rows = await api('/analytics/categories');
  assert.deepEqual(rows.map(x => x.revenue), ['3900.00', '750.00', '3700.00', '0.00', '0.00']);
  assert.deepEqual(rows.map(x => x.units), [4,2,3,0,0]);
  assert.deepEqual(await api('/analytics/categories?minRevenue=3700'), [rows[0], rows[2]]);
});
test('DENSE_RANK preserves ties within each category', async () => {
  const rows = await api('/analytics/top-products');
  assert.deepEqual(rows.map(x => [x.sku, x.rank]), [
    ['BR-001',1],['BR-002',1],['FL-001',1],['FL-002',1],['SU-002',1],['SU-001',2],
  ]);
});
test('Customer average uses orders, including customers with zero sales', async () => {
  const rows = await api('/analytics/customers');
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0], { customer_id: 1, first_name: 'Ivan', orders: 2, spent: '5600.00', average_order: '2800.00' });
  assert.equal(rows[4].average_order, null);
  assert.equal(rows[4].spent, '0.00');
});
test('Partial payments, overpayment and refunds do not inflate sales', async t => {
  const f = await fixture(t);
  const order = await post(f.input);
  const revenue = async () => (await api('/analytics/categories'))[0].revenue;
  assert.equal(await revenue(), '3910.10');
  const where = { order_id: order.order_id };
  await db.payments.updateMany({ where, data: { amount: '4.10' } });
  assert.equal(await revenue(), '3900.00');
  const second = await db.payments.create({ data: { ...where, amount: '6.00', status: 'successful', method: 'cash' } });
  assert.equal(await revenue(), '3910.10');
  await db.payments.update({ where: { payment_id: second.payment_id }, data: { amount: '7' } });
  assert.equal(await revenue(), '3900.00');
  await patch(order.order_id, 'cancelled', 409);
  assert.equal(await f.stockOf(), 2);
  await db.payments.delete({ where: { payment_id: second.payment_id } });
  await db.payments.updateMany({ where, data: { amount: '10.10' } });
  await patch(order.order_id, 'cancelled');
  assert.equal(await revenue(), '3900.00');
});
