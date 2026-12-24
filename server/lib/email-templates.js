// Every email The Sixth Ritu sends. Each function returns { subject, text, html }. Nothing here sends anything.
const SITE = 'https://www.thesixthritu.in';
const HELP = 'thesixthritu@gmail.com';

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const oneLine = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const rupees = paise => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

// Mail programs ignore stylesheets, so the look is written on each element: ivory page, maroon and gold, a serif for headings.
const SERIF = "'Cormorant Garamond',Georgia,'Times New Roman',serif";
const SANS = "'DM Sans',Helvetica,Arial,sans-serif";
const p = (html, style = '') => `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#4a4038;${style}">${html}</p>`;
const label = t => `<p style="margin:0 0 6px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#80602f;">${esc(t)}</p>`;
const panel = html => `<div style="margin:0 0 24px;padding:20px 22px;background:#f4ede1;border-radius:4px;font-size:15px;line-height:1.65;color:#241f1a;">${html}</div>`;
const button = (href, t) => `<p style="margin:8px 0 24px;"><a href="${esc(href)}" style="display:inline-block;padding:13px 26px;background:#33241a;color:#fbf8f2;font-size:14px;font-weight:600;text-decoration:none;border-radius:4px;">${esc(t)}</a></p>`;

function page({ title, preview, body, team = false }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f4ede1;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4ede1;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fbf8f2;border-radius:6px;overflow:hidden;font-family:${SANS};">
<tr><td align="center" style="padding:26px 24px;background:#3a0d10;"><img src="${SITE}/media/email-logo.png" width="180" height="56" alt="The Sixth Ritu" style="display:block;width:180px;height:auto;border:0;color:#ecd3a6;font-family:${SERIF};font-size:24px;"></td></tr>
<tr><td style="padding:34px 32px 12px;">
<h1 style="margin:0 0 14px;font-family:${SERIF};font-size:29px;line-height:1.2;font-weight:600;color:#241f1a;">${esc(title)}</h1>
${body}
</td></tr>
${team ? '' : `<tr><td style="padding:0 32px 30px;"><p style="margin:0;padding-top:20px;border-top:1px solid #e5dccd;font-size:13px;line-height:1.6;color:#6c6258;">Questions? Reply to this email, or write to <a href="mailto:${HELP}" style="color:#80602f;">${HELP}</a>.</p></td></tr>`}
<tr><td align="center" style="padding:18px 24px;background:#3a0d10;font-size:12px;color:#ecd3a6;">The Sixth Ritu &nbsp;·&nbsp; The Season of Luxury &nbsp;·&nbsp; <a href="${SITE}" style="color:#ecd3a6;">thesixthritu.in</a></td></tr>
</table></td></tr></table></body></html>`;
}

const hello = order => p(`Dear ${esc(order.customer_name)},`);
const address = o => [o.customer_name, o.shipping_address, `${o.shipping_city}, ${o.shipping_state} ${o.shipping_pincode}`].map(oneLine);
const itemsText = items => items.map(i => `${i.name} x ${i.qty}`).join(', ');

function itemTable(order, items) {
  const cell = 'padding:11px 0;border-bottom:1px solid #e5dccd;font-size:15px;color:#241f1a;';
  const sum = (a, b, strong = '') => `<tr><td colspan="2" style="padding:7px 0;font-size:15px;color:#6c6258;${strong}">${a}</td><td align="right" style="padding:7px 0;font-size:15px;color:#241f1a;${strong}">${b}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
${items.map(i => `<tr><td style="${cell}">${esc(i.name)}<br><span style="font-size:13px;color:#6c6258;">Extrait de Parfum, 50 ML</span></td><td align="center" style="${cell}white-space:nowrap;">× ${i.qty}</td><td align="right" style="${cell}">${rupees(i.price * i.qty)}</td></tr>`).join('')}
${sum('Subtotal', rupees(order.subtotal))}${order.discount > 0 ? sum(`Discount${order.coupon_used ? ` (${esc(order.coupon_used)})` : ''}`, '−' + rupees(order.discount)) : ''}${sum('Shipping', 'Complimentary')}${sum('Total', rupees(order.total), 'font-weight:700;font-size:17px;color:#241f1a;border-top:1px solid #cbbca3;')}
</table>`;
}

export function orderConfirmation(order, items) {
  const cod = order.payment_method === 'cod';
  return {
    subject: `Order confirmed: ${order.order_number} | The Sixth Ritu`,
    text: `Dear ${order.customer_name}, thank you for your order ${order.order_number}. ${itemsText(items)}. Total: ${rupees(order.total)}. We will email you when it ships.`,
    html: page({
      title: 'Thank you for your order', preview: `Order ${order.order_number} is confirmed. Total ${rupees(order.total)}.`,
      body: hello(order) + p(`Your order <strong>${esc(order.order_number)}</strong> is confirmed, and we are preparing it with care. We will email you when it ships.`)
        + itemTable(order, items) + panel(label('Delivering to') + address(order).map(esc).join('<br>') + `<br>${esc(order.customer_phone)}`)
        + p(`<strong>Payment:</strong> ${cod ? 'Cash on Delivery' : 'Paid online'}`),
    }),
  };
}

export function ownerNewOrder(order, items) {
  const row = (a, b) => `<tr><td valign="top" style="padding:7px 16px 7px 0;font-size:14px;color:#6c6258;white-space:nowrap;">${a}</td><td style="padding:7px 0;font-size:15px;color:#241f1a;">${b}</td></tr>`;
  return {
    subject: `New order ${order.order_number}: ${rupees(order.total)}`,
    text: `New order ${order.order_number} from ${order.customer_name}, ${order.customer_phone}. ${itemsText(items)}. Total: ${rupees(order.total)}.`,
    html: page({
      team: true, title: `New order: ${rupees(order.total)}`, preview: `${order.customer_name}: ${itemsText(items)}`,
      body: `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${row('Order', `<strong>${esc(order.order_number)}</strong>`)}${row('Items', items.map(i => `${esc(i.name)} × ${i.qty}`).join('<br>'))}${row('Payment', order.payment_status === 'paid' ? 'Paid online' : 'Not paid yet')}${row('Customer', esc(order.customer_name))}${row('Phone', esc(order.customer_phone))}${row('Email', esc(order.customer_email))}${row('Address', address(order).slice(1).map(esc).join('<br>'))}</table>`
        + button(`${SITE}/admin#orders`, 'Open the admin panel'),
    }),
  };
}

