// Sends email through the Google Apps Script web app that belongs to the shop's own Gmail account.
//
// Every email has an event key such as "shipped:TSR-ABC". The key is unique in email_queue, so one event can only ever
// produce one email, however often a button is pressed or a webhook is repeated. The script keeps the same keys, which
// covers the case where it sent the email but its answer never reached us.
import crypto from 'node:crypto';
import db from '../db/index.js';
import { orderItems } from '../lib/catalogue.js';
import * as mail from '../lib/email-templates.js';

const OUTDATED = 'The Google script needs its update before this email can be sent (see google-apps-script/SETUP.md).';
const RETRIES = 3;

// On Vercel the function is frozen once the response is sent unless the work is registered with waitUntil.
export function inBackground(promise) {
  const vercel = globalThis[Symbol.for('@vercel/request-context')]?.get?.();
  if (vercel?.waitUntil) vercel.waitUntil(promise);
}

export const isConnected = () => !!(process.env.GOOGLE_APPS_SCRIPT_URL && process.env.GOOGLE_APPS_SCRIPT_TOKEN);

async function callScript(action, data) {
  if (!isConnected()) throw new Error('Google Apps Script is not connected.');
  const response = await fetch(process.env.GOOGLE_APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ auth_token: process.env.GOOGLE_APPS_SCRIPT_TOKEN, action, data }),
    signal: AbortSignal.timeout(18000),
  });
  if (!response.ok) throw new Error(`Google Apps Script answered ${response.status}.`);
  // The script always answers 200, so its own `success` is what counts.
  const answer = await response.json().catch(() => null);
  if (!answer) throw new Error('Google Apps Script did not answer as expected.');
  if (!answer.success) throw new Error(/^Unknown action/.test(answer.error) ? OUTDATED : `Google Apps Script: ${answer.error || 'unknown error'}`);
  return answer.result || {};
}

// Which version of the script is deployed. 0 when it cannot be reached.
export async function scriptVersion() {
  if (!isConnected()) return 0;
  try {
    const answer = await fetch(process.env.GOOGLE_APPS_SCRIPT_URL, { signal: AbortSignal.timeout(10000) }).then(r => r.json());
    return answer.status === 'ok' ? answer.version || 1 : 0;
  } catch { return 0; }
}

async function invoicePdf(orderId) {
  const row = await db.prepare('SELECT order_number, pdf_data FROM invoices WHERE order_id = ?').get(orderId);
  return row?.pdf_data ? [{ name: `Invoice-${row.order_number}.pdf`, type: 'application/pdf', data: row.pdf_data }] : [];
}
const message = async row => ({
  key: row.event_key, to: row.recipient, subject: row.subject, text: row.body, html: row.html, replyTo: row.reply_to,
  attachments: row.type === 'invoice' ? await invoicePdf(row.order_id) : [],
});

// Claims the event. Returns the stored row, or nothing when this event has already been handled.
const claim = ({ key, type, to, content, order, replyTo = '' }) => db.prepare(
  `INSERT INTO email_queue (event_key, type, recipient, subject, body, html, reply_to, order_id, status, attempts)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sending', 1) ON CONFLICT (event_key) DO NOTHING RETURNING *`
).get(key, type, to, content.subject, content.text, content.html, replyTo, order?.id ?? null);

async function markSent(row) {
  await db.prepare("UPDATE email_queue SET status = 'sent', sent_at = NOW(), last_error = '' WHERE id = ?").run(row.id);
  await db.prepare("UPDATE failed_jobs SET resolved = 1 WHERE job_type = 'email' AND payload = ? AND resolved = 0").run(JSON.stringify({ email_id: row.id }));
  return { sent: true, to: row.recipient };
}
// Shown under System in the admin panel, once per email however many attempts fail.
async function markFailed(row, error, final = false) {
  const text = String(error).slice(0, 500), payload = JSON.stringify({ email_id: row.id });
  console.error(`email ${row.event_key} failed:`, text);
  await db.prepare(`UPDATE email_queue SET status = 'failed', last_error = ?${final ? `, attempts = ${RETRIES}` : ''} WHERE id = ?`).run(text, row.id);
  const known = await db.prepare("UPDATE failed_jobs SET error = ? WHERE job_type = 'email' AND payload = ? AND resolved = 0 RETURNING id").get(text, payload);
  if (!known) await db.prepare("INSERT INTO failed_jobs (job_type, order_id, error, payload) VALUES ('email', ?, ?, ?)").run(row.order_id, text, payload);
  return { sent: false, error: text };
}
async function deliver(row) {
  try { await callScript('sendEmail', await message(row)); } catch (err) { return markFailed(row, err.message); }
  return markSent(row);
}

