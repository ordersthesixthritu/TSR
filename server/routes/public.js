import { Router } from 'express';
import db from '../db/index.js';
import { inBackground, contactReceived } from '../services/emails.js';
import { activeOffers, usableCoupon, list, activeProducts, wasPrice } from '../lib/catalogue.js';

const router = Router();

/* ---- Forms. Each answers { ok: true } only after the record is stored. ---- */
class FormError extends Error {}
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;

function text(value, label, { min = 1, max, optional = false } = {}) {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim() : '';
  if (!v && optional) return '';
  if (v.length < min) throw new FormError(min > 1 && v ? `${label} is too short.` : `${label} is required.`);
  if (v.length > max) throw new FormError(`${label} is too long (${max} characters maximum).`);
  return v;
}
function email(value) {
  const v = text(value, 'Email', { max: 200 }).toLowerCase();
  if (!EMAIL.test(v)) throw new FormError('Please enter a valid email address.');
  return v;
}
const form = save => async (req, res) => {
  try {
    const body = req.body || {};
    // `website` is hidden from people; only bots fill it in.
    if (body.website) return res.status(400).json({ error: 'We could not send this. Please email us instead.' });
    const status = await save(body);
    res.status(status || 201).json({ ok: true });
  } catch (err) {
    if (err instanceof FormError) return res.status(400).json({ error: err.message });
    console.error(`form ${req.path} error:`, err.message);
    res.status(500).json({ error: 'Could not save' });
  }
};

router.post('/newsletter', form(async b => {
  await db.prepare(
    `INSERT INTO newsletter_subscribers (email) VALUES (?)
     ON CONFLICT (email) DO UPDATE SET status = 'subscribed', updated_at = NOW() RETURNING id`
  ).get(email(b.email));
}));

router.post('/contact', form(async b => {
  const from = email(b.email);
  const row = [text(b.name, 'Name', { min: 2, max: 120 }), from, text(b.phone, 'Phone', { max: 20, optional: true }), text(b.subject, 'Subject', { max: 200 }), text(b.message, 'Message', { min: 5, max: 5000 })];
  const recent = await db.prepare("SELECT COUNT(*)::int AS n FROM contact_messages WHERE email = ? AND created_at > NOW() - INTERVAL '1 hour'").get(from);
  if (recent.n >= 5) throw new FormError('We already have your messages and will reply soon.');
  const saved = await db.prepare('INSERT INTO contact_messages (name, email, phone, subject, message) VALUES (?, ?, ?, ?, ?) RETURNING *').get(...row);
  inBackground(contactReceived(saved).catch(err => console.error('enquiry alert failed:', err.message)));
}));

// Reviews wait for approval. "Verified" is set here and nowhere else: only when the order number belongs to a
// paid or delivered order that contains this fragrance and has not already verified a review of it.
router.post('/reviews', form(async b => {
  const slug = text(b.product, 'Product', { max: 80 }), name = text(b.name, 'Name', { min: 2, max: 80 }), words = text(b.text, 'Your review', { min: 5, max: 2000 });
  const orderNumber = text(b.order, 'Order number', { max: 40, optional: true }).toUpperCase();
  if (!Number.isInteger(b.rating) || b.rating < 1 || b.rating > 5) throw new FormError('Please choose a star rating.');
  if (!await db.prepare('SELECT id FROM products WHERE slug = ? AND active = 1').get(slug)) throw new FormError('This fragrance is not available.');
  if (await db.prepare('SELECT id FROM reviews WHERE product_slug = ? AND text = ?').get(slug, words)) throw new FormError('We have already received this review.');
  let verified = 0;
  if (orderNumber) {
    const order = await db.prepare("SELECT items FROM orders WHERE order_number = ? AND (payment_status = 'paid' OR status = 'delivered')").get(orderNumber);
    const used = await db.prepare('SELECT id FROM reviews WHERE order_number = ? AND product_slug = ? AND verified_purchase = 1').get(orderNumber, slug);
    if (order && !used && list(order.items).some(i => i.slug === slug)) verified = 1;
  }
  await db.prepare('INSERT INTO reviews (product_slug, customer_name, rating, text, order_number, verified_purchase, approved) VALUES (?, ?, ?, ?, ?, ?, 0) RETURNING id')
    .get(slug, name, b.rating, words, orderNumber, verified);
}));

