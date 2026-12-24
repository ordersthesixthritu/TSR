import db from '../db/index.js';

export const list = json => { try { const v = JSON.parse(json || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

export async function activeOffers() {
  const rows = await db.prepare(
    `SELECT id, type, title, description, pick_count, combo_price, eligible_products, allow_duplicates, promo_message, starts_at, ends_at
     FROM offers WHERE active = 1 AND type = 'combo' AND combo_price > 0
     AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at >= NOW())
     AND (max_uses = 0 OR current_uses < max_uses)
     ORDER BY pick_count, id`
  ).all();
  return rows.map(r => ({ ...r, eligible_products: list(r.eligible_products) }));
}

// Returns the coupon in the shape priceOrder() expects, or null when it cannot be used right now.
export async function usableCoupon(code) {
  const c = typeof code === 'string' && code.trim() && await db.prepare(
    `SELECT * FROM coupons WHERE code = ? AND active = 1
     AND (starts_at IS NULL OR starts_at <= NOW()) AND (expires_at IS NULL OR expires_at >= NOW())
     AND (max_uses = 0 OR current_uses < max_uses)`
  ).get(code.trim().toUpperCase());
  return c ? {
    code: c.code, type: c.discount_type === 'percentage' ? 'percentage' : 'fixed', amount: c.discount_amount,
    max: c.max_discount, min: c.min_cart, eligible: list(c.eligible_products), excluded: list(c.excluded_products),
    comboMode: c.combo_mode, perCustomer: c.per_customer_limit,
  } : null;
}

// Item names and the prices paid. New orders store both. Orders placed before that carry neither, so the
// unit price is recovered from the order's own subtotal rather than from today's catalogue price.
export async function orderItems(order) {
  const items = list(order.items);
  const known = new Map((await db.prepare('SELECT slug, name, image, gallery, price FROM products').all()).map(p => [p.slug, p]));
  const count = items.reduce((n, i) => n + i.qty, 0);
  const matches = items.reduce((n, i) => n + (known.get(i.slug)?.price || 0) * i.qty, 0) === order.subtotal;
  return items.map(i => {
    const p = known.get(i.slug);
    return { slug: i.slug, qty: i.qty, name: i.name || p?.name || i.slug, image: list(p?.gallery)[0] || p?.image || '',
      price: Number.isInteger(i.price) ? i.price : matches ? p?.price || 0 : Math.round(order.subtotal / (count || 1)) };
  });
}

// The former price, only while it is higher than the selling price. Display, feed and structured data all use this.
export const wasPrice = p => p.original_price > p.price ? p.original_price : null;

// Everything customers can see, in shop order.
export const activeProducts = async () => (await db.prepare(
  `SELECT p.slug, p.name, p.subtitle, p.character, p.notes, p.description, p.price, p.original_price, p.image, p.gallery, p.in_stock, p.mood, p.gender, p.category_id, c.slug AS category_slug, c.name AS category_name
   FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.active = 1 ORDER BY p.sort_order, p.id`
).all()).map(p => ({ ...p, gallery: list(p.gallery) }));
