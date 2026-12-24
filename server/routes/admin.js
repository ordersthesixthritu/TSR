import { Router } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import db from '../db/index.js';
import { authenticate, requireRole, verifyPassword, hashPassword, generateToken } from '../middleware/auth.js';
import { list, orderItems } from '../lib/catalogue.js';
import { generateInvoice } from '../services/invoice.js';
import * as emails from '../services/emails.js';

const router = Router();
// Memory only: Vercel has no writable disk, and its request limit is about 4.5 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } });
const editors = [authenticate, requireRole('super_admin', 'admin')];
const owners = [authenticate, requireRole('super_admin')];

class BadInput extends Error {}
const route = (message, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof BadInput) return res.status(400).json({ error: err.message });
    if (err.code === '23505') return res.status(409).json({ error: 'That code or web address is already in use.' });
    console.error(`admin ${req.method} ${req.path}:`, err.message);
    res.status(500).json({ error: message });
  }
};

/* ---- Field rules: every value is checked here before it reaches the database ---- */
const text = (label, max, required) => v => {
  const s = String(v ?? '').trim();
  if (required && !s) throw new BadInput(`${label} is required.`);
  if (s.length > max) throw new BadInput(`${label} is too long (${max} characters maximum).`);
  return s;
};
const whole = (label, min, max) => v => {
  if (!Number.isInteger(v) || v < min || v > max) throw new BadInput(`${label} must be a whole number between ${min} and ${max}.`);
  return v;
};
const money = (label, min) => v => {
  if (!Number.isInteger(v) || v < min || v > 100_000_00) throw new BadInput(`${label} must be between ₹${min / 100} and ₹1,00,000.`);
  return v;
};
const flag = () => v => (v === true || v === 1 ? 1 : 0);
const oneOf = (label, ...allowed) => v => { if (!allowed.includes(v)) throw new BadInput(`${label} is not valid.`); return v; };
const date = label => v => {
  if (v === null || v === '') return null;
  const d = new Date(v);
  if (Number.isNaN(+d)) throw new BadInput(`${label} is not a valid date.`);
  return d.toISOString();
};
const pattern = (label, re, hint, change = x => x) => v => {
  const s = change(String(v ?? '').trim());
  if (!re.test(s)) throw new BadInput(`${label} ${hint}`);
  return s;
};
const slugs = label => v => {
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw new BadInput(`${label} is not valid.`);
  return JSON.stringify([...new Set(v)]);
};
const images = v => {
  if (!Array.isArray(v) || !v.length) throw new BadInput('Add at least one image.');
  if (v.length > 12 || v.some(x => typeof x !== 'string' || !/^\/(?!\/)[^<>"'\\]+$/.test(x))) throw new BadInput('One of the images is not valid.');
  return JSON.stringify(v);
};
const read = (rules, body) => Object.fromEntries(Object.keys(rules).filter(k => body?.[k] !== undefined).map(k => [k, rules[k](body[k])]));

async function insert(table, values) {
  const cols = Object.keys(values);
  return db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING id`).get(...Object.values(values));
}
async function save(table, id, values, stamp = true) {
  const cols = Object.keys(values);
  if (!cols.length) throw new BadInput('Nothing to update.');
  return db.prepare(`UPDATE ${table} SET ${cols.map(c => `${c} = ?`).join(', ')}${stamp ? ', updated_at = NOW()' : ''} WHERE id = ? RETURNING id`).get(...Object.values(values), id);
}
const byId = (table, id) => /^\d{1,9}$/.test(id) ? db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) : undefined;
const missing = res => res.status(404).json({ error: 'This record no longer exists.' });
async function remove(res, table, id) {
  if (!/^\d{1,9}$/.test(id) || !await db.prepare(`DELETE FROM ${table} WHERE id = ? RETURNING id`).get(id)) return missing(res);
  res.json({ ok: true });
}

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) return res.status(400).json({ error: 'Email and password required' });

    const admin = await db.prepare('SELECT * FROM admins WHERE LOWER(email) = LOWER(?)').get(email.trim());
    if (!admin || !verifyPassword(password, admin.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    await db.prepare("UPDATE admins SET last_login = NOW() WHERE id = ?").run(admin.id);
    const token = generateToken(admin);
    res.json({ token, admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role } });
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

router.get('/me', authenticate, (req, res) => {
  res.json(req.admin);
});

// Staff change their own password here, and only by giving the current one. Nothing else in the code changes a password.
router.put('/me/password', authenticate, route('Could not change the password', async (req, res) => {
  const { current, next } = req.body || {};
  if (typeof current !== 'string' || typeof next !== 'string') throw new BadInput('Enter your current password and a new one.');
  if (next.length < 10 || Buffer.byteLength(next) > 72) throw new BadInput('The new password must have 10 to 72 characters.');
  const row = await db.prepare('SELECT password_hash FROM admins WHERE id = ?').get(req.admin.id);
  if (!verifyPassword(current, row.password_hash)) throw new BadInput('Your current password is not correct.');
  if (current === next) throw new BadInput('The new password is the same as the current one.');
  await db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashPassword(next), req.admin.id);
  res.json({ ok: true });
}));

router.get('/dashboard', authenticate, route('Could not fetch dashboard', async (_req, res) => {
  const [counts, recent] = await Promise.all([
    db.prepare(`SELECT
      (SELECT COUNT(*)::int FROM orders) AS orders,
      (SELECT COALESCE(SUM(total), 0)::int FROM orders WHERE payment_status = 'paid') AS revenue,
      (SELECT COUNT(*)::int FROM orders WHERE payment_status = 'paid' AND status IN ('confirmed','paid')) AS to_ship,
      (SELECT COUNT(*)::int FROM orders WHERE status = 'pending') AS pending_orders,
      (SELECT COUNT(*)::int FROM products WHERE active = 1) AS products,
      (SELECT COUNT(*)::int FROM leads) AS leads,
      (SELECT COUNT(*)::int FROM reviews WHERE approved = 0) AS reviews_waiting,
      (SELECT COUNT(*)::int FROM contact_messages WHERE status = 'new') AS new_messages,
      (SELECT COUNT(*)::int FROM newsletter_subscribers WHERE status = 'subscribed') AS subscribers,
      (SELECT COUNT(*)::int FROM failed_jobs WHERE resolved = 0) AS failed_jobs`).get(),
    db.prepare('SELECT id, order_number, customer_name, total, status, payment_status, created_at FROM orders ORDER BY created_at DESC LIMIT 5').all(),
  ]);
  res.json({ ...counts, recent_orders: recent });
}));

/* ---- Products ---- */
const productRules = {
  name: text('Name', 120, true), subtitle: text('Subtitle', 200), character: text('Character', 200), notes: text('Notes', 300),
  description: text('Description', 3000), mood: text('Mood', 100), gender: oneOf('Made for', '', 'Male', 'Female', 'Unisex'),
  price: money('Price', 100), original_price: v => v === null || v === '' || v === 0 ? null : money('Original price', 100)(v), gallery: images, active: flag(), in_stock: flag(), sort_order: whole('Order', 0, 9999),
  category_id: v => v === null || v === '' ? null : whole('Category', 1, 1e9)(Number(v)),
};
const productRow = p => ({ ...p, gallery: list(p.gallery).length ? list(p.gallery) : [p.image].filter(Boolean) });
const checkCategory = async v => { if (v.category_id && !await byId('categories', String(v.category_id))) throw new BadInput('That category no longer exists.'); };

router.get('/products', authenticate, route('Could not fetch products', async (_req, res) => {
  res.json((await db.prepare('SELECT * FROM products ORDER BY sort_order, id').all()).map(productRow));
}));

router.post('/products', editors, route('Could not create product', async (req, res) => {
  const values = {
    slug: pattern('Web address', /^[a-z0-9]+(-[a-z0-9]+)*$/, 'may only use small letters, numbers and single hyphens.')(req.body?.slug),
    ...read(productRules, { price: null, gallery: [], name: '', active: 0, ...req.body }),
  };
  await checkCategory(values);
  values.image = JSON.parse(values.gallery)[0];
  res.status(201).json(await insert('products', values));
}));

// Several prices at once: all of them change or none do. `from` is the price the person saw, so a stale screen cannot overwrite a newer price.
router.put('/products/prices', editors, route('Could not change prices', async (req, res) => {
  const list = req.body?.changes;
  if (!Array.isArray(list) || !list.length || list.length > 200) throw new BadInput('Choose at least one new price.');
  const ids = list.map(c => whole('Product', 1, 1e9)(c?.id)), from = list.map(c => whole('Current price', 0, 1e9)(c.from)), to = list.map(c => money('Price', 100)(c.to));
  if (new Set(ids).size !== ids.length) throw new BadInput('A product is listed twice.');
  const done = await db.prepare(
    `WITH v AS (SELECT * FROM unnest(?::int[], ?::int[], ?::int[]) AS t(id, was, now)),
          same AS (SELECT COUNT(*) AS n FROM (SELECT p.id FROM products p JOIN v ON v.id = p.id AND v.was = p.price FOR UPDATE OF p) locked)
     UPDATE products p SET price = v.now, updated_at = NOW() FROM v, same WHERE p.id = v.id AND same.n = ? RETURNING p.id`
  ).all(ids, from, to, ids.length);
  if (done.length !== ids.length) return res.status(409).json({ error: 'A price was changed somewhere else meanwhile. Nothing was saved. Close this window and try again.' });
  res.json({ ok: true, changed: done.length });
}));

router.put('/products/:id', editors, route('Could not update product', async (req, res) => {
  if (req.body?.slug !== undefined) throw new BadInput('The web address of a product cannot be changed: orders and Google links rely on it.');
  if (!await byId('products', req.params.id)) return missing(res);
  const values = read(productRules, req.body);
  await checkCategory(values);
  if (values.gallery) values.image = JSON.parse(values.gallery)[0];
  await save('products', req.params.id, values);
  res.json({ ok: true });
}));

router.delete('/products/:id', owners, route('Could not delete product', async (req, res) => {
  const p = await byId('products', req.params.id);
  if (!p) return missing(res);
  const sold = await db.prepare('SELECT id FROM orders WHERE items LIKE ? LIMIT 1').get(`%"slug":"${p.slug}"%`);
  if (sold) return res.status(409).json({ error: 'Customers have ordered this product, so it cannot be deleted. Hide it instead.' });
  await remove(res, 'products', req.params.id);
}));

/* ---- Orders ---- */
router.get('/orders', authenticate, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = parseInt(req.query.offset) || 0;
    const { status, payment_method, payment_status, search, date } = req.query;

    let where = [];
    let params = [];

    if (status) { where.push('status = ?'); params.push(status); }
    if (payment_method) { where.push('payment_method = ?'); params.push(payment_method); }
    if (payment_status) { where.push('payment_status = ?'); params.push(payment_status); }
    if (date === 'today') {
      where.push("created_at >= CURRENT_DATE");
    }
    if (search) {
      where.push("(order_number ILIKE ? OR customer_name ILIKE ? OR customer_email ILIKE ? OR customer_phone ILIKE ?)");
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }

    const clause = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = await db.prepare(`SELECT * FROM orders ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
    const total = (await db.prepare(`SELECT COUNT(*) as count FROM orders ${clause}`).get(...params)).count;
    res.json({ orders: rows, total });
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch orders' });
  }
});

router.get('/orders/export/csv', authenticate, async (_req, res) => {
  try {
    const rows = await db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
    const headers = ['Order Number','Date','Customer Name','Email','Phone','Address','City','State','Pincode','Items','Subtotal','Discount','Coupon','Total','Payment Method','Payment Status','Order Status','Razorpay Order ID','Razorpay Payment ID','Invoice','Tracking','Courier'];
    // Quoted, and never starting with a character a spreadsheet would run as a formula.
    const cell = v => `"${String(v ?? '').replace(/^[=+\-@\t]/, "'$&").replace(/"/g, '""')}"`;
    const csvRows = [headers.join(',')];
    for (const o of rows) {
      let itemNames = '';
      try { const items = JSON.parse(o.items || '[]'); itemNames = items.map(i => `${i.slug} x${i.qty}`).join('; '); } catch {}
      csvRows.push([
        o.order_number, o.created_at ? new Date(o.created_at).toISOString().slice(0,10) : '',
        cell(o.customer_name), cell(o.customer_email), cell(o.customer_phone),
        cell(o.shipping_address), cell(o.shipping_city), cell(o.shipping_state), cell(o.shipping_pincode),
        cell(itemNames), (o.subtotal/100).toFixed(2), (o.discount/100).toFixed(2), o.coupon_used,
        (o.total/100).toFixed(2), o.payment_method, o.payment_status, o.status,
        o.razorpay_order_id||'', o.razorpay_payment_id||'', o.invoice_number||'',
        cell(o.tracking_number), cell(o.courier)
      ].join(','));
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=tsr-orders-' + new Date().toISOString().slice(0,10) + '.csv');
    res.send(csvRows.join('\n'));
  } catch (err) {
    res.status(500).json({ error: 'Could not export orders' });
  }
});

router.get('/orders/:id', authenticate, async (req, res) => {
  try {
    const row = await db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const [items, sent] = await Promise.all([
      orderItems(row),
      db.prepare('SELECT id, type, recipient, status, last_error, created_at, sent_at FROM email_queue WHERE order_id = ? AND event_key IS NOT NULL ORDER BY id').all(row.id),
    ]);
    res.json({ ...row, items, emails: sent });
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch order' });
  }
});

router.get('/orders/:id/invoice', authenticate, route('Could not fetch invoice', async (req, res) => {
  const row = await db.prepare('SELECT i.pdf_data, i.order_number FROM invoices i JOIN orders o ON o.order_number = i.order_number WHERE o.id = ?').get(req.params.id);
  if (!row?.pdf_data) return res.status(404).json({ error: 'No invoice exists for this order yet.' });
  res.setHeader('Content-Type', 'application/pdf');
  res.send(Buffer.from(row.pdf_data, 'base64'));
}));

router.put('/orders/:id/status', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    if (!await byId('orders', req.params.id)) return missing(res);
    const status = req.body?.status;
    const valid = ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded'];
    if (!valid.includes(status)) return res.status(400).json({ error: 'Invalid status' });

    // Only a real change counts, so saving the same status twice does nothing.
    const order = await db.prepare('UPDATE orders SET status = ?, updated_at = NOW() WHERE id = ? AND status <> ? RETURNING *').get(status, req.params.id, status);
    if (!order) return res.json({ ok: true, unchanged: true });
    emails.inBackground(emails.syncSheet(order));
    const email = await emails.orderStatusChanged(order);

    if (status === 'delivered' && !order.invoice_number) {
      try {
        await emails.invoiceReady(order, (await generateInvoice(order)).invoiceNumber);
      } catch (err) {
        console.error('Invoice generation error on delivery:', err.message);
      }
    }

    res.json({ ok: true, email });
  } catch (err) {
    res.status(500).json({ error: 'Could not update order status' });
  }
});

