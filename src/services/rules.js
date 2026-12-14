import { Prisma } from '../../generated/prisma/index.js';

export class StoreError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireValue(condition, message, status = 400) {
  if (!condition) throw new StoreError(status, message);
}

export function integer(value, name, max = 2147483647) {
  if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) value = Number(value);
  requireValue(Number.isInteger(value) && value > 0 && value <= max, 'Некоректне поле ' + name);
  return value;
}

export function orderInput(body) {
  requireValue(body && Array.isArray(body.items) && body.items.length > 0 && body.items.length <= 100,
    'Потрібно від 1 до 100 позицій');
  const customerId = integer(body.customerId, 'customerId');
  const method = body.method ?? 'card';
  requireValue(['card', 'cash', 'bank_transfer'].includes(method), 'Невідомий спосіб оплати');
  requireValue(body.payNow === undefined || typeof body.payNow === 'boolean', 'payNow має бути boolean');
  const items = body.items.map(item => ({
    product_id: integer(item?.productId, 'productId'),
    quantity: integer(item?.quantity, 'quantity'),
  }));
  const ids = items.map(item => item.product_id);
  requireValue(new Set(ids).size === ids.length, 'Дубль товару в замовленні');
  return { customerId, method, items, payNow: body.payNow ?? true };
}

export function total(items) {
  const sum = items.reduce((acc, item) => acc.plus(
    new Prisma.Decimal(item.unit_price).times(item.quantity)), new Prisma.Decimal(0));
  requireValue(sum.gt(0) && sum.lte('9999999999.99'), 'Сума поза межами DECIMAL(12,2)');
  return sum;
}

export function checkTransition(from, to) {
  const allowed = { pending: ['confirmed', 'cancelled'], confirmed: ['completed', 'cancelled'] };
  requireValue(['confirmed', 'completed', 'cancelled'].includes(to), 'Невідомий цільовий статус');
  requireValue(allowed[from]?.includes(to), 'Недопустимий перехід статусу', 409);
}

export function money(value) {
  requireValue(typeof value === 'string' && /^\d{1,10}(\.\d{1,2})?$/.test(value), 'Некоректна ціна');
  return new Prisma.Decimal(value);
}

export function catalogInput(query, search = false) {
  const page = integer(query.page ?? 1, 'page', 1000000);
  const limit = integer(query.limit ?? 10, 'limit', 100);
  const sort = query.sort ?? 'price';
  const direction = query.direction ?? 'asc';
  requireValue(['price', 'name', 'sku'].includes(sort) && ['asc', 'desc'].includes(direction),
    'Некоректне сортування');
  const min = money(query.minPrice ?? '0');
  const max = money(query.maxPrice ?? '9999999999.99');
  requireValue(min.lte(max), 'Мінімальна ціна перевищує максимальну');
  requireValue([undefined, 'true', 'false'].includes(query.inStock), 'Некоректний inStock');
  let q = '';
  if (search) {
    requireValue(typeof query.q === 'string' && query.q.trim().length > 0 &&
      query.q.length <= 150 && !query.q.includes('\u0000'), 'Вкажіть пошукову фразу');
    q = query.q.trim();
  }
  return { limit, page, sort, direction, min, max, q, inStock: query.inStock,
    category: query.category === undefined ? null : integer(query.category, 'category') };
}
