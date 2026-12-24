import { Router } from 'express';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import db from '../db/index.js';
import { priceOrder } from '../lib/pricing.js';
import { activeOffers, usableCoupon, orderItems } from '../lib/catalogue.js';
import { updateOrderInSheet } from '../services/sheets.js';
import { generateInvoice } from '../services/invoice.js';

const router = Router();
const MAX_QTY = 10;

let _razorpay;
function getRazorpay() {
  if (!_razorpay) {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) throw new Error('Razorpay credentials not configured');
    _razorpay = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
  }
  return _razorpay;
}

class OrderError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// The browser may only say which fragrances and how many. Anything else on an item (a price, a discount) is refused.
function readItems(items) {
  if (!Array.isArray(items) || !items.length) throw new OrderError(400, 'Your bag is empty.');
  if (items.length > 50) throw new OrderError(400, 'Your bag has too many items.');
  const seen = new Set();
  return items.map(i => {
    const clean = i && typeof i === 'object' && Object.keys(i).every(k => k === 'slug' || k === 'qty');
    if (!clean || typeof i.slug !== 'string' || !Number.isInteger(i.qty) || i.qty < 1 || i.qty > MAX_QTY || seen.has(i.slug)) {
      throw new OrderError(400, 'Something in your bag is not valid. Please refresh the page and try again.');
    }
    seen.add(i.slug);
    return { slug: i.slug, qty: i.qty };
  });
}

// Prices the order from the database alone, then checks that anything the browser claimed agrees with it.
async function quote(body, customer) {
  const items = readItems(body.items);
  const couponCode = body.coupon ? String(body.coupon).trim().toUpperCase() : '';
  const [products, offers, coupon] = await Promise.all([
    db.prepare('SELECT slug, name, price, in_stock FROM products WHERE active = 1 AND slug = ANY(?)').all(items.map(i => i.slug)),
    activeOffers(),
    couponCode ? usableCoupon(couponCode) : null,
  ]);
  const bySlug = new Map(products.map(p => [p.slug, p]));
  const lines = items.map(i => {
    const p = bySlug.get(i.slug);
    if (!p || !(p.price > 0)) throw new OrderError(400, 'A fragrance in your bag is no longer available. Please refresh the page.');
    if (!p.in_stock) throw new OrderError(409, `${p.name} is currently sold out. Please remove it to continue.`);
    return { ...i, name: p.name, unit: p.price };
  });

  if (couponCode && !coupon) throw new OrderError(409, 'This coupon is no longer valid. Please remove it to continue.');
  const priced = priceOrder({ lines, offers, coupon });
  if (coupon && coupon.perCustomer > 0 && priced.couponSaving > 0) {
    const used = await db.prepare(
      "SELECT COUNT(*)::int AS n FROM orders WHERE coupon_used = ? AND payment_status = 'paid' AND (customer_email = ? OR customer_phone = ?)"
    ).get(coupon.code, customer.email, customer.phone);
    if (used.n >= coupon.perCustomer) throw new OrderError(409, 'You have already used this coupon. Please remove it to continue.');
  }

  const changed = () => new OrderError(409, 'Prices were updated. Please review the new total before paying.');
  if (body.expectedTotal !== undefined && body.expectedTotal !== priced.total) throw changed();
  if (body.comboSelections !== undefined) {
    const claim = body.comboSelections;
    const key = slugs => [...slugs].sort().join();
    const agrees = Array.isArray(claim) && (claim.length === 0 ? !priced.offer
      : claim.length === 1 && priced.offer && claim[0]?.offerId === priced.offer.id && Array.isArray(claim[0].slugs) && key(claim[0].slugs) === key(priced.slugs));
    if (!agrees) throw changed();
  }
  if (!Number.isInteger(priced.total) || priced.total < 100) throw new OrderError(400, 'This order cannot be paid online. Please contact us.');
  return { ...priced, lines, couponCode: priced.couponSaving > 0 ? coupon.code : '' };
}

const generateOrderNumber = () => `TSR-${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`.toUpperCase();

function normalizeCustomer(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  return {
    name: text(raw.name, 120),
    email: text(raw.email, 200).toLowerCase(),
    phone: text(raw.phone || raw.mobile, 20).replace(/\s/g, ''),
    address: [raw.address || raw.address1, raw.address2, raw.landmark].map(v => text(v, 250)).filter(Boolean).join(', '),
    city: text(raw.city, 100),
    state: text(raw.state, 100),
    pincode: text(raw.pincode || raw.pin, 10),
  };
}

