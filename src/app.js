import express from 'express';
import { archiveProduct, catalog } from './repositories/store.js';
import * as reports from './repositories/reports.js';
import { changeStatus, createOrder, readOrder } from './services/orders.js';
import { catalogInput, integer, requireValue, StoreError, money } from './services/rules.js';

export function createApp(db) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.get('/', (_, res) => res.json({ project: 'AutoParts Store',
    links: ['/health', '/products', '/products/search?q=filter',
      '/orders/1', '/analytics/categories', '/analytics/top-products', '/analytics/customers'] }));
  app.get('/health', async (_, res) => {
    await db.products.count();
    res.json({ status: 'ok', database: 'connected' });
  });
  const list = search => async (req, res) => {
    const filters = catalogInput(req.query, search);
    res.json({ page: filters.page, limit: filters.limit, items: await catalog(db, filters) });
  };
  app.get('/products', list(false));
  app.get('/products/search', list(true));
  app.delete('/products/:id', async (req, res) => {
    const result = await archiveProduct(db, integer(req.params.id, 'id'));
    requireValue(result.count === 1, 'Активний товар не знайдено', 404);
    res.status(204).end();
  });
  app.post('/orders', async (req, res) => {
    const order = await createOrder(db, req.body);
    res.status(201).location('/orders/' + order.order_id).json(order);
  });
  app.get('/orders/:id', async (req, res) => {
    const id = integer(req.params.id, 'id');
    res.json(await db.$transaction(tx => readOrder(tx, id), { isolationLevel: 'RepeatableRead' }));
  });
  app.patch('/orders/:id/status', async (req, res) => {
    res.json(await changeStatus(db, integer(req.params.id, 'id'), req.body?.status));
  });
  app.get('/analytics/categories', async (req, res) => {
    res.json(await reports.categories(db, money(req.query.minRevenue ?? '0')));
  });
  app.get('/analytics/top-products', async (_, res) => res.json(await reports.topProducts(db)));
  app.get('/analytics/customers', async (_, res) => res.json(await reports.customers(db)));
  app.use((_, res) => res.status(404).json({ error: 'Невідомий маршрут' }));
  app.use((error, req, res, next) => {
    if (error instanceof StoreError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некоректний JSON' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Завеликий запит' });
    if (['P2002', 'P2003', 'P2034', 'P2028'].includes(error.code)) {
      return res.status(409).json({ error: 'Конфлікт даних або паралельна зміна' });
    }
    console.error('Request failed', error.name, error.code ?? '');
    res.status(500).json({ error: 'Не вдалося виконати операцію' });
  });
  return app;
}