// Never throws: an email problem must not undo the order change or enquiry that caused it.
async function send(email) {
  try {
    const row = await claim(email);
    return row ? await deliver(row) : { sent: false, already: true };
  } catch (err) {
    console.error(`email ${email.key} error:`, err.message);
    return { sent: false, error: 'The email could not be recorded.' };
  }
}

/* ---- Events ---- */
// Only people who really placed an order hear about it. An abandoned payment never triggers an email.
const isCustomer = order => order.payment_method === 'cod' || ['paid', 'refunded', 'partially_refunded'].includes(order.payment_status);

// Call after an order's status has actually changed.
export async function orderStatusChanged(order) {
  const template = { shipped: mail.shipped, delivered: mail.delivered, cancelled: mail.cancelled, refunded: mail.refunded }[order.status];
  if (!template) return { sent: false, reason: '' };
  if (!isCustomer(order)) return { sent: false, reason: 'No email was sent because this order was never paid.' };
  return send({ key: `${order.status}:${order.order_number}`, type: order.status, to: order.customer_email, order, content: template(order, await orderItems(order)) });
}

// New tracking details go out only while the parcel is travelling, and only if the shipping email did not already carry them.
export async function trackingChanged(order) {
  if (order.status !== 'shipped') return { sent: false, reason: ['pending', 'confirmed', 'paid'].includes(order.status) ? 'The customer gets the tracking details when you mark the order as shipped.' : '' };
  if (!isCustomer(order)) return { sent: false, reason: 'No email was sent because this order was never paid.' };
  const told = await db.prepare("SELECT body FROM email_queue WHERE event_key = ? AND status <> 'failed'").get(`shipped:${order.order_number}`);
  if (told?.body.includes(mail.parcelText(order))) return { sent: false, already: true };
  return send({ key: `tracking:${order.order_number}:${order.courier}:${order.tracking_number}`, type: 'tracking', to: order.customer_email, order, content: mail.tracking(order) });
}

// `again` is a person asking for another copy. Two presses within a minute still send one.
export const invoiceReady = (order, invoiceNumber, again = false) => send({
  key: `invoice:${invoiceNumber}${again ? `:${Math.floor(Date.now() / 60000)}` : ''}`, type: 'invoice', to: order.customer_email, order, content: mail.invoiceEmail(order, invoiceNumber),
});

// Gmail allows about 100 emails a day and orders share that allowance, so enquiry alerts stop at 30. Every enquiry is still under Messages.
export async function contactReceived(enquiry) {
  const today = await db.prepare("SELECT COUNT(*)::int AS n FROM email_queue WHERE type = 'contact' AND created_at > NOW() - INTERVAL '1 day'").get();
  if (today.n >= 30) return { sent: false, reason: 'Daily limit for enquiry alerts reached.' };
  return send({ key: `contact:${enquiry.id}`, type: 'contact', to: 'owner', replyTo: enquiry.email, content: mail.contactEnquiry(enquiry) });
}
export const sendTest = () => send({ key: `test:${crypto.randomUUID()}`, type: 'test', to: 'owner', content: mail.testMessage() });