function validateCustomer(customer) {
  if (!customer) return 'Customer details required';
  if (customer.name.length < 2) return 'Full name is required';
  if (!/^[6-9]\d{9}$/.test(customer.phone)) return 'Valid 10-digit Indian mobile number required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) return 'Valid email address required';
  if (customer.address.length < 5) return 'Shipping address required';
  if (customer.city.length < 2) return 'City is required';
  if (!customer.state) return 'State is required';
  if (!/^\d{6}$/.test(customer.pincode)) return 'Valid 6-digit pincode required';
  return null;
}

router.post('/create-order', async (req, res) => {
  try {
    const body = req.body || {};
    if (body.paymentMethod === 'cod') {
      return res.status(400).json({ error: 'Cash on Delivery is currently unavailable. Please use online payment.' });
    }
    if (body.paymentMethod !== undefined && body.paymentMethod !== 'prepaid') return res.status(400).json({ error: 'Unknown payment method' });

    const customer = normalizeCustomer(body.customer);
    const customerError = validateCustomer(customer);
    if (customerError) return res.status(400).json({ error: customerError });

    const q = await quote(body, customer);
    const orderNumber = generateOrderNumber();
    const orderItems = q.lines.map(l => ({ slug: l.slug, qty: l.qty, name: l.name, price: l.unit }));
    const notes = q.offer ? JSON.stringify({
      combos: [{ offerId: q.offer.id, title: q.offer.title, slugs: q.slugs, comboPrice: q.offer.combo_price }],
      comboDiscount: q.saving, couponDiscount: q.couponSaving,
    }) : '';

    const rzpOrder = await getRazorpay().orders.create({
      amount: q.total,
      currency: 'INR',
      receipt: orderNumber,
      notes: {
        items: q.lines.map(l => `${l.slug} x${l.qty}`).join(', ').slice(0, 250),
        coupon: q.couponCode,
        customer_name: customer.name,
        customer_phone: customer.phone,
      },
    });
    if (rzpOrder.amount !== q.total) throw new Error('Razorpay order amount differs from the priced total');

    await db.prepare(
      `INSERT INTO orders (order_number, razorpay_order_id, status, payment_method, payment_status, customer_name, customer_email, customer_phone, shipping_address, shipping_city, shipping_state, shipping_pincode, items, subtotal, discount, combo_discount, coupon_discount, offer_id, total, coupon_used, notes)
       VALUES (?, ?, 'pending', 'prepaid', 'unpaid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      orderNumber, rzpOrder.id,
      customer.name, customer.email, customer.phone, customer.address, customer.city, customer.state, customer.pincode,
      JSON.stringify(orderItems), q.subtotal, q.discount, q.saving, q.couponSaving, q.offer?.id ?? null, q.total, q.couponCode, notes
    );

    res.json({
      orderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      orderNumber,
      prefill: { name: customer.name, email: customer.email, contact: customer.phone },
    });
  } catch (err) {
    if (err instanceof OrderError) return res.status(err.status).json({ error: err.message });
    console.error('create-order error:', err?.message || err?.error?.description || 'unknown');
    res.status(500).json({ error: 'Could not create order' });
  }
});

function signatureMatches(secret, payload, signature) {
  if (!secret || typeof signature !== 'string') return false;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest();
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && crypto.timingSafeEqual(expected, given);
}

// Marks an order paid exactly once. Both the browser's /verify call and Razorpay's webhook come here; only the
// first one gets the row back, so coupon and offer usage, the invoice and the notification can never run twice.
async function confirmPayment(razorpayOrderId, paymentId) {
  const order = await db.prepare(
    `WITH paid AS (
       UPDATE orders SET payment_status = 'paid', razorpay_payment_id = ?, paid_at = NOW(), updated_at = NOW(),
         status = CASE WHEN status IN ('pending','failed') THEN 'confirmed' ELSE status END
       WHERE razorpay_order_id = ? AND payment_status NOT IN ('paid','refunded','partially_refunded') RETURNING *
     ), c AS (
       UPDATE coupons SET current_uses = current_uses + 1 WHERE code = (SELECT coupon_used FROM paid WHERE coupon_used <> '') RETURNING id
     ), o AS (
       UPDATE offers SET current_uses = current_uses + 1 WHERE id = (SELECT offer_id FROM paid) RETURNING id
     ) SELECT * FROM paid`
  ).get(paymentId, razorpayOrderId);
  if (order) inBackground(postOrder(order));
  return order;
}

// On Vercel the function is frozen once the response is sent unless the work is registered with waitUntil.
function inBackground(promise) {
  const vercel = globalThis[Symbol.for('@vercel/request-context')]?.get?.();
  if (vercel?.waitUntil) vercel.waitUntil(promise);
}

router.post('/verify', async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (![razorpay_order_id, razorpay_payment_id, razorpay_signature].every(v => typeof v === 'string' && v)) {
      return res.status(400).json({ error: 'Missing payment details' });
    }
    if (!signatureMatches(process.env.RAZORPAY_KEY_SECRET, `${razorpay_order_id}|${razorpay_payment_id}`, razorpay_signature)) {
      return res.status(400).json({ error: 'Payment verification failed' });
    }
    const order = await confirmPayment(razorpay_order_id, razorpay_payment_id)
      || await db.prepare('SELECT order_number FROM orders WHERE razorpay_order_id = ?').get(razorpay_order_id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    res.json({ verified: true, orderId: razorpay_order_id, paymentId: razorpay_payment_id, orderNumber: order.order_number });
  } catch (err) {
    console.error('verify error:', err.message);
    res.status(500).json({ error: 'Verification failed' });
  }
});

router.post('/webhook', async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ error: 'Webhook not configured' });
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf-8') : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (!signatureMatches(secret, rawBody, req.headers['x-razorpay-signature'])) return res.status(400).json({ error: 'Invalid webhook signature' });

    const event = JSON.parse(rawBody);
    const payment = event.payload?.payment?.entity, refund = event.payload?.refund?.entity;
    // One payment can fail and later be captured, so the event type is part of the key.
    const eventId = String(req.headers['x-razorpay-event-id'] || `${event.event}:${refund?.id || payment?.id || crypto.createHash('sha256').update(rawBody).digest('hex')}`);

    await db.prepare(
      'INSERT INTO webhook_events (event_id, event_type, razorpay_order_id, razorpay_payment_id, payload) VALUES (?, ?, ?, ?, ?) ON CONFLICT (event_id) DO NOTHING RETURNING id'
    ).get(eventId, String(event.event), payment?.order_id || '', payment?.id || refund?.payment_id || '', rawBody);
    const stored = await db.prepare('SELECT processed FROM webhook_events WHERE event_id = ?').get(eventId);
    if (stored?.processed) return res.json({ status: 'ok', note: 'duplicate' });

    if (event.event === 'payment.captured' && payment?.order_id) {
      const order = await db.prepare('SELECT id, total FROM orders WHERE razorpay_order_id = ?').get(payment.order_id);
      if (order && (payment.amount !== order.total || payment.currency !== 'INR')) {
        await db.prepare('INSERT INTO failed_jobs (job_type, order_id, error, payload) VALUES (?, ?, ?, ?)')
          .run('payment_amount_mismatch', order.id, 'Captured amount differs from the order total', JSON.stringify({ paymentId: payment.id, amount: payment.amount, expected: order.total }));
      } else if (order) {
        await confirmPayment(payment.order_id, payment.id);
      }
    } else if (event.event === 'payment.failed' && payment?.order_id) {
      await db.prepare(
        "UPDATE orders SET status = 'failed', payment_status = 'failed', updated_at = NOW() WHERE razorpay_order_id = ? AND status = 'pending' AND payment_status <> 'paid'"
      ).run(payment.order_id);
    } else if (event.event === 'refund.created' && refund?.payment_id) {
      const partial = payment ? payment.amount_refunded < payment.amount : false;
      const order = await db.prepare(
        'UPDATE orders SET payment_status = ?, updated_at = NOW() WHERE razorpay_payment_id = ? RETURNING order_number'
      ).get(partial ? 'partially_refunded' : 'refunded', refund.payment_id);
      if (order) inBackground(updateOrderInSheet(order.order_number, { payment_status: 'refunded' }).catch(() => {}));
    }

    await db.prepare('UPDATE webhook_events SET processed = 1 WHERE event_id = ?').run(eventId);
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('webhook error:', err.message);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Order and invoice lookups need the order number plus the email or phone used on it.
async function customerOrder(req) {
  const { email, phone } = req.query;
  if (!email && !phone) return { status: 400, error: 'Email or phone required for verification' };
  const order = await db.prepare('SELECT * FROM orders WHERE order_number = ?').get(req.params.orderNumber);
  const match = order && ((email && order.customer_email === String(email).trim().toLowerCase()) || (phone && order.customer_phone === String(phone).replace(/\s/g, '')));
  return match ? { order } : { status: 404, error: 'We could not find an order with those details.' };
}

router.get('/order-status/:orderNumber', async (req, res) => {
  try {
    const { order, status, error } = await customerOrder(req);
    if (!order) return res.status(status).json({ error });
    res.json({
      orderNumber: order.order_number,
      status: order.status,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status,
      items: await orderItems(order),
      subtotal: order.subtotal,
      discount: order.discount,
      total: order.total,
      trackingNumber: order.tracking_number || null,
      courier: order.courier || null,
      invoiceNumber: order.invoice_number || null,
      createdAt: order.created_at,
    });
  } catch (err) {
    console.error('order-status error:', err.message);
    res.status(500).json({ error: 'Could not fetch order status' });
  }
});

router.get('/invoice/:orderNumber', async (req, res) => {
  try {
    const { order, status, error } = await customerOrder(req);
    if (!order) return res.status(status).json({ error });
    const invoice = await db.prepare('SELECT pdf_data FROM invoices WHERE order_number = ?').get(order.order_number);
    if (!invoice?.pdf_data) return res.status(404).json({ error: 'Invoice not found' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice-${order.order_number}.pdf"`);
    res.send(Buffer.from(invoice.pdf_data, 'base64'));
  } catch (err) {
    console.error('invoice download error:', err.message);
    res.status(500).json({ error: 'Could not download invoice' });
  }
});

