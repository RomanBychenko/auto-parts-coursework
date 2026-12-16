# Схема магазину автозапчастин

У схемі PostgreSQL `norm_final` є вісім бізнес-таблиць. Службову таблицю `_prisma_migrations` використовує Prisma для історії розгортання.

## Зв’язки

```mermaid
erDiagram
    customers ||--o{ orders : "оформлює"
    orders ||--o{ payments : "спроби оплати"
    orders ||--o{ order_items : "позиції"
    products ||--o{ order_items : "входить"
    categories ||--o{ products : "об'єднує"
    suppliers ||--o{ products : "постачає"
    products ||--o| product_details : "має опис"
```

Діаграма відображає фізичні обмеження. FK перевіряє наявність замовлення для кожної позиції. Після створення замовлення таблиця позицій ще може бути порожньою. Прикладне правило про щонайменше одну позицію перевіряє сервіс у транзакції. Базовий тест перевіряє це для початкових даних.

## Словник полів

PK означає первинний ключ, FK — зовнішній, UQ — унікальність. Усі стовпці обов’язкові, крім позначених NULL. SERIAL створює цілий ідентифікатор із послідовністю. Усі грошові поля зберігають гривні з точністю до копійок.

### customers · Покупці

| Поле | Тип | Правило та призначення |
|---|---|---|
| customer_id | SERIAL | PK покупця |
| first_name | VARCHAR(60) | Ім’я |
| last_name | VARCHAR(60) | Прізвище |
| email | VARCHAR(150) | UQ, електронна адреса |
| phone | VARCHAR(30) | NULL, контактний номер |
| created_at | TIMESTAMP(6) | DEFAULT CURRENT_TIMESTAMP, час створення |

### categories · Категорії каталогу

| Поле | Тип | Правило та призначення |
|---|---|---|
| category_id | SERIAL | PK категорії |
| name | VARCHAR(100) | Назва |
| description | TEXT | NULL, опис групи товарів |

### suppliers · Постачальники

| Поле | Тип | Правило та призначення |
|---|---|---|
| supplier_id | SERIAL | PK постачальника |
| name | VARCHAR(120) | Назва |
| email | VARCHAR(150) | NULL, адреса для листування |
| phone | VARCHAR(30) | NULL, телефон |

### products · Каталог і залишки

| Поле | Тип | Правило та призначення |
|---|---|---|
| product_id | SERIAL | PK товару |
| category_id | INTEGER | FK → categories.category_id, одна категорія товару |
| supplier_id | INTEGER | FK → suppliers.supplier_id, один основний постачальник |
| name | VARCHAR(150) | Назва деталі |
| sku | VARCHAR(50) | UQ, артикул |
| price | DECIMAL(12,2) | CHECK > 0, поточна ціна |
| stock_quantity | INTEGER | DEFAULT 0, CHECK ≥ 0, залишок у штуках |
| is_active | BOOLEAN | DEFAULT true, видимість у каталозі |

### product_details · Опис конкретної деталі

| Поле | Тип | Правило та призначення |
|---|---|---|
| product_id | INTEGER | PK і FK → products.product_id, ON DELETE CASCADE |
| description | TEXT | NULL, розгорнутий опис |

Один товар може мати нуль або один запис з описом. Фізичне видалення товару без історії замовлень видаляє його опис. Зміна is_active залишає обидва записи на місці.

### orders · Замовлення

| Поле | Тип | Правило та призначення |
|---|---|---|
| order_id | SERIAL | PK замовлення |
| customer_id | INTEGER | FK → customers.customer_id, автор замовлення |
| order_date | TIMESTAMP(6) | DEFAULT CURRENT_TIMESTAMP, час оформлення |
| status | VARCHAR(20) | DEFAULT pending, CHECK допускає pending, confirmed, completed, cancelled |

### order_items · Товари в замовленні

| Поле | Тип | Правило та призначення |
|---|---|---|
| order_item_id | SERIAL | PK позиції |
| order_id | INTEGER | FK → orders.order_id |
| product_id | INTEGER | FK → products.product_id |
| quantity | INTEGER | CHECK > 0, кількість штук |
| unit_price | DECIMAL(12,2) | CHECK > 0, ціна за одиницю на момент оформлення |

