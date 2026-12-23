import { Router } from 'express';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import db from '../db/index.js';
import { updateOrderInSheet } from '../services/sheets.js';
import { generateInvoice } from '../services/invoice.js';

const router = Router();

let _razorpay;
function getRazorpay() {
  if (!_razorpay) {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      throw new Error('Razorpay credentials not configured');
    }
    _razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return _razorpay;
}

async function validateCart(items, comboSelections) {
  let total = 0;
  const comboDiscount = await validateCombos(comboSelections);
  if (comboDiscount === null) return null;

  for (const item of items) {
    const product = await db.prepare('SELECT price FROM products WHERE slug = ? AND active = 1').get(item.slug);
    if (!product) return null;
    if (item.qty < 1 || item.qty > 10) return null;
    total += product.price * item.qty;
  }

  return { subtotal: total, comboDiscount, total: total - comboDiscount };
}

async function validateCombos(comboSelections) {
  if (!comboSelections || !Array.isArray(comboSelections) || comboSelections.length === 0) return 0;

  const now = new Date().toISOString();
  let totalComboDiscount = 0;

  for (const sel of comboSelections) {
    const offer = await db.prepare(
      'SELECT * FROM offers WHERE id = ? AND active = 1 AND type = ? AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)'
    ).get(sel.offerId, 'combo', now, now);
    if (!offer) return null;

    if (!Array.isArray(sel.slugs) || sel.slugs.length !== offer.pick_count) return null;

    let eligible;
    try { eligible = JSON.parse(offer.eligible_products); } catch { eligible = []; }
    for (const slug of sel.slugs) {
      if (!eligible.includes(slug)) return null;
      const product = await db.prepare('SELECT slug FROM products WHERE slug = ? AND active = 1').get(slug);
      if (!product) return null;
    }

    if (!offer.allow_duplicates) {
      const unique = new Set(sel.slugs);
      if (unique.size !== sel.slugs.length) return null;
    }

    let fullPrice = 0;
    for (const slug of sel.slugs) {
      const product = await db.prepare('SELECT price FROM products WHERE slug = ?').get(slug);
      fullPrice += product.price;
    }

    totalComboDiscount += fullPrice - offer.combo_price;
  }

  return totalComboDiscount;
}

async function validateCoupon(code, cartTotal) {
  if (!code) return 0;
  const c = await db.prepare('SELECT discount_amount, discount_type, max_discount, min_cart, max_uses, current_uses, active, expires_at FROM coupons WHERE code = ?').get(code.toUpperCase());
  if (!c || !c.active) return 0;
  if (c.max_uses > 0 && c.current_uses >= c.max_uses) return 0;
  if (c.expires_at && new Date(c.expires_at) < new Date()) return 0;
  if (cartTotal < c.min_cart) return 0;
  if (c.discount_type === 'percentage') {
    let discount = Math.round(cartTotal * c.discount_amount / 100);
    if (c.max_discount > 0 && discount > c.max_discount) discount = c.max_discount;
    return discount;
  }
  return c.discount_amount;
}

function generateOrderNumber() {
  return `TSR-${Date.now().toString(36).toUpperCase()}`;
}

function normalizeCustomer(raw) {
  if (!raw) return null;
  const phone = (raw.phone || raw.mobile || '').replace(/\s/g, '');
  const addr1 = (raw.address || raw.address1 || '').trim();
  const addr2 = (raw.address2 || '').trim();
  const landmark = (raw.landmark || '').trim();
  const address = [addr1, addr2, landmark].filter(Boolean).join(', ');
  return {
    name: (raw.name || '').trim(),
    email: (raw.email || '').trim().toLowerCase(),
    phone,
    address,
    city: (raw.city || '').trim(),
    state: raw.state || '',
    pincode: raw.pincode || raw.pin || '',
  };
}

function validateCustomer(customer) {
  if (!customer) return 'Customer details required';
  if (!customer.name || customer.name.length < 2) return 'Full name is required';
  if (!customer.phone || !/^[6-9]\d{9}$/.test(customer.phone)) return 'Valid 10-digit Indian mobile number required';
  if (!customer.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) return 'Valid email address required';
  if (!customer.address || customer.address.length < 5) return 'Shipping address required';
  if (!customer.city || customer.city.length < 2) return 'City is required';
  if (!customer.state) return 'State is required';
  if (!customer.pincode || !/^\d{6}$/.test(customer.pincode)) return 'Valid 6-digit pincode required';
  return null;
}

