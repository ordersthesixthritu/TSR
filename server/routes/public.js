import { Router } from 'express';
import db from '../db/index.js';

const router = Router();

router.post('/leads', async (req, res) => {
  const { name, phone, dob, source, consent } = req.body;
  if (!name || !phone) return res.status(400).json({ error: 'Name and phone required' });
  if (!/^\d{10}$/.test(phone)) return res.status(400).json({ error: 'Invalid phone number' });
  if (!consent) return res.status(400).json({ error: 'Consent required' });

  try {
    const existing = await db.prepare('SELECT id FROM leads WHERE phone = ?').get(phone.trim());
    if (existing) return res.json({ ok: true, duplicate: true });

    await db.prepare(
      'INSERT INTO leads (name, phone, dob, source) VALUES (?, ?, ?, ?)'
    ).run(name.trim(), phone.trim(), dob || '', source || 'popup');

    res.status(201).json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Could not save lead' });
  }
});

router.get('/products', async (_req, res) => {
  try {
    const rows = await db.prepare(
      'SELECT p.slug, p.name, p.subtitle, p.character, p.notes, p.description, p.price, p.image, p.mood, p.gender, p.category_id, c.slug AS category_slug, c.name AS category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.active = 1 ORDER BY p.sort_order ASC'
    ).all();
    // Dev fixtures: overlay approved ₹1,199 pricing in development
    if (process.env.NODE_ENV === 'development') {
      rows.forEach(r => { if (r.price === 149900) r.price = 119900; r._dev_fixture = true; });
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch products' });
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

router.get('/reviews', async (req, res) => {
  try {
    const slug = req.query.product;
    let query = 'SELECT product_slug, customer_name, rating, text, verified_purchase, created_at FROM reviews WHERE approved = 1';
    const params = [];
    if (slug) {
      query += ' AND product_slug = ?';
      params.push(slug);
    }
    query += ' ORDER BY created_at DESC LIMIT 20';
    res.json(await db.prepare(query).all(...params));
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch reviews' });
  }
});

router.get('/settings/:key', async (req, res) => {
  try {
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?').get(req.params.key);
    if (!row) return res.status(404).json({ error: 'Setting not found' });
    res.json(JSON.parse(row.value));
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch setting' });
  }
});

router.get('/popups/active', async (_req, res) => {
  try {
    const row = await db.prepare(
      "SELECT id, title, type, content FROM popups WHERE active = 1 ORDER BY updated_at DESC LIMIT 1"
    ).get();
    if (!row) return res.json(null);
    try { row.content = JSON.parse(row.content); } catch { row.content = {}; }
    res.json(row);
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
    const rows = await db.prepare(
      'SELECT slug, title, content FROM pages WHERE published = 1 ORDER BY created_at DESC'
    ).all();
    rows.forEach(r => { try { r.content = JSON.parse(r.content); } catch { r.content = {}; } });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch pages' });
  }
});

router.get('/offers/active', async (_req, res) => {
  try {
    const now = new Date().toISOString();
    const rows = await db.prepare(
      `SELECT id, type, title, description, pick_count, combo_price, buy_qty, get_qty, get_discount_pct, eligible_products, reward_products, allow_duplicates, promo_message, show_on_homepage, show_in_cart, starts_at, ends_at
       FROM offers WHERE active = 1
       AND (starts_at IS NULL OR starts_at <= ?)
       AND (ends_at IS NULL OR ends_at >= ?)
       ORDER BY priority DESC, created_at ASC`
    ).all(now, now);
    rows.forEach(r => {
      try { r.eligible_products = JSON.parse(r.eligible_products); } catch { r.eligible_products = []; }
      try { r.reward_products = JSON.parse(r.reward_products); } catch { r.reward_products = []; }
    });
    // Dev fixtures: when no active offers exist in development, return approved config
    if (rows.length === 0 && process.env.NODE_ENV === 'development') {
      const allSlugs = ['dark-monsoon','royal-zafran-rose','golden-ritual','golden-leaf','crystal-bloom','flora-silk'];
      const unitPrice = 119900;
      const duoSave = (unitPrice * 2 - 224900) / 100;
      const trioSave = (unitPrice * 3 - 324900) / 100;
      return res.json([
        { id: -1, type:'combo', title:'Pick Any 2', description:'Choose any 2 luxury fragrances at a special price', pick_count:2, combo_price:224900, buy_qty:0, get_qty:0, get_discount_pct:100, eligible_products:allSlugs, reward_products:[], allow_duplicates:0, promo_message:null, show_on_homepage:1, show_in_cart:1, starts_at:null, ends_at:null, _dev_fixture:true },
        { id: -2, type:'combo', title:'Pick Any 3', description:'Choose any 3 luxury fragrances at an exclusive price', pick_count:3, combo_price:324900, buy_qty:0, get_qty:0, get_discount_pct:100, eligible_products:allSlugs, reward_products:[], allow_duplicates:0, promo_message:null, show_on_homepage:1, show_in_cart:1, starts_at:null, ends_at:null, _dev_fixture:true },
      ]);
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch offers' });
  }
});

router.get('/coupons/public', async (_req, res) => {
  try {
    const now = new Date().toISOString();
    const rows = await db.prepare(
      `SELECT code, discount_amount, discount_type, description
       FROM coupons WHERE active = 1 AND visibility = 'public'
       AND (starts_at IS NULL OR starts_at <= ?)
       AND (expires_at IS NULL OR expires_at >= ?)
       ORDER BY display_order ASC, created_at ASC`
    ).all(now, now);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch coupons' });
  }
});

router.get('/coupons/validate', async (req, res) => {
  try {
    const code = (req.query.code || '').toUpperCase().trim();
    if (!code) return res.status(400).json({ error: 'Code required' });
    const row = await db.prepare(
      'SELECT code, discount_amount, discount_type, max_discount, min_cart, max_uses, current_uses, active, expires_at, starts_at FROM coupons WHERE code = ?'
    ).get(code);
    if (!row || !row.active) return res.json({ valid: false });
    if (row.max_uses > 0 && row.current_uses >= row.max_uses) return res.json({ valid: false });
    if (row.starts_at && new Date(row.starts_at) > new Date()) return res.json({ valid: false });
    if (row.expires_at && new Date(row.expires_at) < new Date()) return res.json({ valid: false });
    res.json({ valid: true, code: row.code, discount: row.discount_amount, discountType: row.discount_type || 'fixed', maxDiscount: row.max_discount || 0, minCart: row.min_cart });
  } catch (err) {
    res.status(500).json({ error: 'Could not validate coupon' });
  }
});

export default router;