Пара (order_id, product_id) унікальна. Зв’язок між товарами та замовленнями реалізовано через цю таблицю. Наприклад, ціна фільтра FL-001 у першому замовленні — 400 грн, хоча в каталозі вже 500 грн.

### payments · Спроби оплати

| Поле | Тип | Правило та призначення |
|---|---|---|
| payment_id | SERIAL | PK спроби |
| order_id | INTEGER | FK → orders.order_id |
| amount | DECIMAL(12,2) | CHECK > 0, сума спроби |
| payment_date | TIMESTAMP(6) | DEFAULT CURRENT_TIMESTAMP, час запису |
| method | VARCHAR(20) | CHECK допускає card, cash, bank_transfer |
| status | VARCHAR(20) | DEFAULT pending, CHECK допускає pending, successful, failed, cancelled, refunded |

Спроб може бути декілька. CHECK обмежує допустимі значення, але сам по собі не контролює переходи між ними чи суму всіх оплат. Для всіх FK діє ON UPDATE NO ACTION. Для ON DELETE діє NO ACTION, за винятком опису товару. Зокрема, база відхиляє спробу видалити товар, на який посилається позиція.

## Нормалізація й індекси

За прийнятими правилами схема відповідає 3НФ. Контакти залежать від ключа покупця або постачальника. Категорія та постачальник описані у власних таблицях. Кількість та історична ціна залежать від пари товару й замовлення. Сума обчислюється за позиціями. Поточна ціна деталі може змінюватися незалежно від ціни її минулої покупки. Винесення опису зберігає залежність від product_id і дає змогу отримувати короткий каталог без текстів.

Індекси первинних та унікальних ключів уже обслуговують точний пошук за email, SKU й парою замовлення та товару. П’ята міграція додає три індекси для запитів магазину.

| Назва | Поля в порядку індексування | Який запит підтримує |
|---|---|---|
| idx_products_catalog | category_id, is_active, price, product_id | Активні товари категорії за ціною зі стабільним порядком за ID при однакових цінах |
| idx_orders_customer_date | customer_id, order_date DESC, order_id DESC | Історія замовлень покупця від найновішого |
| idx_payments_order_status | order_id, status | Пошук і підрахунок успішних оплат конкретного замовлення |

Фактичний вибір плану перевіряється через EXPLAIN ANALYZE. На десяти товарах PostgreSQL може вибрати послідовне читання. Індекс артикулу не гарантує швидкого пошуку за довільним фрагментом назви.

## Як змінювалася схема

Перші чотири міграції з лабораторної №6 створюють базові таблиці, додають product_details та is_active, переносять опис і прибирають його з products. П’ята додає індекси. Шоста розширює обмеження payments_status_check. Усього залишається вісім CHECK.

Нові стани оплати розрізняють дві ситуації. Якщо гроші не надійшли, відкриту спробу при скасуванні позначаємо cancelled. Якщо гроші вже надійшли, фіксуємо навчальне повернення як refunded. Статус failed означає невдалу спробу. Історія платежів з лабораторних збережена.

Модель має обмеження. Один товар належить до однієї категорії й має одного основного постачальника. В історії фіксується ціна, а назву та категорію звіт читає з поточної картки. Для обліку кількох складів або реальних банківських повернень знадобилися б додаткові таблиці.

Застосовані міграції не редагуємо. Зміни оформлюємо наступною міграцією й перевіряємо на чистій БД. Для перевірки планів індексованих запитів у pgAdmin можна виконати такі команди у робочій БД.

```sql
EXPLAIN ANALYZE SELECT product_id, price FROM norm_final.products
WHERE category_id = 2 AND is_active ORDER BY price, product_id LIMIT 10;

EXPLAIN ANALYZE SELECT order_id, order_date FROM norm_final.orders
WHERE customer_id = 1 ORDER BY order_date DESC, order_id DESC LIMIT 10;

EXPLAIN ANALYZE SELECT SUM(amount) FROM norm_final.payments
WHERE order_id = 1 AND status = 'successful';
```
