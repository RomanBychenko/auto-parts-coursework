import { Prisma } from '../../generated/prisma/index.js';

// Обидві суми обчислюються до з'єднання, по одному рядку на замовлення.
const sales = Prisma.sql`
WITH totals AS (
  SELECT order_id, SUM(quantity * unit_price) AS total
  FROM norm_final.order_items GROUP BY order_id
), paid AS (
  SELECT order_id, SUM(amount) AS amount
  FROM norm_final.payments WHERE status = 'successful' GROUP BY order_id
), sales AS (
  SELECT o.order_id, o.customer_id, t.total
  FROM norm_final.orders o
  JOIN totals t USING (order_id)
  JOIN paid a USING (order_id)
  WHERE o.status IN ('confirmed', 'completed') AND a.amount = t.total
)`;

export function categories(db, minRevenue = 0) {
  return db.$queryRaw`${sales}, by_product AS (
  SELECT i.product_id, SUM(i.quantity) AS units, SUM(i.quantity * i.unit_price) AS revenue
  FROM sales s JOIN norm_final.order_items i USING (order_id)
  GROUP BY i.product_id
)
SELECT c.name AS category, COALESCE(SUM(b.units), 0)::int AS units,
       COALESCE(SUM(b.revenue), 0)::numeric(20,2)::text AS revenue
FROM norm_final.categories c
LEFT JOIN norm_final.products p USING (category_id)
LEFT JOIN by_product b USING (product_id)
GROUP BY c.category_id, c.name
HAVING COALESCE(SUM(b.revenue), 0) >= ${minRevenue}::numeric
ORDER BY c.category_id`;
}

export function topProducts(db) {
  return db.$queryRaw`${sales}, ranked AS (
  SELECT p.category_id, p.sku, p.name, SUM(i.quantity)::int AS units,
         DENSE_RANK() OVER (PARTITION BY p.category_id ORDER BY SUM(i.quantity) DESC)::int AS rank
  FROM sales s
  JOIN norm_final.order_items i USING (order_id)
  JOIN norm_final.products p USING (product_id)
  GROUP BY p.category_id, p.product_id, p.sku, p.name
)
SELECT c.name AS category, r.sku, r.name, r.units, r.rank
FROM ranked r JOIN norm_final.categories c USING (category_id)
WHERE r.rank <= 3
ORDER BY c.category_id, r.rank, r.sku`;
}

export function customers(db) {
  return db.$queryRaw`${sales}
SELECT c.customer_id, c.first_name, COUNT(s.order_id)::int AS orders,
       COALESCE(SUM(s.total), 0)::numeric(20,2)::text AS spent,
       ROUND(AVG(s.total), 2)::text AS average_order
FROM norm_final.customers c LEFT JOIN sales s USING (customer_id)
GROUP BY c.customer_id, c.first_name
ORDER BY c.customer_id`;
}