export const invoiceEmail = (order, invoiceNumber) => ({
  subject: `Your invoice for order ${order.order_number} | The Sixth Ritu`,
  text: `Dear ${order.customer_name}, your tax invoice ${invoiceNumber} for order ${order.order_number} (${rupees(order.total)}) is attached as a PDF.`,
  html: page({
    title: 'Your invoice', preview: `Invoice ${invoiceNumber} for order ${order.order_number}`,
    body: hello(order) + p(`The tax invoice for your order <strong>${esc(order.order_number)}</strong> is attached to this email as a PDF.`)
      + panel(`${label('Invoice number')}<strong>${esc(invoiceNumber)}</strong><br><br>${label('Amount paid')}<strong>${rupees(order.total)}</strong> <span style="color:#6c6258;">including all taxes</span>`),
  }),
});

const parcel = order => panel(`${label('Courier')}<strong>${esc(order.courier || 'Our delivery partner')}</strong><br><br>${label('Tracking number')}<strong>${esc(order.tracking_number)}</strong>`);
export const parcelText = order => `Courier: ${order.courier || 'our delivery partner'}. Tracking number: ${order.tracking_number}.`;

export const shipped = (order, items) => ({
  subject: `Your order is on its way: ${order.order_number} | The Sixth Ritu`,
  text: `Dear ${order.customer_name}, your order ${order.order_number} has shipped. ${itemsText(items)}. ${order.tracking_number ? parcelText(order) : 'We will send the tracking number as soon as we have it.'}`,
  html: page({
    title: 'Your order is on its way', preview: order.tracking_number ? parcelText(order) : `Order ${order.order_number} has shipped.`,
    body: hello(order) + p(`Your order <strong>${esc(order.order_number)}</strong> has left us and is travelling to you.`)
      + (order.tracking_number ? parcel(order) : p('We will send the tracking number as soon as we have it.'))
      + panel(label('In this parcel') + items.map(i => `${esc(i.name)} × ${i.qty}`).join('<br>') + `<br><br>${label('Delivering to')}${address(order).map(esc).join('<br>')}`),
  }),
});

