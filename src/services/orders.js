import * as store from '../repositories/store.js';
import { checkTransition, orderInput, requireValue, total } from './rules.js';

async function availableProducts(tx, items) {
  const rows = await store.lockProducts(tx, items);
  const products = new Map(rows.map(p => [p.product_id, p]));
  for (const item of items) {
    const p = products.get(item.product_id);
    requireValue(p, 'Товар не знайдено', 404);
    requireValue(p.is_active, 'Товар неактивний', 409);
    requireValue(p.stock_quantity >= item.quantity, 'Недостатній залишок товару', 409);
  }
  return products;
}

async function moveStock(tx, items, restore = false) {
  for (const item of items) {
    const result = await store.changeStock(tx, item, restore);
    requireValue(result.count === 1, 'Залишок змінився', 409);
  }
}

export async function readOrder(db, id) {
  const order = await store.getOrder(db, id);
  requireValue(order, 'Замовлення не знайдено', 404);
  return { ...order, total: total(order.order_items).toFixed(2) };
}

export async function createOrder(db, input) {
  const { customerId, items, payNow, method } = orderInput(input);
  return db.$transaction(async tx => {
    requireValue(await store.customerExists(tx, customerId), 'Покупця не знайдено', 404);
    const products = await availableProducts(tx, items);
    const lines = items.map(i => ({ ...i, unit_price: products.get(i.product_id).price }));
    const { order_id: id } = await store.insertOrder(tx, customerId, lines, total(lines), method);
    if (payNow) {
      await moveStock(tx, lines);
      await store.updatePayments(tx, id, 'pending', 'successful');
      await store.updateOrder(tx, id, 'pending', 'confirmed');
    }
    return readOrder(tx, id);
  }, { timeout: 10000 });
}

export async function changeStatus(db, id, next) {
  return db.$transaction(async tx => {
    const order = await store.lockOrder(tx, id);
    requireValue(order, 'Замовлення не знайдено', 404);
    checkTransition(order.status, next);
    const items = order.order_items;
    const amount = total(items);
    const paid = order.payments.filter(p => p.status === 'successful');
    const pending = order.payments.filter(p => p.status === 'pending');

    if (order.status === 'pending') {
      requireValue(paid.length === 0, 'Замовлення вже оплачене', 409);
      if (next === 'confirmed') {
        requireValue(pending.length === 1 && pending[0].amount.equals(amount),
          'Потрібна одна заявка на повну суму', 409);
        await availableProducts(tx, items);
        await moveStock(tx, items);
        await store.updatePayments(tx, id, 'pending', 'successful');
      } else {
        await store.updatePayments(tx, id, 'pending', 'cancelled');
      }
    } else {
      requireValue(paid.length === 1 && paid[0].amount.equals(amount) && pending.length === 0,
        'Невідповідність суми оплати', 409);
      if (next === 'cancelled') {
        await store.lockProducts(tx, items);
        await moveStock(tx, items, true);
        await store.updatePayments(tx, id, 'successful', 'refunded');
      }
    }
    const result = await store.updateOrder(tx, id, order.status, next);
    requireValue(result.count === 1, 'Статус уже змінився', 409);
    return readOrder(tx, id);
  }, { timeout: 10000 });
}