router.post('/leads', form(async b => {
  const phone = text(b.phone, 'Mobile number', { max: 15 });
  if (!/^\d{10}$/.test(phone)) throw new FormError('Invalid phone number');
  if (!b.consent) throw new FormError('Consent required');
  const row = [text(b.name, 'Name', { max: 120 }), phone, text(b.dob, 'Date of birth', { max: 10, optional: true }), text(b.source, 'Source', { max: 40, optional: true }) || 'popup'];
  if (await db.prepare('SELECT id FROM leads WHERE phone = ?').get(phone)) return 200;
  await db.prepare('INSERT INTO leads (name, phone, dob, source) VALUES (?, ?, ?, ?)').run(...row);
}));

/* ---- Catalogue ---- */
const catalogue = activeProducts;

router.get('/products', async (_req, res) => {
  try {
    res.json(await catalogue());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch products' });
  }
});

// Google Merchant Center feed, served at /google-merchant-feed.tsv. Built from the database, so shoppers always see the selling price.
// Google's rule for a reduced product: `price` is the former price and `sale_price` the selling price. Without a former price, `price` is the selling price.
router.get('/merchant-feed', async (_req, res) => {
  try {
    const site = 'https://www.thesixthritu.in', cell = v => String(v ?? '').replace(/\s+/g, ' ').trim();
    const address = p => encodeURI(p.startsWith('/') ? site + p : p);
    const inr = paise => `${(paise / 100).toFixed(2)} INR`;
    const audience = { Male: 'For Him', Female: 'For Her', Unisex: 'Unisex' };
    const head = ['id', 'title', 'description', 'link', 'image_link', 'additional_image_link', 'price', 'sale_price', 'availability', 'condition', 'brand', 'google_product_category', 'product_type'];
    const rows = (await catalogue()).filter(p => p.price > 0).map(p => {
      const shots = p.gallery.length ? p.gallery : [p.image];
      return [p.slug, `${p.name} Extrait de Parfum by The Sixth Ritu`, p.description, `${site}/product/${p.slug}`, address(shots[0]), shots.slice(1, 3).map(address).join(','),
        inr(wasPrice(p) || p.price), wasPrice(p) ? inr(p.price) : '', p.in_stock ? 'in_stock' : 'out_of_stock', 'new', 'The Sixth Ritu', 'Health & Beauty > Personal Care > Cosmetics > Perfume & Cologne',
        ['Fragrances', 'Extrait de Parfum', audience[p.gender]].filter(Boolean).join(' > ')].map(cell).join('\t');
    });
    res.setHeader('Content-Type', 'text/tab-separated-values; charset=utf-8');
    res.send([head.join('\t'), ...rows].join('\n') + '\n');
  } catch (err) {
    res.status(500).json({ error: 'Could not build feed' });
  }
});

// Images uploaded in the admin panel. File names are unique and never reused, so they can be cached for good.
router.get('/media/:file', async (req, res) => {
  try {
    const row = await db.prepare("SELECT mime_type, data FROM media WHERE filename = ? AND data <> ''").get(req.params.file);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.setHeader('Content-Type', row.mime_type);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(Buffer.from(row.data, 'base64'));
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch image' });
  }
});

router.get('/categories', async (_req, res) => {
  try {
    const rows = await db.prepare(
      'SELECT id, slug, name, description, image, sort_order FROM categories WHERE active = 1 ORDER BY sort_order ASC'
    ).all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch categories' });
  }
});