export const tracking = order => ({
  subject: `Tracking details for order ${order.order_number} | The Sixth Ritu`,
  text: `Dear ${order.customer_name}, here are the tracking details for your order ${order.order_number}. ${parcelText(order)}`,
  html: page({
    title: 'Your tracking details', preview: parcelText(order),
    body: hello(order) + p(`Here are the latest tracking details for your order <strong>${esc(order.order_number)}</strong>.`) + parcel(order),
  }),
});

export const delivered = order => ({
  subject: `Delivered: ${order.order_number} | The Sixth Ritu`,
  text: `Dear ${order.customer_name}, your order ${order.order_number} has been delivered. We hope you enjoy it. If anything is not right, reply to this email.`,
  html: page({
    title: 'Your order has arrived', preview: `Order ${order.order_number} has been delivered.`,
    body: hello(order) + p(`Your order <strong>${esc(order.order_number)}</strong> has been delivered. We hope it becomes part of many memorable days.`)
      + p('If anything is not right, reply to this email and we will help.'),
  }),
});

export const cancelled = order => ({
  subject: `Order cancelled: ${order.order_number} | The Sixth Ritu`,
  text: `Dear ${order.customer_name}, your order ${order.order_number} (${rupees(order.total)}) has been cancelled. If you did not expect this, reply to this email.`,
  html: page({
    title: 'Your order has been cancelled', preview: `Order ${order.order_number} has been cancelled.`,
    body: hello(order) + p(`Your order <strong>${esc(order.order_number)}</strong> for ${rupees(order.total)} has been cancelled.`)
      + p('If you did not expect this, or have a question about your payment, reply to this email and we will help.'),
  }),
});

export const refunded = order => ({
  subject: `Refund for order ${order.order_number} | The Sixth Ritu`,
  text: `Dear ${order.customer_name}, your order ${order.order_number} has been refunded to the payment method you used. Your bank decides how soon it appears in your account.`,
  html: page({
    title: 'Your refund', preview: `Order ${order.order_number} has been refunded.`,
    body: hello(order) + p(`Your order <strong>${esc(order.order_number)}</strong> has been refunded to the payment method you used. Your bank decides how soon it appears in your account.`),
  }),
});

export const contactEnquiry = m => ({
  subject: `Website enquiry: ${oneLine(m.subject)}`,
  text: `From ${m.name} <${m.email}>${m.phone ? `, ${m.phone}` : ''}\n\n${m.message}`,
  html: page({
    team: true, title: oneLine(m.subject), preview: oneLine(m.message).slice(0, 120),
    body: panel(`${label('From')}<strong>${esc(m.name)}</strong><br>${esc(m.email)}${m.phone ? `<br>${esc(m.phone)}` : ''}`)
      + p(esc(m.message).replace(/\n/g, '<br>'), 'color:#241f1a;') + p('Reply to this email to answer them directly.', 'font-size:13px;color:#6c6258;')
      + button(`${SITE}/admin#messages`, 'Open the admin panel'),
  }),
});

export const testMessage = () => ({
  subject: 'Test email from your admin panel | The Sixth Ritu',
  text: 'Emails from your website are working.',
  html: page({ team: true, title: 'Emails are working', preview: 'Sent from the admin panel.', body: p('This test was sent from the System page of your admin panel. Customer emails use the same route and the same design.') }),
});
