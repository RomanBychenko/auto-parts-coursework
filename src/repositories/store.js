import { Prisma } from '../../generated/prisma/index.js';

export function catalog(db, filters) {
  const { category, inStock, q, sort, direction, min, max, page, limit } = filters;
  const conditions = [Prisma.sql`p.is_active`, Prisma.sql`p.price BETWEEN ${min} AND ${max}`];
  if (category) conditions.push(Prisma.sql`p.category_id = ${category}`);
  if (inStock === 'true') conditions.push(Prisma.sql`p.stock_quantity > 0`);
  if (inStock === 'false') conditions.push(Prisma.sql`p.stock_quantity = 0`);
  if (q) conditions.push(Prisma.sql`(strpos(lower(p.name), lower(${q})) > 0
    OR strpos(lower(p.sku), lower(${q})) > 0)`);

  const column = { price: Prisma.sql`p.price`, name: Prisma.sql`p.name`, sku: Prisma.sql`p.sku` }[sort];
  const order = direction === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  return db.$queryRaw`
    SELECT p.product_id, p.sku, p.name, p.price::text AS price, p.stock_quantity,
           c.name AS category, d.description
    FROM norm_final.products p
    JOIN norm_final.categories c USING (category_id)
    LEFT JOIN norm_final.product_details d USING (product_id)
    WHERE ${Prisma.join(conditions, ' AND ')}
    ORDER BY ${column} ${order}, p.product_id
    LIMIT ${limit} OFFSET ${(page - 1) * limit}`;
}

export function lockProducts(tx, items) {
  // Усі операції захоплюють рядки в однаковому порядку.
  const ids = items.map(i => i.product_id);
  return tx.$queryRaw`
    SELECT product_id, price, stock_quantity, is_active
    FROM norm_final.products WHERE product_id IN (${Prisma.join(ids)})
    ORDER BY product_id FOR UPDATE`;
}

export async function getOrder(db, orderId) {
  // Запити в транзакції працюють через одне з'єднання, тому виконуємо їх послідовно.
  const where = { order_id: orderId };
  const order = await db.orders.findUnique({
    where, include: { customers: { select: { customer_id: true, first_name: true, last_name: true } } },
  });
  if (!order) return null;
  const items = await db.order_items.findMany({
    where, orderBy: { product_id: 'asc' },
    include: { products: { select: { sku: true, name: true } } },
  });
  const payments = await db.payments.findMany({ where, orderBy: { payment_id: 'asc' } });
  return { ...order, order_items: items, payments };
}

export async function lockOrder(tx, orderId) {
  await tx.$queryRaw`SELECT order_id FROM norm_final.orders
    WHERE order_id = ${orderId} FOR UPDATE`;
  return getOrder(tx, orderId);
}

export function changeStock(tx, item, restore) {
  return tx.products.updateMany({
    where: { product_id: item.product_id,
      ...(restore ? {} : { is_active: true, stock_quantity: { gte: item.quantity } }) },
    data: { stock_quantity: { increment: restore ? item.quantity : -item.quantity } },
  });
}

export function customerExists(tx, id) {
  return tx.customers.findUnique({ where: { customer_id: id }, select: { customer_id: true } });
}

export async function insertOrder(tx, customerId, items, amount, method) {
  const order = await tx.orders.create({ data: { customer_id: customerId } });
  await tx.order_items.createMany({
    data: items.map(item => ({ ...item, order_id: order.order_id })),
  });
  await tx.payments.create({ data: { order_id: order.order_id, amount, method } });
  return order;
}

export function updateOrder(tx, id, current, next) {
  return tx.orders.updateMany({
    where: { order_id: id, status: current }, data: { status: next },
  });
}

export function updatePayments(tx, id, current, next) {
  return tx.payments.updateMany({
    where: { order_id: id, status: current }, data: { status: next },
  });
}

export function archiveProduct(db, id) {
  return db.products.updateMany({
    where: { product_id: id, is_active: true }, data: { is_active: false },
  });
}