router.put('/orders/:id/payment-status', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    if (!await byId('orders', req.params.id)) return missing(res);
    const { payment_status } = req.body;
    const valid = ['unpaid', 'pending', 'paid', 'failed', 'partially_refunded', 'refunded'];
    if (!valid.includes(payment_status)) return res.status(400).json({ error: 'Invalid payment status' });

    const order = await db.prepare('UPDATE orders SET payment_status = ?, updated_at = NOW() WHERE id = ? RETURNING *').get(payment_status, req.params.id);
    emails.inBackground(emails.syncSheet(order));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not update payment status' });
  }
});

router.put('/orders/:id/tracking', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    if (!await byId('orders', req.params.id)) return missing(res);
    const line = v => String(v ?? '').replace(/\s+/g, ' ').trim();
    const number = line(req.body?.tracking_number), courier = line(req.body?.courier);
    if (!number) return res.status(400).json({ error: 'Tracking number required' });
    if (number.length > 60 || courier.length > 60) return res.status(400).json({ error: 'Tracking number and courier may have 60 characters at most.' });

    const order = await db.prepare(
      'UPDATE orders SET tracking_number = ?, courier = ?, updated_at = NOW() WHERE id = ? AND (tracking_number <> ? OR courier <> ?) RETURNING *'
    ).get(number, courier, req.params.id, number, courier);
    if (!order) return res.json({ ok: true, unchanged: true });
    emails.inBackground(emails.syncSheet(order));
    res.json({ ok: true, email: await emails.trackingChanged(order) });
  } catch (err) {
    res.status(500).json({ error: 'Could not update tracking' });
  }
});

