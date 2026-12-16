# Аналітика AutoParts Store

Вихідний код — [reports.js](../src/repositories/reports.js). Приклади взято з виконання запитів на PostgreSQL 17 після завантаження [демонстраційних даних](../prisma/seed.sql). Кожен блок можна виконати окремо в Query Tool бази auto_parts_coursework. Після створення нових замовлень результат може змінитися.

**Що вважаємо продажем.** Замовлення має стан confirmed або completed. Сума всіх успішних оплат повинна точно дорівнювати сумі позицій за історичними цінами. Скасовані, неоплачені та переплачені замовлення виключаємо. Деактивація деталі не впливає на минулі продажі.

Чому не можна відразу приєднати оплати до позицій? У замовленні №1 дві позиції та дві спроби оплати. Звичайне об’єднання дасть чотири рядки. Тому totals групує позиції, paid окремо групує оплати, а sales зіставляє по одному рядку для кожного замовлення. За перше замовлення зараховується 1 900 грн лише один раз. Загалом три продажі дають 1 900 + 2 750 + 3 700 = **8 350 грн**.

## 1. Скільки одиниць і на яку суму продано в кожній категорії?

`GET /analytics/categories?minRevenue=0`

Після відбору продажів by_product обчислює кількість і виторг за товаром. LEFT JOIN залишає категорії без продажів, а COALESCE дає нулі. HAVING відсікає категорії нижче порога. У прикладі підставлено 0 замість параметра $1. Для порога 1000 залишаться Brakes і Suspension.

```sql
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
), by_product AS (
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
HAVING COALESCE(SUM(b.revenue), 0) >= 0::numeric
ORDER BY c.category_id;
```

| category | units | revenue |
|---|---|---|
| Brakes | 4 | 3900.00 |
| Filters | 2 | 750.00 |
| Suspension | 3 | 3700.00 |
| Electrical | 0 | 0.00 |
| Cooling | 0 | 0.00 |

## 2. Які товари найчастіше купують у своїй категорії?

`GET /analytics/top-products`

Критерій популярності — кількість проданих штук. DENSE_RANK починає нумерацію окремо в кожній категорії. Однакові кількості дають однакове місце. Тому перших трьох місць може вистачити більш ніж трьом товарам. Категорії без продажів не мають лідерів.

```sql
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
), ranked AS (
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
ORDER BY c.category_id, r.rank, r.sku;
```

| category | sku | name | units | rank |
|---|---|---|---|---|
| Brakes | BR-001 | Brake pads | 2 | 1 |
| Brakes | BR-002 | Brake disc | 2 | 1 |
| Filters | FL-001 | Oil filter | 1 | 1 |
| Filters | FL-002 | Air filter | 1 | 1 |
| Suspension | SU-002 | Stabilizer link | 2 | 1 |
| Suspension | SU-001 | Shock absorber | 1 | 2 |

## 3. Скільки оплачених замовлень, витрат і який середній чек має кожен покупець?

`GET /analytics/customers`

LEFT JOIN зберігає всіх покупців. COUNT рахує лише наявні продажі, AVG обчислює середнє за замовленнями. Для покупців без покупок середній чек невизначений (NULL). Наприклад, для Ivan це (1900 + 3700) / 2 = 2800 грн.

```sql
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
)
SELECT c.customer_id, c.first_name, COUNT(s.order_id)::int AS orders,
       COALESCE(SUM(s.total), 0)::numeric(20,2)::text AS spent,
       ROUND(AVG(s.total), 2)::text AS average_order
FROM norm_final.customers c LEFT JOIN sales s USING (customer_id)
GROUP BY c.customer_id, c.first_name
ORDER BY c.customer_id;
```

| customer_id | first_name | orders | spent | average_order |
|---|---|---|---|---|
| 1 | Ivan | 2 | 5600.00 | 2800.00 |
| 2 | Olena | 1 | 2750.00 | 2750.00 |
| 3 | Andrii | 0 | 0.00 | NULL |
| 4 | Maria | 0 | 0.00 | NULL |
| 5 | Dmytro | 0 | 0.00 | NULL |