router.post('/create-order', async (req, res) => {
  try {
    const { items, coupon, customer: rawCustomer, paymentMethod, comboSelections } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty' });
    }

    const customer = normalizeCustomer(rawCustomer);
    const customerError = validateCustomer(customer);
    if (customerError) return res.status(400).json({ error: customerError });

    const cartResult = await validateCart(items, comboSelections);
    if (cartResult === null) return res.status(400).json({ error: 'Invalid cart or combo selection' });

    const subtotal = cartResult.subtotal;
    const comboDiscount = cartResult.comboDiscount;

    let hasCombo = comboSelections && comboSelections.length > 0;
    let couponDiscount = 0;
    if (coupon && hasCombo) {
      const comboSlugs = new Set();
      for (const sel of comboSelections) {
        for (const slug of sel.slugs) comboSlugs.add(slug);
      }
      let regularSubtotal = 0;
      for (const item of items) {
        if (!comboSlugs.has(item.slug)) {
          const product = await db.prepare('SELECT price FROM products WHERE slug = ? AND active = 1').get(item.slug);
          if (product) regularSubtotal += product.price * item.qty;
        }
      }
      if (regularSubtotal > 0) {
        couponDiscount = await validateCoupon(coupon, regularSubtotal);
        if (couponDiscount > regularSubtotal) couponDiscount = regularSubtotal;
      }
    } else if (coupon && !hasCombo) {
      couponDiscount = await validateCoupon(coupon, subtotal);
    }
    const discount = comboDiscount + couponDiscount;
    let total = Math.max(0, subtotal - discount);

    const orderNumber = generateOrderNumber();

    const orderItems = items.map(i => ({ slug: i.slug, qty: i.qty }));
    const orderNotes = hasCombo ? JSON.stringify({ combos: comboSelections }) : '';

    if (paymentMethod === 'cod') {
      await db.prepare(
        `INSERT INTO orders (order_number, status, payment_method, payment_status, customer_name, customer_email, customer_phone, shipping_address, shipping_city, shipping_state, shipping_pincode, items, subtotal, discount, total, coupon_used, notes)
         VALUES (?, 'confirmed', 'cod', 'unpaid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        orderNumber,
        customer.name, customer.email, customer.phone,
        customer.address, customer.city, customer.state, customer.pincode,
        JSON.stringify(orderItems),
        subtotal, discount, total,
        coupon || '', orderNotes
      );

      if (coupon) {
        await db.prepare('UPDATE coupons SET current_uses = current_uses + 1 WHERE code = ?').run(coupon.toUpperCase());
      }

      const order = await db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);
      handlePostOrder(order);

      return res.json({
        success: true,
        orderNumber,
        paymentMethod: 'cod',
        total,
      });
    }

    const rzpOrder = await getRazorpay().orders.create({
      amount: total,
      currency: 'INR',
      receipt: orderNumber,
      notes: {
        items: JSON.stringify(orderItems),
        coupon: coupon || '',
        customer_name: customer.name,
        customer_phone: customer.phone,
      },
    });

    await db.prepare(
      `INSERT INTO orders (order_number, razorpay_order_id, status, payment_method, payment_status, customer_name, customer_email, customer_phone, shipping_address, shipping_city, shipping_state, shipping_pincode, items, subtotal, discount, total, coupon_used, notes)
       VALUES (?, ?, 'pending', 'prepaid', 'unpaid', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      orderNumber, rzpOrder.id,
      customer.name, customer.email, customer.phone,
      customer.address, customer.city, customer.state, customer.pincode,
      JSON.stringify(orderItems),
      subtotal, discount, total,
      coupon || '', orderNotes
    );

    res.json({
      orderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId: process.env.RAZORPAY_KEY_ID,
      orderNumber,
      prefill: {
        name: customer.name,
        email: customer.email,
        contact: customer.phone,
      },
    });
  } catch (err) {
    console.error('create-order error:', err);
    res.status(500).json({ error: 'Could not create order' });
  }
});

router.post('/verify', async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: 'Missing payment details' });
    }

    const existing = await db.prepare('SELECT * FROM orders WHERE razorpay_order_id = ?').get(razorpay_order_id);
    if (!existing) return res.status(404).json({ error: 'Order not found' });
    if (existing.payment_status === 'paid') {
      return res.json({ verified: true, orderId: razorpay_order_id, paymentId: razorpay_payment_id, orderNumber: existing.order_number, note: 'Already verified' });
    }

    const expected = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expected, 'hex');
    const signatureBuf = Buffer.from(razorpay_signature, 'hex');
    if (expectedBuf.length !== signatureBuf.length || !crypto.timingSafeEqual(expectedBuf, signatureBuf)) {
      return res.status(400).json({ error: 'Payment verification failed' });
    }

    await db.prepare(
      "UPDATE orders SET razorpay_payment_id = ?, status = 'confirmed', payment_status = 'paid', updated_at = NOW() WHERE razorpay_order_id = ? AND status = 'pending'"
    ).run(razorpay_payment_id, razorpay_order_id);

    if (existing.coupon_used) {
      await db.prepare('UPDATE coupons SET current_uses = current_uses + 1 WHERE code = ?').run(existing.coupon_used);
    }

    const order = await db.prepare('SELECT * FROM orders WHERE razorpay_order_id = ?').get(razorpay_order_id);
    handlePostOrder(order);

    res.json({ verified: true, orderId: razorpay_order_id, paymentId: razorpay_payment_id, orderNumber: order.order_number });
  } catch (err) {
    console.error('verify error:', err);
    res.status(500).json({ error: 'Verification failed' });
  }
});