router.post('/orders/:id/invoice', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const existing = await db.prepare("SELECT invoice_number, pdf_data <> '' AS has_pdf FROM invoices WHERE order_number = ?").get(order.order_number);
    if (req.body?.action === 'resend') {
      if (!existing) return res.status(400).json({ error: 'No invoice exists for this order. Generate one first.' });
      if (!existing.has_pdf) return res.status(400).json({ error: 'Invoice PDF data not found' });
      return res.json({ ok: true, action: 'resent', email: await emails.invoiceReady(order, existing.invoice_number, true) });
    }

    if (existing) return res.status(400).json({ error: 'Invoice already exists for this order' });
    const { invoiceNumber } = await generateInvoice(order);
    res.json({ ok: true, invoiceNumber, email: await emails.invoiceReady(order, invoiceNumber) });
  } catch (err) {
    res.status(500).json({ error: 'Could not generate invoice: ' + err.message });
  }
});

/* ---- Coupons ---- */
const couponRules = {
  code: pattern('Code', /^[A-Z0-9_-]{3,30}$/, 'must be 3 to 30 letters, numbers, hyphens or underscores.', c => c.toUpperCase()),
  discount_type: oneOf('Discount type', 'fixed', 'percentage'), discount_amount: money('Discount', 0), max_discount: money('Maximum discount', 0),
  min_cart: money('Minimum order', 0), max_uses: whole('Total uses', 0, 1e6), per_customer_limit: whole('Uses per customer', 0, 1000),
  active: flag(), starts_at: date('Start date'), expires_at: date('End date'), eligible_products: slugs('Products'), excluded_products: slugs('Excluded products'),
  visibility: oneOf('Visibility', 'public', 'hidden'), combo_mode: oneOf('Combo rule', 'outside_set', 'never'), display_order: whole('Order', 0, 9999), description: text('Description', 200),
};
function checkCoupon(c) {
  if (c.discount_type === 'percentage' && c.discount_amount > 100) throw new BadInput('A percentage discount cannot be more than 100.');
  if (!(c.discount_amount > 0)) throw new BadInput('Enter the discount.');
  if (c.starts_at && c.expires_at && new Date(c.starts_at) >= new Date(c.expires_at)) throw new BadInput('The end date must be after the start date.');
}
const couponRow = c => ({ ...c, eligible_products: list(c.eligible_products), excluded_products: list(c.excluded_products) });