// A paid order: the sheet row, the customer's confirmation, the invoice and the shop's own alert, in one call.
// Older versions of the script ignore `messages` and send their own three emails, so both versions work.
export async function orderPaid(order, invoiceNumber) {
  if (!isConnected()) return;
  const items = await orderItems(order), number = order.order_number;
  const rows = (await Promise.all([
    claim({ key: `confirmation:${number}`, type: 'order_confirmation', to: order.customer_email, order, content: mail.orderConfirmation(order, items) }),
    claim({ key: `owner:${number}`, type: 'owner_notification', to: 'owner', order, content: mail.ownerNewOrder(order, items) }),
    invoiceNumber && claim({ key: `invoice:${invoiceNumber}`, type: 'invoice', to: order.customer_email, order, content: mail.invoiceEmail(order, invoiceNumber) }),
  ])).filter(Boolean);
  let result;
  try {
    result = await callScript('newOrder', {
      orderNumber: number, customerName: order.customer_name, email: order.customer_email, mobile: order.customer_phone,
      shippingAddress: order.shipping_address, city: order.shipping_city, state: order.shipping_state, pincode: order.shipping_pincode,
      items: items.map(({ name, slug, qty, price }) => ({ name, slug, qty, price })),
      productNames: items.map(i => `${i.name} × ${i.qty}`).join(', '), sku: items.map(i => i.slug).join(', '), quantity: items.reduce((n, i) => n + i.qty, 0),
      itemSubtotal: order.subtotal / 100, discount: order.discount / 100, shippingCharges: 0, finalTotal: order.total / 100,
      paymentMethod: order.payment_method, paymentStatus: order.payment_status === 'paid' ? 'PAID' : 'UNPAID',
      razorpayOrderId: order.razorpay_order_id || '', razorpayPaymentId: order.razorpay_payment_id || '', orderStatus: order.status || 'confirmed',
      invoiceNumber: invoiceNumber || '', invoiceLink: invoiceNumber ? `/api/payments/invoice/${number}` : '', couponCode: order.coupon_used || '',
      messages: await Promise.all(rows.map(message)),
    });
  } catch (err) {
    // No answer in time may still mean "sent", so nothing is retried by itself. A person can decide under System.
    const unsure = err.name === 'TimeoutError';
    for (const row of rows) await markFailed(row, unsure ? 'Google did not confirm in time. Check the Sent folder in Gmail before trying again.' : err.message, unsure);
    return;
  }
  const older = { order_confirmation: result.customerEmail, owner_notification: result.ownerEmail, invoice: result.invoiceEmail };
  for (const row of rows) {
    const r = result.messages ? result.messages.find(m => m.key === row.event_key) : older[row.type];
    if (r && (r.sent || r.duplicate)) await markSent(row); else await markFailed(row, r?.error || r?.reason || 'The email was not confirmed.');
  }
  if (result.sheet?.error) throw new Error(`Order sheet: ${result.sheet.error}`);
}

// Keeps the Google Sheet in step. It is only a copy, so a failure is logged and nothing else.
export const syncSheet = order => isConnected()
  ? callScript('updateOrder', { orderNumber: order.order_number, status: order.status, paymentStatus: order.payment_status, trackingNumber: order.tracking_number, courier: order.courier }).catch(err => console.error('sheet update failed:', err.message))
  : Promise.resolve();

/* ---- Trying again ---- */
const reclaim = id => db.prepare(
  "UPDATE email_queue SET status = 'sending', attempts = attempts + 1 WHERE id = ? AND event_key IS NOT NULL AND (status = 'failed' OR (status = 'sending' AND created_at < NOW() - INTERVAL '10 minutes')) RETURNING *"
).get(id);

export async function retry(id) {
  const row = await reclaim(id);
  return row ? deliver(row) : { sent: false, already: true };
}
// Once a day. Emails older than three days are left alone: a late "it has shipped" is worse than none.
export async function retryFailed() {
  const rows = await db.prepare(
    `SELECT id FROM email_queue WHERE event_key IS NOT NULL AND status IN ('failed', 'sending') AND attempts < ${RETRIES} AND created_at > NOW() - INTERVAL '3 days' ORDER BY id LIMIT 5`
  ).all();
  let sent = 0;
  for (const { id } of rows) if ((await retry(id)).sent) sent++;
  return { tried: rows.length, sent };
}