const json = v => { try { return JSON.parse(v); } catch { return {}; } };
const approvedReviews = slug => db.prepare(`SELECT product_slug, customer_name, rating, text, verified_purchase, created_at FROM reviews
  WHERE approved = 1 ${slug ? 'AND product_slug = ?' : ''} ORDER BY created_at DESC LIMIT 20`).all(...slug ? [slug] : []);
const activePopup = async () => {
  const row = await db.prepare('SELECT id, title, type, content FROM popups WHERE active = 1 ORDER BY updated_at DESC LIMIT 1').get();
  return row ? { ...row, content: json(row.content) } : null;
};
const publishedPages = async () => (await db.prepare('SELECT slug, title, content FROM pages WHERE published = 1 ORDER BY created_at DESC').all()).map(r => ({ ...r, content: json(r.content) }));
const publicCoupons = () => db.prepare(
  `SELECT code, discount_amount, discount_type, max_discount, min_cart, description
   FROM coupons WHERE active = 1 AND visibility = 'public'
   AND (starts_at IS NULL OR starts_at <= NOW()) AND (expires_at IS NULL OR expires_at >= NOW())
   AND (max_uses = 0 OR current_uses < max_uses)
   ORDER BY display_order, id`
).all();

// Everything a storefront page needs, in one answer. It is the same for every visitor, so Vercel may keep it for a
// few seconds. The bag, checkout and any refused price ask with ?fresh, which is never stored. Prices and offers must
// both load; the rest is optional.
router.get('/store', async (req, res) => {
  try {
    const soft = p => p.catch(() => null);
    const [products, offers, reviews, pages, popup, coupons] = await Promise.all([
      catalogue(), activeOffers(), soft(approvedReviews()), soft(publishedPages()), soft(activePopup()), soft(publicCoupons()),
    ]);
    // Browsers always ask again. Only Vercel's own network keeps the copy.
    res.setHeader('Cache-Control', 'fresh' in req.query ? 'no-store' : 'public, max-age=0, must-revalidate');
    if (!('fresh' in req.query)) res.setHeader('Vercel-CDN-Cache-Control', 'max-age=15, stale-while-revalidate=45');
    res.json({ products, offers, reviews, pages, popup, coupons });
  } catch (err) {
    res.status(500).set('Cache-Control', 'no-store').json({ error: 'Could not fetch the shop' });
  }
});

router.get('/reviews', async (req, res) => {
  try {
    res.json(await approvedReviews(req.query.product && String(req.query.product)));
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch reviews' });
  }
});

router.get('/popups/active', async (_req, res) => {
  try {
    res.json(await activePopup());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch popup' });
  }
});

router.get('/pages/:slug', async (req, res) => {
  try {
    const row = await db.prepare(
      'SELECT slug, title, content FROM pages WHERE slug = ? AND published = 1'
    ).get(req.params.slug);
    if (!row) return res.status(404).json({ error: 'Page not found' });
    try { row.content = JSON.parse(row.content); } catch { row.content = {}; }
    res.json(row);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch page' });
  }
});

router.get('/pages', async (_req, res) => {
  try {
    res.json(await publishedPages());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch pages' });
  }
});

router.get('/offers/active', async (_req, res) => {
  try {
    res.json(await activeOffers());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch offers' });
  }
});

router.get('/coupons/public', async (_req, res) => {
  try {
    res.json(await publicCoupons());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch coupons' });
  }
});

router.get('/coupons/validate', async (req, res) => {
  try {
    if (!req.query.code) return res.status(400).json({ error: 'Code required' });
    const c = await usableCoupon(String(req.query.code));
    if (!c) return res.json({ valid: false });
    res.json({ valid: true, code: c.code, discount: c.amount, discountType: c.type, maxDiscount: c.max, minCart: c.min, eligible: c.eligible, excluded: c.excluded, comboMode: c.comboMode });
  } catch (err) {
    res.status(500).json({ error: 'Could not validate coupon' });
  }
});

export default router;