router.get('/coupons', authenticate, route('Could not fetch coupons', async (_req, res) => {
  res.json((await db.prepare('SELECT * FROM coupons ORDER BY created_at DESC, id DESC').all()).map(couponRow));
}));
router.post('/coupons', editors, route('Could not create coupon', async (req, res) => {
  const values = read(couponRules, { code: '', discount_type: 'fixed', discount_amount: 0, active: 0, ...req.body });
  checkCoupon(values);
  res.status(201).json(await insert('coupons', values));
}));
router.put('/coupons/:id', editors, route('Could not update coupon', async (req, res) => {
  const current = await byId('coupons', req.params.id);
  if (!current) return missing(res);
  const values = read(couponRules, req.body);
  checkCoupon({ ...current, ...values });
  await save('coupons', req.params.id, values, false);
  res.json({ ok: true });
}));
router.delete('/coupons/:id', owners, route('Could not delete coupon', (req, res) => remove(res, 'coupons', req.params.id)));

/* ---- Reviews. Customers write them; staff may only approve, hide or delete. "Verified" cannot be set by hand. ---- */
router.get('/reviews', authenticate, route('Could not fetch reviews', async (_req, res) => {
  res.json(await db.prepare('SELECT * FROM reviews ORDER BY approved, created_at DESC LIMIT 500').all());
}));
router.put('/reviews/:id', editors, route('Could not update review', async (req, res) => {
  if (!await byId('reviews', req.params.id)) return missing(res);
  await save('reviews', req.params.id, read({ approved: flag() }, req.body), false);
  res.json({ ok: true });
}));
router.delete('/reviews/:id', editors, route('Could not delete review', (req, res) => remove(res, 'reviews', req.params.id)));

