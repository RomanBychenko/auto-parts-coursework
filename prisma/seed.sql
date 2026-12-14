-- Початкові дані з лабораторної №2. Транзакцію і схему задає seed.js.

INSERT INTO customers (customer_id, first_name, last_name, email, phone, created_at) VALUES
    (1, 'Ivan', 'Testov', 'ivan@example.com', '+380000000001', '2026-10-01 10:00'),
    (2, 'Olena', 'Testova', 'olena@example.com', '+380000000002', '2026-10-02 11:00'),
    (3, 'Andrii', 'Testov', 'andrii@example.com', '+380000000003', '2026-10-03 12:00'),
    (4, 'Maria', 'Testova', 'maria@example.com', '+380000000004', '2026-10-04 13:00'),
    (5, 'Dmytro', 'Testov', 'dmytro@example.com', '+380000000005', '2026-10-05 14:00');

ALTER SEQUENCE customers_customer_id_seq RESTART WITH 6;

INSERT INTO categories (category_id, name, description) VALUES
    (1, 'Brakes', 'Brake system parts'),
    (2, 'Filters', 'Oil and air filters'),
    (3, 'Suspension', 'Suspension components'),
    (4, 'Electrical', 'Electrical components'),
    (5, 'Cooling', 'Engine cooling components');

ALTER SEQUENCE categories_category_id_seq RESTART WITH 6;

INSERT INTO suppliers (supplier_id, name, email, phone) VALUES
    (1, 'Demo Brake Supply', 'brakes@example.com', '+380000000011'),
    (2, 'Demo Filter Supply', 'filters@example.com', '+380000000012'),
    (3, 'Demo Suspension Supply', 'suspension@example.com', '+380000000013'),
    (4, 'Demo Electric Supply', 'electric@example.com', '+380000000014'),
    (5, 'Demo Cooling Supply', 'cooling@example.com', '+380000000015');

ALTER SEQUENCE suppliers_supplier_id_seq RESTART WITH 6;

INSERT INTO products (product_id, category_id, supplier_id, name, sku, price, stock_quantity) VALUES
    (1, 1, 1, 'Brake pads', 'BR-001', 750.00, 18),
    (2, 1, 1, 'Brake disc', 'BR-002', 1200.00, 8),
    (3, 2, 2, 'Oil filter', 'FL-001', 500.00, 7),
    (4, 2, 2, 'Air filter', 'FL-002', 350.00, 12),
    (5, 3, 3, 'Shock absorber', 'SU-001', 2400.00, 4),
    (6, 3, 3, 'Stabilizer link', 'SU-002', 650.00, 9),
    (7, 4, 4, 'Spark plug', 'EL-001', 250.00, 30),
    (8, 4, 4, 'Headlight bulb', 'EL-002', 320.00, 0),
    (9, 5, 5, 'Water pump', 'CO-001', 1800.00, 3),
    (10, 5, 5, 'Thermostat', 'CO-002', 900.00, 6);

ALTER SEQUENCE products_product_id_seq RESTART WITH 11;

INSERT INTO product_details (product_id, description) VALUES
    (1, 'Front brake pad set'),
    (2, 'Front brake disc'),
    (3, 'Engine oil filter'),
    (4, 'Engine air filter'),
    (5, 'Front shock absorber'),
    (6, 'Front stabilizer link'),
    (7, 'Ignition spark plug'),
    (8, 'Replacement bulb'),
    (9, 'Engine coolant pump'),
    (10, 'Coolant thermostat');

INSERT INTO orders (order_id, customer_id, order_date, status) VALUES
    (1, 1, '2026-11-01 10:00', 'completed'),
    (2, 2, '2026-11-02 11:00', 'completed'),
    (3, 1, '2026-11-03 12:00', 'confirmed'),
    (4, 3, '2026-11-04 13:00', 'pending'),
    (5, 4, '2026-11-05 14:00', 'cancelled');

ALTER SEQUENCE orders_order_id_seq RESTART WITH 6;

INSERT INTO order_items (order_item_id, order_id, product_id, quantity, unit_price) VALUES
    (1, 1, 1, 2, 750.00),
    (2, 1, 3, 1, 400.00),
    (3, 2, 2, 2, 1200.00),
    (4, 2, 4, 1, 350.00),
    (5, 3, 5, 1, 2400.00),
    (6, 3, 6, 2, 650.00),
    (7, 4, 7, 4, 250.00),
    (8, 4, 9, 1, 1800.00),
    (9, 5, 3, 1, 500.00),
    (10, 5, 10, 1, 900.00);

ALTER SEQUENCE order_items_order_item_id_seq RESTART WITH 11;

INSERT INTO payments (payment_id, order_id, amount, payment_date, method, status) VALUES
    (1, 1, 1900.00, '2026-11-01 10:05', 'card', 'failed'),
    (2, 1, 1900.00, '2026-11-01 10:10', 'card', 'successful'),
    (3, 2, 2750.00, '2026-11-02 11:05', 'card', 'successful'),
    (4, 3, 3700.00, '2026-11-03 12:05', 'bank_transfer', 'successful'),
    (5, 4, 2800.00, '2026-11-04 13:05', 'card', 'pending'),
    (6, 5, 1400.00, '2026-11-05 14:05', 'card', 'failed');

ALTER SEQUENCE payments_payment_id_seq RESTART WITH 7;
