BEGIN;
CREATE INDEX idx_products_catalog
    ON products (category_id, is_active, price, product_id);
CREATE INDEX idx_orders_customer_date
    ON orders (customer_id, order_date DESC, order_id DESC);
CREATE INDEX idx_payments_order_status
    ON payments (order_id, status);
COMMIT;