/* ---- Contact messages and newsletter ---- */
router.get('/messages', authenticate, route('Could not fetch messages', async (_req, res) => {
  res.json(await db.prepare('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 500').all());
}));
router.put('/messages/:id', editors, route('Could not update message', async (req, res) => {
  if (!await byId('contact_messages', req.params.id)) return missing(res);
  await save('contact_messages', req.params.id, read({ status: oneOf('Status', 'new', 'read', 'replied', 'archived') }, req.body));
  res.json({ ok: true });
}));
router.delete('/messages/:id', editors, route('Could not delete message', (req, res) => remove(res, 'contact_messages', req.params.id)));

router.get('/subscribers', authenticate, route('Could not fetch subscribers', async (_req, res) => {
  res.json(await db.prepare('SELECT * FROM newsletter_subscribers ORDER BY created_at DESC LIMIT 10000').all());
}));
router.put('/subscribers/:id', editors, route('Could not update subscriber', async (req, res) => {
  if (!await byId('newsletter_subscribers', req.params.id)) return missing(res);
  await save('newsletter_subscribers', req.params.id, read({ status: oneOf('Status', 'subscribed', 'unsubscribed') }, req.body));
  res.json({ ok: true });
}));
router.delete('/subscribers/:id', editors, route('Could not delete subscriber', (req, res) => remove(res, 'newsletter_subscribers', req.params.id)));