router.post('/webhook', async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({ error: 'Webhook not configured' });
    }

    const signature = req.headers['x-razorpay-signature'];
    if (!signature) {
      return res.status(400).json({ error: 'Missing signature header' });
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf-8') : typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    const expectedBuf = Buffer.from(expected, 'hex');
    const signatureBuf = Buffer.from(signature, 'hex');
    if (expectedBuf.length !== signatureBuf.length || !crypto.timingSafeEqual(expectedBuf, signatureBuf)) {
      return res.status(400).json({ error: 'Invalid webhook signature' });
    }

    const event = JSON.parse(rawBody);
    const eventId = event.payload?.payment?.entity?.id || event.payload?.refund?.entity?.id || `evt_${Date.now()}`;
    const orderId = event.payload?.payment?.entity?.order_id;
    const paymentId = event.payload?.payment?.entity?.id || event.payload?.refund?.entity?.payment_id;

    const dup = await db.prepare('SELECT id FROM webhook_events WHERE event_id = ?').get(eventId);
    if (dup) return res.json({ status: 'ok', note: 'duplicate' });

    await db.prepare(
      'INSERT INTO webhook_events (event_id, event_type, razorpay_order_id, razorpay_payment_id, payload) VALUES (?, ?, ?, ?, ?)'
    ).run(eventId, event.event, orderId || '', paymentId || '', rawBody);

    switch (event.event) {
      case 'payment.captured': {
        const order = await db.prepare('SELECT * FROM orders WHERE razorpay_order_id = ?').get(orderId);
        if (order && order.payment_status !== 'paid') {
          await db.prepare(
            "UPDATE orders SET status = 'confirmed', payment_status = 'paid', razorpay_payment_id = ?, updated_at = NOW() WHERE razorpay_order_id = ?"
          ).run(paymentId, orderId);

          const updated = await db.prepare('SELECT * FROM orders WHERE razorpay_order_id = ?').get(orderId);
          handlePostOrder(updated);
        }
        break;
      }
      case 'payment.failed': {
        await db.prepare(
          "UPDATE orders SET status = 'failed', payment_status = 'failed', updated_at = NOW() WHERE razorpay_order_id = ? AND status = 'pending'"
        ).run(orderId);
        break;
      }
      case 'refund.created': {
        const refundPaymentId = event.payload.refund.entity.payment_id;
        await db.prepare(
          "UPDATE orders SET payment_status = 'refunded', updated_at = NOW() WHERE razorpay_payment_id = ?"
        ).run(refundPaymentId);

        const refundedOrder = await db.prepare('SELECT order_number FROM orders WHERE razorpay_payment_id = ?').get(refundPaymentId);
        if (refundedOrder) {
          updateOrderInSheet(refundedOrder.order_number, { payment_status: 'refunded' }).catch(() => {});
        }
        break;
      }
    }

    await db.prepare('UPDATE webhook_events SET processed = 1 WHERE event_id = ?').run(eventId);
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('webhook error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

router.get('/order-status/:orderNumber', async (req, res) => {
  try {
    const { orderNumber } = req.params;
    const { email, phone } = req.query;

    if (!email && !phone) {
      return res.status(400).json({ error: 'Email or phone required for verification' });
    }

    const order = await db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const emailMatch = email && order.customer_email === email.trim().toLowerCase();
    const phoneMatch = phone && order.customer_phone === phone.replace(/\s/g, '');
    if (!emailMatch && !phoneMatch) {
      return res.status(403).json({ error: 'Verification failed — email or phone does not match' });
    }

    const rawItems = JSON.parse(order.items || '[]');
    const items = [];
    for (const i of rawItems) {
      const product = await db.prepare('SELECT name, price, image FROM products WHERE slug = ?').get(i.slug);
      items.push({ slug: i.slug, qty: i.qty, name: product?.name || i.slug, price: product?.price || 0, image: product?.image || '' });
    }

    res.json({
      orderNumber: order.order_number,
      status: order.status,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status,
      items,
      subtotal: order.subtotal,
      discount: order.discount,
      total: order.total,
      trackingNumber: order.tracking_number || null,
      courier: order.courier || null,
      invoiceNumber: order.invoice_number || null,
      createdAt: order.created_at,
    });
  } catch (err) {
    console.error('order-status error:', err);
    res.status(500).json({ error: 'Could not fetch order status' });
  }
});

router.get('/invoice/:orderNumber', async (req, res) => {
  try {
    const { orderNumber } = req.params;
    const { email, phone } = req.query;
    if (!email && !phone) {
      return res.status(400).json({ error: 'Email or phone required for verification' });
    }
    const order = await db.prepare('SELECT customer_email, customer_phone FROM orders WHERE order_number = ?').get(orderNumber);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const emailMatch = email && order.customer_email === email.trim().toLowerCase();
    const phoneMatch = phone && order.customer_phone === phone.replace(/\s/g, '');
    if (!emailMatch && !phoneMatch) {
      return res.status(403).json({ error: 'Verification failed' });
    }
    const invoice = await db.prepare('SELECT pdf_data, invoice_number FROM invoices WHERE order_number = ?').get(orderNumber);
    if (!invoice || !invoice.pdf_data) {
      return res.status(404).json({ error: 'Invoice not found' });
    }
    const buffer = Buffer.from(invoice.pdf_data, 'base64');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Invoice-${orderNumber}.pdf"`);
    res.send(buffer);
  } catch (err) {
    console.error('invoice download error:', err);
    res.status(500).json({ error: 'Could not download invoice' });
  }
});

const _postOrderProcessed = new Set();

async function resolveItems(order) {
  try {
    const items = JSON.parse(order.items);
    const resolved = [];
    for (const i of items) {
      const product = await db.prepare('SELECT name, price FROM products WHERE slug = ?').get(i.slug);
      resolved.push({ name: product?.name || i.slug, slug: i.slug, qty: i.qty, price: product?.price || 0 });
    }
    return resolved;
  } catch { return []; }
}

async function notifyAppsScript(order, invoiceNumber) {
  const url = process.env.GOOGLE_APPS_SCRIPT_URL;
  const token = process.env.GOOGLE_APPS_SCRIPT_TOKEN;
  if (!url || !token) {
    console.log('Apps Script: not configured — skipping notification for', order.order_number);
    return;
  }

  const items = await resolveItems(order);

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

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json();
    console.log(`Apps Script: ${order.order_number} →`, JSON.stringify(result));
  } catch (err) {
    console.error(`Apps Script: failed for ${order.order_number} —`, err.message);
    await db.prepare(
      "INSERT INTO failed_jobs (job_type, order_id, error, payload) VALUES (?, ?, ?, ?)"
    ).run('apps_script', order.id, err.message, JSON.stringify({ order_number: order.order_number }));
  }
}

function handlePostOrder(order) {
  if (!order) return;
  if (_postOrderProcessed.has(order.order_number)) return;
  _postOrderProcessed.add(order.order_number);

  (async () => {
    try {
      const existing = await db.prepare('SELECT id FROM invoices WHERE order_number = ?').get(order.order_number);
      if (existing) {
        console.log(`post-order: already processed ${order.order_number} — skipping`);
        return;
      }

      let invoiceNumber = null;
      if (order.payment_status === 'paid') {
        try {
          const result = await generateInvoice(order);
          invoiceNumber = result?.invoiceNumber;
        } catch (err) {
          console.error('invoice generation error:', err.message);
        }
      }

      await notifyAppsScript(order, invoiceNumber);
    } catch (err) {
      console.error('post-order automation error:', err);
      try {
        await db.prepare(
          "INSERT INTO failed_jobs (job_type, order_id, error, payload) VALUES (?, ?, ?, ?)"
        ).run('post_order', order.id, err.message, JSON.stringify({ order_number: order.order_number }));
      } catch { /* best effort */ }
    } finally {
      setTimeout(() => _postOrderProcessed.delete(order.order_number), 60000);
    }
  })();
}

export default router;