async function notifyAppsScript(order, invoiceNumber) {
  const url = process.env.GOOGLE_APPS_SCRIPT_URL;
  const token = process.env.GOOGLE_APPS_SCRIPT_TOKEN;
  if (!url || !token) {
    console.log('Apps Script: not configured — skipping notification for', order.order_number);
    return;
  }
  const items = (await orderItems(order)).map(({ name, slug, qty, price }) => ({ name, slug, qty, price }));
  const payload = {
    auth_token: token,
    action: 'newOrder',
    data: {
      orderNumber: order.order_number,
      customerName: order.customer_name,
      email: order.customer_email,
      mobile: order.customer_phone,
      shippingAddress: order.shipping_address,
      city: order.shipping_city,
      state: order.shipping_state,
      pincode: order.shipping_pincode,
      items,
      productNames: items.map(i => `${i.name} × ${i.qty}`).join(', '),
      sku: items.map(i => i.slug).join(', '),
      quantity: items.reduce((s, i) => s + i.qty, 0),
      itemSubtotal: order.subtotal / 100,
      discount: order.discount / 100,
      shippingCharges: 0,
      finalTotal: order.total / 100,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status === 'paid' ? 'PAID' : 'UNPAID',
      razorpayOrderId: order.razorpay_order_id || '',
      razorpayPaymentId: order.razorpay_payment_id || '',
      orderStatus: order.status || 'confirmed',
      invoiceNumber: invoiceNumber || '',
      invoiceLink: invoiceNumber ? `/api/payments/invoice/${order.order_number}` : '',
      couponCode: order.coupon_used || '',
    },
  };
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Apps Script answered ${response.status}`);
  await response.json();
}

// Never throws: the payment is already confirmed, so a failure here is recorded for the admin panel instead.
async function postOrder(order) {
  const step = async (name, fn) => {
    try { return await fn(); } catch (err) {
      console.error(`post-order ${name} failed for ${order.order_number}:`, err.message);
      await db.prepare('INSERT INTO failed_jobs (job_type, order_id, error, payload) VALUES (?, ?, ?, ?)')
        .run(name, order.id, String(err.message).slice(0, 500), JSON.stringify({ order_number: order.order_number })).catch(() => {});
    }
  };
  const existing = await step('invoice_lookup', () => db.prepare('SELECT invoice_number FROM invoices WHERE order_number = ?').get(order.order_number));
  const invoice = existing || await step('invoice', () => generateInvoice(order));
  await step('apps_script', () => notifyAppsScript(order, invoice?.invoiceNumber || invoice?.invoice_number));
}

export default router;