/* ---- Which services are connected (never their values), and background tasks that failed ---- */
router.get('/status', authenticate, route('Could not fetch status', async (_req, res) => {
  const has = (...keys) => keys.every(k => !!process.env[k]);
  res.json({
    services: [
      ['Razorpay payments', has('RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET')],
      ['Razorpay webhook', has('RAZORPAY_WEBHOOK_SECRET')],
      ['Emails and order sheet (Google Apps Script)', emails.isConnected()],
      ['Permanent admin sessions', has('ADMIN_JWT_SECRET')],
    ],
    failed_jobs: await db.prepare('SELECT f.id, f.job_type, f.error, f.payload, f.created_at, o.order_number FROM failed_jobs f LEFT JOIN orders o ON o.id = f.order_id WHERE f.resolved = 0 ORDER BY f.created_at DESC LIMIT 50').all(),
  });
}));
// Asked for separately because Google can take a few seconds to answer.
router.get('/emails/script', authenticate, route('Could not reach Google', async (_req, res) => {
  const version = await emails.scriptVersion();
  res.json({ version, ready: version >= 2 });
}));
router.post('/emails/test', editors, route('Could not send the test', async (_req, res) => {
  res.json(await emails.sendTest());
}));
router.post('/emails/:id/retry', editors, route('Could not send the email', async (req, res) => {
  if (!await byId('email_queue', req.params.id)) return missing(res);
  res.json(await emails.retry(req.params.id));
}));
router.put('/failed-jobs/:id', editors, route('Could not update task', async (req, res) => {
  if (!await byId('failed_jobs', req.params.id)) return missing(res);
  await save('failed_jobs', req.params.id, { resolved: 1 }, false);
  res.json({ ok: true });
}));

router.get('/pages', authenticate, async (req, res) => {
  try {
    res.json(await db.prepare('SELECT * FROM pages ORDER BY created_at DESC').all());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch pages' });
  }
});

router.get('/pages/:id', authenticate, async (req, res) => {
  try {
    const row = await db.prepare('SELECT * FROM pages WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Page not found' });
    res.json(row);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch page' });
  }
});

router.post('/pages', authenticate, requireRole('super_admin', 'admin', 'editor'), async (req, res) => {
  try {
    const { slug, title, content, published } = req.body;
    if (!slug || !title) return res.status(400).json({ error: 'Slug and title required' });

    const result = await db.prepare(
      'INSERT INTO pages (slug, title, content, published) VALUES (?, ?, ?, ?)'
    ).run(slug, title, JSON.stringify(content || {}), published ?? 0);

    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err) {
    res.status(500).json({ error: 'Could not create page' });
  }
});

