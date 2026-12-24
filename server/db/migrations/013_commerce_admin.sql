-- Commerce + admin schema. Additive only: no existing column, order, payment or customer record is changed.

ALTER TABLE products ADD COLUMN IF NOT EXISTS gallery TEXT NOT NULL DEFAULT '[]';
ALTER TABLE products ADD COLUMN IF NOT EXISTS in_stock INTEGER NOT NULL DEFAULT 1;

-- What the customer was actually charged, itemised. Older orders keep 0 / NULL here.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS combo_discount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_discount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS offer_id INTEGER;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

-- outside_set: the coupon only discounts fragrances outside a combo (today's rule). never: coupon and combo exclude each other.
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS combo_mode TEXT NOT NULL DEFAULT 'outside_set' CHECK (combo_mode IN ('outside_set','never'));

-- Vercel has no writable disk, so uploaded images live in the database (base64).
ALTER TABLE media ADD COLUMN IF NOT EXISTS data TEXT NOT NULL DEFAULT '';

ALTER TABLE reviews ADD COLUMN IF NOT EXISTS order_number TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS contact_messages (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','read','replied','archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'subscribed' CHECK (status IN ('subscribed','unsubscribed')),
  source TEXT NOT NULL DEFAULT 'website',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS orders_razorpay_order_id_uq ON orders (razorpay_order_id) WHERE razorpay_order_id <> '';
CREATE INDEX IF NOT EXISTS orders_created_at_idx ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS contact_messages_created_at_idx ON contact_messages (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS reviews_verified_once_uq ON reviews (order_number, product_slug) WHERE verified_purchase = 1;

-- The images each product page already shows, so they can be managed from the admin panel.
UPDATE products SET gallery = v.g FROM (VALUES
  ('dark-monsoon', '["/products/dark-monsoon-box.webp","/products/dark Monsoon.webp","/products/dark Monsoon 2.webp","/products/the-luxury-experience.webp","/products/the-five-vows.webp"]'),
  ('royal-zafran-rose', '["/products/royal-zafran-rose-box.webp","/products/royal zefran rose.webp","/products/royal zefran rose 2.webp","/products/the-luxury-experience.webp","/products/the-five-vows.webp"]'),
  ('golden-ritual', '["/products/golden-ritual-box.webp","/products/golden ritual.webp","/products/golden ritual 2.webp","/products/the-luxury-experience.webp","/products/the-five-vows.webp"]'),
  ('golden-leaf', '["/products/golden-leaf-box.webp","/products/golden leaf.webp","/products/golden leaf 2.webp","/products/the-luxury-experience.webp","/products/the-five-vows.webp"]'),
  ('crystal-bloom', '["/products/crystal-bloom-box.webp","/products/crystal bloom.webp","/products/crystal bloom 2.webp","/products/the-luxury-experience.webp","/products/the-five-vows.webp"]'),
  ('flora-silk', '["/products/flora-silk-box.webp","/products/flora silk.webp","/products/flora silk 2.webp","/products/the-luxury-experience.webp","/products/the-five-vows.webp"]')
) AS v(slug, g) WHERE products.slug = v.slug AND products.gallery = '[]';

UPDATE products SET category_id = (SELECT id FROM categories WHERE slug = 'perfumes')
WHERE category_id IS NULL AND slug IN ('dark-monsoon','royal-zafran-rose','golden-ritual','golden-leaf','crystal-bloom','flora-silk');