router.put('/pages/:id', authenticate, requireRole('super_admin', 'admin', 'editor'), async (req, res) => {
  try {
    const { slug, title, content, published } = req.body;
    const sets = [];
    const vals = [];

    if (slug !== undefined) { sets.push('slug = ?'); vals.push(slug); }
    if (title !== undefined) { sets.push('title = ?'); vals.push(title); }
    if (content !== undefined) { sets.push('content = ?'); vals.push(JSON.stringify(content)); }
    if (published !== undefined) { sets.push('published = ?'); vals.push(published); }

    if (!sets.length) return res.status(400).json({ error: 'No fields to update' });
    sets.push("updated_at = NOW()");
    vals.push(req.params.id);
    await db.prepare(`UPDATE pages SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not update page' });
  }
});

router.delete('/pages/:id', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    await db.prepare('DELETE FROM pages WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete page' });
  }
});

router.get('/popups', authenticate, async (req, res) => {
  try {
    res.json(await db.prepare('SELECT * FROM popups ORDER BY created_at DESC').all());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch popups' });
  }
});

router.post('/popups', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    const { title, type, content, active } = req.body;
    if (!title) return res.status(400).json({ error: 'Title required' });

    const result = await db.prepare(
      'INSERT INTO popups (title, type, content, active) VALUES (?, ?, ?, ?)'
    ).run(title, type || 'welcome', JSON.stringify(content || {}), active ?? 0);

    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err) {
    res.status(500).json({ error: 'Could not create popup' });
  }
});

router.put('/popups/:id', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    const { title, type, content, active } = req.body;
    const sets = [];
    const vals = [];

    if (title !== undefined) { sets.push('title = ?'); vals.push(title); }
    if (type !== undefined) { sets.push('type = ?'); vals.push(type); }
    if (content !== undefined) { sets.push('content = ?'); vals.push(JSON.stringify(content)); }
    if (active !== undefined) { sets.push('active = ?'); vals.push(active); }

    if (!sets.length) return res.status(400).json({ error: 'No fields to update' });
    sets.push("updated_at = NOW()");
    vals.push(req.params.id);
    await db.prepare(`UPDATE popups SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not update popup' });
  }
});

router.delete('/popups/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    await db.prepare('DELETE FROM popups WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete popup' });
  }
});

router.get('/settings', authenticate, async (req, res) => {
  try {
    const rows = await db.prepare('SELECT * FROM settings').all();
    const obj = {};
    for (const r of rows) obj[r.key] = JSON.parse(r.value);
    res.json(obj);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch settings' });
  }
});

router.put('/settings/:key', authenticate, requireRole('super_admin', 'admin'), async (req, res) => {
  try {
    const { value } = req.body;
    await db.prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, NOW()) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    ).run(req.params.key, JSON.stringify(value));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not update setting' });
  }
});

/* ---- Combo offers ---- */
const offerRules = {
  title: text('Name', 80, true), description: text('Description', 200), pick_count: whole('Number of fragrances', 2, 10), combo_price: money('Combo price', 100),
  eligible_products: slugs('Products'), allow_duplicates: flag(), max_uses: whole('Total uses', 0, 1e6), active: flag(), starts_at: date('Start date'), ends_at: date('End date'),
};
async function checkOffer(o) {
  if (o.starts_at && o.ends_at && new Date(o.starts_at) >= new Date(o.ends_at)) throw new BadInput('The end date must be after the start date.');
  const chosen = list(o.eligible_products);
  const prices = (await db.prepare('SELECT slug, price FROM products WHERE active = 1').all()).filter(p => !chosen.length || chosen.includes(p.slug)).map(p => p.price).sort((a, b) => b - a);
  if (!o.allow_duplicates && prices.length < o.pick_count) throw new BadInput(`Choose at least ${o.pick_count} products, or allow the same fragrance twice.`);
  const full = o.allow_duplicates ? (prices[0] || 0) * o.pick_count : prices.slice(0, o.pick_count).reduce((n, p) => n + p, 0);
  return o.combo_price >= full ? 'Saved. At current product prices this combo gives no saving, so customers will not see it applied.' : undefined;
}

router.get('/offers', authenticate, route('Could not fetch offers', async (_req, res) => {
  res.json((await db.prepare("SELECT * FROM offers WHERE type = 'combo' ORDER BY pick_count, id").all()).map(o => ({ ...o, eligible_products: list(o.eligible_products) })));
}));
router.post('/offers', editors, route('Could not create offer', async (req, res) => {
  const values = read(offerRules, { title: '', pick_count: 0, combo_price: 0, eligible_products: [], allow_duplicates: 1, active: 0, ...req.body });
  const note = await checkOffer(values);
  res.status(201).json({ ...await insert('offers', { type: 'combo', ...values }), note });
}));
router.put('/offers/:id', editors, route('Could not update offer', async (req, res) => {
  const current = await byId('offers', req.params.id);
  if (!current) return missing(res);
  const values = read(offerRules, req.body);
  const note = await checkOffer({ ...current, ...values });
  await save('offers', req.params.id, values);
  res.json({ ok: true, note });
}));
router.delete('/offers/:id', owners, route('Could not delete offer', (req, res) => remove(res, 'offers', req.params.id)));

/* ---- Categories ---- */
const categoryRules = { name: text('Name', 80, true), description: text('Description', 500), sort_order: whole('Order', 0, 9999), active: flag() };

router.get('/categories', authenticate, route('Could not fetch categories', async (_req, res) => {
  res.json(await db.prepare('SELECT c.*, (SELECT COUNT(*)::int FROM products p WHERE p.category_id = c.id) AS products FROM categories c ORDER BY sort_order, id').all());
}));
router.post('/categories', editors, route('Could not create category', async (req, res) => {
  const slug = pattern('Web address', /^[a-z0-9]+(-[a-z0-9]+)*$/, 'may only use small letters, numbers and single hyphens.')(req.body?.slug);
  res.status(201).json(await insert('categories', { slug, ...read(categoryRules, { name: '', ...req.body }) }));
}));
router.put('/categories/:id', editors, route('Could not update category', async (req, res) => {
  if (!await byId('categories', req.params.id)) return missing(res);
  await save('categories', req.params.id, read(categoryRules, req.body));
  res.json({ ok: true });
}));
router.delete('/categories/:id', owners, route('Could not delete category', async (req, res) => {
  const used = await db.prepare('SELECT COUNT(*)::int AS n FROM products WHERE category_id = ?').get(req.params.id);
  if (used.n) return res.status(409).json({ error: 'Move the products in this category first.' });
  await remove(res, 'categories', req.params.id);
}));

router.get('/leads', authenticate, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const offset = parseInt(req.query.offset) || 0;
    const rows = await db.prepare('SELECT * FROM leads ORDER BY created_at DESC LIMIT ? OFFSET ?').all(limit, offset);
    const total = (await db.prepare('SELECT COUNT(*) as count FROM leads').get()).count;
    res.json({ leads: rows, total });
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch leads' });
  }
});

router.delete('/leads/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    await db.prepare('DELETE FROM leads WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete lead' });
  }
});

/* ---- Images ---- */
const kinds = [['image/jpeg', 'jpg', b => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))], ['image/png', 'png', b => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))],
  ['image/webp', 'webp', b => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP']];

router.get('/media', authenticate, route('Could not fetch images', async (_req, res) => {
  res.json(await db.prepare('SELECT id, filename, original_name, mime_type, size, path, created_at FROM media ORDER BY created_at DESC').all());
}));
router.post('/media/upload', editors, upload.single('file'), route('Could not upload image', async (req, res) => {
  if (!req.file) throw new BadInput('Choose an image.');
  const kind = kinds.find(k => k[2](req.file.buffer)); // decided by the file's contents, not its name
  if (!kind) throw new BadInput('Please upload a JPG, PNG or WebP image.');
  const filename = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${kind[1]}`, url = `/api/public/media/${filename}`;
  const row = await insert('media', { filename, original_name: String(req.file.originalname).slice(0, 200), mime_type: kind[0], size: req.file.size, path: url, data: req.file.buffer.toString('base64') });
  res.status(201).json({ ...row, path: url });
}));
router.delete('/media/:id', editors, route('Could not delete image', async (req, res) => {
  const row = await byId('media', req.params.id);
  if (!row) return missing(res);
  if (await db.prepare('SELECT id FROM products WHERE POSITION(? IN gallery) > 0').get(row.path)) return res.status(409).json({ error: 'This image is used by a product. Remove it there first.' });
  await remove(res, 'media', req.params.id);
}));

router.get('/admins', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    res.json(await db.prepare('SELECT id, email, name, role, created_at, last_login FROM admins ORDER BY created_at ASC').all());
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch admins' });
  }
});

router.post('/admins', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    const { email, password, name, role } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    const validRoles = ['super_admin', 'admin', 'editor'];
    if (role && !validRoles.includes(role)) return res.status(400).json({ error: 'Invalid role' });

    const hash = hashPassword(password);
    const result = await db.prepare(
      'INSERT INTO admins (email, password_hash, name, role) VALUES (?, ?, ?, ?)'
    ).run(email, hash, name || '', role || 'editor');

    res.status(201).json({ id: result.lastInsertRowid });
  } catch (err) {
    res.status(500).json({ error: 'Could not create admin' });
  }
});

router.delete('/admins/:id', authenticate, requireRole('super_admin'), async (req, res) => {
  try {
    if (req.admin.id === parseInt(req.params.id)) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }
    await db.prepare('DELETE FROM admins WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete admin' });
  }
});

export default router;
