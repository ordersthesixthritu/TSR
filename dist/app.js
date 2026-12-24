/* The Sixth Ritu — storefront.
   content.js holds brand copy, seo.js holds metadata and analytics, this file renders pages.
   Prices, offers and coupons always come from the API; amounts are integer paise. */

/* ---------- Helpers ---------- */
const route = location.pathname.replace(/\/index\.html$/, '').replace(/\/$/, '') || '/';
const app = document.querySelector('#app');
const TSR_API = location.hostname === 'localhost' && location.port === '8765' ? 'http://localhost:3001/api' : '/api';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canHover = matchMedia('(hover: hover)').matches;
const MAX_QTY = 10; // the server rejects more than 10 of one fragrance
const WHATSAPP = '919157806069';
const INSTAGRAM = 'https://www.instagram.com/thesixthritu/';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const bySlug = slug => products.find(p => p.slug === slug);
const rupees = paise => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const link = (path, label, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${path}">${label}</a>`;
const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };

const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${body}</svg>`;
const icon = {
  menu: svg('<path d="M4 8h16M4 16h16"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>'),
  user: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  bag: svg('<path d="M6 8h12l1 12H5L6 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'),
  heart: svg('<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/>'),
  minus: svg('<path d="M6 12h12"/>'),
  plus: svg('<path d="M12 6v12M6 12h12"/>'),
  check: svg('<path d="m6.5 12.5 3.7 3.7 7.3-8"/>'),
  gift: svg('<path d="M5 11h14v9H5zM3.5 7.500h17V11h-17zM12 7.500V20"/><path d="M12 7.500C10.5 3.5 6.5 4 7.5 7.500M12 7.500c1.5-4 5.5-3.5 4.5 0"/>'),
  spark: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.500c.9 6.2 3.3 9 10.5 10.5-7.2 1.5-9.6 4.3-10.5 10.500C11.1 16.3 8.7 13.5 1.5 12 8.7 10.5 11.1 7.7 12 1.500Z"/></svg>',
  ticket: svg('<path d="M3.5 6.500h17v3.300a2.3 2.3 0 0 0 0 4.400v3.300h-17v-3.300a2.3 2.3 0 0 0 0-4.400Z"/>'),
  chevron: svg('<path d="m9 5.5 6.5 6.500L9 18.5"/>'),
  back: svg('<path d="M15 5.5 8.5 12l6.5 6.5"/>'),
  arrow: svg('<path d="M4 12h15M13.5 6.5 19 12l-5.5 5.5"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.500V7.500a3.5 3.5 0 0 1 7 0v3"/>'),
  shield: svg('<path d="M12 21s7-3 7-9V6l-7-2.500L5 6v6c0 6 7 9 7 9Z"/><path d="m9 12 2.2 2.200L15.2 10"/>'),
  truck: svg('<path d="M2.5 6.500h11.500v10H2.500zM14 10h4l3.5 3.500v3H14z"/><circle cx="7" cy="17.5" r="1.7"/><circle cx="17.5" cy="17.5" r="1.7"/>'),
  mail: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="m4 7 8 6 8-6"/>'),
  instagram: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r=".6" fill="currentColor"/>'),
  leaf: svg('<path d="M12 21v-9M12 14c-4 0-7-2.5-7-7 4 0 7 2.5 7 7Zm0-2c0-4 2.5-7 7-8 0 5-2.5 8-7 8Z"/>'),
  drop: svg('<path d="M12 3.500c3.5 4.3 5.5 7.3 5.5 10.300a5.5 5.5 0 0 1-11 0c0-3 2-6 5.5-10.300Z"/>'),
  hand: svg('<path d="M9 4.500h6v3H9zM7.5 10a2.5 2.5 0 0 1 2.5-2.500h4a2.5 2.5 0 0 1 2.5 2.500v9a1.5 1.5 0 0 1-1.5 1.500H9A1.5 1.5 0 0 1 7.5 19zM7.5 13.500h9"/>'),
  sun: svg('<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.5 12H21M5.6 5.600l1.8 1.800M16.6 16.600l1.8 1.800M5.6 18.400l1.8-1.800M16.6 7.400l1.8-1.8"/>'),
  whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347zM12.05 21.785h-.004a9.87 9.87 0 01-5.032-1.378l-.36-.214-3.742.982.999-3.648-.235-.374A9.86 9.86 0 012.13 12.06c.003-5.45 4.437-9.884 9.889-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884z"/></svg>'
};

/* ---------- State ---------- */
let cart = readStore('tsr-cart', []).filter(i => i && i.slug && i.qty > 0);
let wishes = readStore('tsr-wishes', []);
let coupon = localStorage.getItem('tsr-coupon') || '';
let couponInfo = null;          // always re-validated with the server on load
let pricingState = 'loading';   // loading | ready | error
let activeOffers = [];
let publicCoupons = [];
let cmsPages = {};
let cmsPopup = null;
localStorage.removeItem('tsr-combos');
localStorage.removeItem('tsr-coupon-info');

function persist() {
  localStorage.setItem('tsr-cart', JSON.stringify(cart));
  localStorage.setItem('tsr-wishes', JSON.stringify(wishes));
  localStorage.setItem('tsr-coupon', coupon);
}
const cartCount = () => cart.reduce((n, i) => n + i.qty, 0);
// How page descriptions mention price: "₹1,499 each", or "from ₹999" when prices differ. Empty until prices have loaded.
const priceNote = () => {
  const prices = products.map(p => p.paise).filter(Boolean);
  if (pricingState !== 'ready' || !prices.length) return '';
  const low = Math.min(...prices);
  return Math.max(...prices) === low ? rupees(low) + ' each' : 'from ' + rupees(low);
};

/* ---------- Pricing: one calculation for bag, milestones, banner, checkout and payment ---------- */
const comboOffers = () => activeOffers.filter(o => o.type === 'combo' && o.pick_count > 1).sort((a, b) => a.pick_count - b.pick_count);
const offerName = o => /^pick any \d+$/i.test(o.title || '') ? ({ 2: 'Signature Duo', 3: 'Signature Trio' }[o.pick_count] || o.title) : o.title;
/* PRICING ENGINE: copied from server/lib/pricing.js by dev/build.mjs. Do not edit here. */
// The only place an order is priced. Imported by the server, and copied verbatim into dist/app.js by
// dev/build.mjs so the bag shows the same figure. All amounts are whole paise.

// Bottles that can fill a combo, dearest first. When the offer allows it (Signature Duo and Trio do), every
// bottle counts, whether the fragrances are the same or different.
function comboPool(offer, lines) {
  const ok = offer.eligible_products || [];
  return lines
    .filter(l => !ok.length || ok.includes(l.slug))
    .flatMap(l => Array(offer.allow_duplicates ? l.qty : 1).fill(l))
    .sort((a, b) => b.unit - a.unit);
}

// lines: [{ slug, qty, unit }]   offers: active combo rows
// coupon: { type, amount, max, min, eligible, excluded, comboMode } or null
// One combo per order. The customer always gets whichever permitted combination saves most.
function priceOrder({ lines, offers = [], coupon = null }) {
  const sum = list => list.reduce((n, l) => n + l.unit * l.qty, 0);
  const couponOn = list => {
    const base = sum(list);
    if (!coupon || base <= 0 || base < (coupon.min || 0)) return 0;
    const fits = l => !(coupon.eligible || []).length || coupon.eligible.includes(l.slug);
    const target = sum(list.filter(l => fits(l) && !(coupon.excluded || []).includes(l.slug)));
    let value = coupon.amount;
    if (coupon.type === 'percentage') {
      value = Math.round(target * coupon.amount / 100);
      if (coupon.max > 0) value = Math.min(value, coupon.max);
    }
    return Math.max(0, Math.min(value, target));
  };
  const subtotal = sum(lines);
  const plain = { offer: null, slugs: [], full: 0, saving: 0, couponSaving: couponOn(lines) };
  const combos = offers.filter(o => o.type === 'combo' && o.pick_count > 1).map(offer => {
    const set = comboPool(offer, lines).slice(0, offer.pick_count);
    if (set.length < offer.pick_count) return null;
    const slugs = set.map(l => l.slug), full = set.reduce((n, l) => n + l.unit, 0), saving = full - offer.combo_price;
    if (saving <= 0) return null;
    // Bottles left over. A coupon may only work on these. Offers that need different fragrances leave out the whole line.
    const outside = lines.map(l => ({ ...l, qty: offer.allow_duplicates ? l.qty - slugs.filter(s => s === l.slug).length : slugs.includes(l.slug) ? 0 : l.qty })).filter(l => l.qty > 0);
    return { offer, slugs, full, saving, couponSaving: coupon && coupon.comboMode === 'never' ? 0 : couponOn(outside) };
  }).filter(Boolean).sort((a, b) => b.saving - a.saving || a.offer.id - b.offer.id);
  const worth = x => x.saving + x.couponSaving;
  const best = [plain, ...combos].reduce((a, b) => worth(b) > worth(a) ? b : a);
  return { ...best, subtotal, discount: worth(best), total: subtotal - worth(best), bestCombo: combos[0] || null, plainCoupon: plain.couponSaving };
}
/* END PRICING ENGINE */
function priceCart() {
  const lines = cart.map(i => ({ ...i, product: bySlug(i.slug) })).filter(l => l.product).map(l => ({ ...l, unit: l.product.paise || 0, total: (l.product.paise || 0) * l.qty }));
  return { ...priceOrder({ lines, offers: activeOffers, coupon: coupon ? couponInfo : null }), lines, items: cartCount() };
}

/* ---------- Shared pieces ---------- */
function priceText(p) {
  if (pricingState === 'ready' && p.paise) return rupees(p.paise);
  return pricingState === 'error' ? '<span class="price-off">Price unavailable</span>' : '<span class="price-wait" role="img" aria-label="Loading price"></span>';
}
// The former price is shown only while it is higher than the selling price. The percentage is rounded down, so it never promises more than the saving.
const wasPrice = p => pricingState === 'ready' && p.wasPaise > p.paise ? p.wasPaise : 0;
const offText = p => { const off = wasPrice(p) && Math.floor((1 - p.paise / p.wasPaise) * 100); return off ? off + '% OFF' : ''; };
const priceAndWas = p => priceText(p) + (wasPrice(p) ? ` <del><span class="sr-only">Original price </span>${rupees(p.wasPaise)}</del>` : '');
const addButton = (p, cls = '', attrs = '') => p.soldOut ? `<button class="btn${cls}" disabled>Sold Out</button>` : `<button class="btn${cls}" data-add="${p.slug}"${attrs}>Add to Bag</button>`;
const priceTag = p => `<span class="price" data-price="${p.slug}">${priceAndWas(p)}</span>`;
const offBadge = p => `<span class="saving-tag" data-off="${p.slug}">${offText(p)}</span>`;
const field = (p, key) => `<span data-field="${p.slug}.${key}">${esc(p[key])}</span>`;
const genderLabel = p => ({ Male: 'For Him', Female: 'For Her', Unisex: 'Unisex' }[p.gender] || '');

// Files in /products/ come in three widths: -thumb (240), -mobile (652) and full size (1086).
// `fit` is the width for pictures shown whole, which are narrower than their frame.
function picture(src, alt, { sizes = '(max-width: 700px) 50vw, 400px', fit = sizes, cls = '', eager = false, first = false } = {}) {
  const small = /-box\.webp$/.test(src) || (/^\/products\/[^/]+\.webp$/.test(src) && !/( 2|the-[a-z-]+)\.webp$/.test(src));
  const at = size => encodeURI(src.replace('.webp', size + '.webp'));
  const set = /^\/products\/[^/]+\.webp$/.test(src) ? ` srcset="${at('-thumb')} 240w, ${at('-mobile')} 652w, ${at('')} 1086w" sizes="${small ? sizes : fit}"` : '';
  cls = [cls, small && 'shot'].filter(Boolean).join(' ');
  return `<img${cls ? ` class="${cls}"` : ''} src="${encodeURI(src)}"${set} alt="${esc(alt)}" width="1086" height="1448" decoding="async"${eager ? '' : ' loading="lazy"'}${first ? ' fetchpriority="high"' : ''}/>`;
}
const cover = p => (p.gallery && p.gallery[0]) || p.image;

function productCard(p) {
  const alt = canHover && p.gallery && p.gallery[1]; // shown on hover only, so touch screens never fetch it
  const saved = wishes.includes(p.slug);
  return `<article class="card">
    <div class="card-media">
      <a href="/product/${p.slug}" data-select="${p.slug}" tabindex="-1" aria-hidden="true">${picture(cover(p), p.name)}${alt ? picture(alt, '', { cls: 'card-alt' }) : ''}</a>
      ${offBadge(p)}
      <button class="card-wish${saved ? ' active' : ''}" data-wish="${p.slug}" aria-pressed="${saved}" aria-label="Save ${esc(p.name)} to wishlist">${icon.heart}</button>
      <button class="card-quick" data-quick="${p.slug}">Quick View</button>
    </div>
    <h3 class="card-title"><a href="/product/${p.slug}" data-select="${p.slug}">${field(p, 'name')}</a></h3>
    <p class="card-note">${field(p, 'character')}</p>
    <p class="card-price">${priceTag(p)}<span class="card-size">50 ml</span></p>
    ${addButton(p, ' btn-line card-add')}
  </article>`;
}
const productGrid = (list, name) => `<div class="grid-products" data-grid="${name}">${list.map(productCard).join('')}</div>`;

function pageHead(title, { kicker = '', copy = '', crumbs = [] } = {}) {
  const trail = crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb">${link('/', 'Home')}${crumbs.map(c => `<i aria-hidden="true">/</i>${c.href ? link(c.href, c.label) : `<span aria-current="page">${c.label}</span>`}`).join('')}</nav>` : '';
  return `<header class="page-head"><div class="wrap">${trail}${kicker ? `<p class="kicker">${kicker}</p>` : ''}<h1>${title}</h1>${copy ? `<p class="page-head-copy">${copy}</p>` : ''}</div></header>`;
}
const main = (html, cls = '') => `<main id="main"${cls ? ` class="${cls}"` : ''}>${html}</main>`;
const sectionHead = (kicker, title, extra = '') => `<div class="section-head"><div><p class="kicker">${kicker}</p><h2>${title}</h2></div>${extra}</div>`;
const accordion = (items, open = -1) => `<div class="detail-accordions">${items.map((x, i) => `<details${i === open ? ' open' : ''}><summary>${x.q}</summary><div class="accordion-body">${/^\s*</.test(x.a) ? x.a : `<p>${x.a}</p>`}</div></details>`).join('')}</div>`;
const emptyState = (title, copy, label, path) => `<div class="empty"><h2>${title}</h2><p>${copy}</p>${link(path, label, 'btn')}</div>`;

/* ---------- Header, navigation, footer ---------- */
const NAV = [['/', 'Home'], ['/shop', 'Shop'], ['/collection', 'The Collection'], ['/about', 'Our Story'], ['/the-sixth-ritu', 'The Sixth Ritu'], ['/contact', 'Contact']];
const navLink = ([path, label]) => `<a href="${path}"${route === path ? ' aria-current="page"' : ''}>${label}</a>`;
const logo = (cls = '', sizes = '140px') => `<img${cls ? ` class="${cls}"` : ''} src="/logo.webp" srcset="/media/logo-433.webp 433w, /logo.webp 866w" sizes="${sizes}" alt="The Sixth Ritu" width="866" height="272"/>`;
// Phones get the part of the picture they show, cut so that `object-position: 60%` lands on the same spot.
const PHONE = '(max-width: 480px) and (max-aspect-ratio: 5/8)';

function header() {
  return `<div class="announce"><p>Complimentary shipping across India</p></div>
  <header class="header"><div class="header-row">
    <div class="header-side header-left">
      <button class="icon-btn only-small" data-open="menu" aria-label="Open menu" aria-expanded="false" aria-controls="menu">${icon.menu}</button>
      <a class="icon-btn only-large" href="/search" aria-label="Search">${icon.search}</a>
      <nav class="nav only-large" aria-label="Primary">${NAV.slice(0, 3).map(navLink).join('')}</nav>
    </div>
    <a class="brand" href="/" aria-label="The Sixth Ritu, home">${logo()}</a>
    <div class="header-side header-right">
      <nav class="nav only-large" aria-label="Brand">${NAV.slice(3).map(navLink).join('')}</nav>
      <a class="icon-btn only-large" href="/account" aria-label="Account">${icon.user}</a>
      <a class="icon-btn only-small" href="/search" aria-label="Search">${icon.search}</a>
      <button class="icon-btn" data-open="bag" aria-label="Shopping bag" aria-controls="bag">${icon.bag}<span class="bag-count" data-count hidden></span></button>
    </div>
  </div></header>`;
}
function menuPanel() {
  const row = ([path, label]) => `<a href="${path}"${route === path ? ' aria-current="page"' : ''}><span>${label}</span>${icon.chevron}</a>`;
  return `<aside class="panel panel-left menu" id="menu" role="dialog" aria-modal="true" aria-label="Menu" inert>
    <div class="menu-head">${logo()}<button class="icon-btn" data-close aria-label="Close menu">${icon.close}</button></div>
    <div class="menu-scroll">
      <nav class="menu-main" aria-label="Mobile">${NAV.map(row).join('')}</nav>
      <nav class="menu-sub" aria-label="More">${link('/wishlist', `${icon.heart}Wishlist`)}${link('/account', `${icon.user}Account`)}${link('/journal', `${icon.leaf}Journal`)}${link('/fragrance-guide', `${icon.drop}Fragrance Guide`)}${link('/track-order', `${icon.truck}Track Order`)}</nav>
    </div>
    <div class="menu-foot"><p>The Season of Luxury</p><div class="social">${socialLinks()}</div></div>
  </aside>`;
}
const waUrl = text => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
const socialLinks = () => `<a href="${INSTAGRAM}" target="_blank" rel="noopener noreferrer" aria-label="Instagram">${icon.instagram}</a><a href="${waUrl('Hello The Sixth Ritu, I would like to know more about your fragrances.')}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp">${icon.whatsapp}</a><a href="mailto:thesixthritu@gmail.com" aria-label="Email">${icon.mail}</a>`;

function footer() {
  const wide = matchMedia('(min-width: 761px)').matches;
  const col = (title, links) => `<details class="foot-col"${wide ? ' open' : ''}><summary>${title}</summary><div>${links.join('')}</div></details>`;
  return `<footer class="footer" data-bg><div class="wrap">
    <div class="foot-top">
      <div class="foot-brand">${logo('', '172px')}<p>Indian seasons. Timeless memories. Modern fragrances. A celebration of India’s changing seasons, bottled for today.</p><div class="social">${socialLinks()}</div></div>
      ${col('Shop', products.map(p => link('/product/' + p.slug, esc(p.name))))}
      ${col('Explore', [link('/about', 'Our Story'), link('/the-sixth-ritu', 'The Sixth Ritu'), link('/collection', 'The Collection'), link('/journal', 'Journal'), link('/fragrance-guide', 'Fragrance Guide')])}
      ${col('Customer Care', [link('/contact', 'Contact Us'), link('/shipping', 'Shipping Policy'), link('/returns', 'Refund Policy'), link('/faq', 'FAQs'), link('/track-order', 'Track Order')])}
      <div class="foot-news"><h2>Stay in the Season</h2><p>Be the first to discover new creations, private releases and stories.</p>
        <form data-newsletter>${honeypot}<input type="email" name="email" placeholder="Your email address" aria-label="Email address" autocomplete="email" required/><button aria-label="Subscribe">${icon.arrow}</button></form>
        <small>By subscribing, you agree to receive communications from The Sixth Ritu.</small></div>
    </div>
    <div class="foot-market"><span>Also available on</span><b class="mp mp-amazon" role="img" aria-label="Amazon.in"><span>amazon<small>.in</small></span><svg viewBox="0 0 80 20" fill="none" stroke="#FF9900" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12Q35 24 68 8"/><path d="M62 4L70 9 64 16"/></svg></b><b class="mp mp-flipkart">Flipkart</b></div>
    <div class="foot-base"><span>© 2026 The Sixth Ritu. All rights reserved.</span><nav aria-label="Legal">${link('/privacy', 'Privacy')}${link('/terms', 'Terms')}</nav><span class="pay-list">Visa · Mastercard · Amex · RuPay · UPI</span></div>
  </div></footer>`;
}

/* ---------- Homepage ---------- */
const SEASONS = [['Vasanta', 'Spring', 'New Beginnings', 'crystal-bloom'], ['Grishma', 'Summer', 'Heat & Radiance', 'golden-ritual'], ['Varsha', 'Monsoon', 'Rain & Renewal', 'dark-monsoon'], ['Sharad', 'Autumn', 'Clarity & Grace', 'flora-silk'], ['Hemanta', 'Pre-Winter', 'Golden Warmth', 'golden-leaf'], ['Shishira', 'Winter', 'Rich Stillness', 'royal-zafran-rose']];
const assurance = () => `<ul class="assure">${[[icon.leaf, 'Made in India', 'Crafted with care in India'], [icon.heart, 'Cruelty Free', 'Never tested on animals'], [icon.shield, 'Quality & Safety', 'Thoughtfully crafted fragrances'], [icon.truck, 'Secure Delivery', 'Carefully packed & delivered']].map(([i, t, d]) => `<li>${i}<div><strong>${t}</strong><span>${d}</span></div></li>`).join('')}</ul>`;
const seasonCard = p => `<a class="season-image" href="/product/${p.slug}">${picture(cover(p), p.name, { sizes: '(max-width: 760px) 60vw, 380px' })}</a><div><p class="kicker">Its fragrance</p><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p>${link('/product/' + p.slug, `Explore ${esc(p.name)}${icon.arrow}`, 'text-link')}</div>`;

function homePage() {
  const lead = bySlug('dark-monsoon');
  const picks = [['dark-monsoon', 0], ['royal-zafran-rose', 1], ['golden-ritual', 2], ['golden-leaf', 0], ['crystal-bloom', 0], ['flora-silk', 1]].map(([slug, n]) => ({ p: bySlug(slug), r: reviews[slug] && reviews[slug][n] })).filter(x => x.p && x.r);
  return main(`
  <section class="hero">
    <div class="hero-media"><picture><source media="${PHONE}" srcset="/media/hero-phone-816.webp 816w, /media/hero-phone-1088.webp 1088w, /media/hero-phone-1246.webp 1246w" sizes="min(63vh, 131vw)"/><img src="/hero-roses.webp" srcset="/hero-roses-mobile.webp 768w, /hero-roses.webp 1717w" sizes="100vw" alt="Rose petals and copper vessels in an Indian perfume distillery" width="1717" height="916" fetchpriority="high"/></picture><video muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video></div>
    <div class="hero-copy"><div class="wrap"><p class="kicker">The Season of Luxury</p><h1>India knows six seasons. We imagined one more.</h1><p>Six Extrait de Parfum fragrances, crafted in India.</p><div class="hero-actions">${link('/shop', 'Shop the Collection', 'btn')}${link('/about', 'Our Story', 'text-link')}</div></div></div>
  </section>
  <section class="band"><div class="wrap">${assurance()}</div></section>
  <section class="section"><div class="wrap">${sectionHead('The Signature Collection', 'Find Your Ritu', '<p>Six distinctive fragrances. Six different moods.</p>')}${productGrid(products, 'all')}</div></section>
  ${lead ? `<section class="feature"><img src="/featured-monsoon-bg.webp" srcset="/featured-monsoon-bg-mobile.webp 768w, /featured-monsoon-bg.webp 1720w" sizes="100vw" alt="" width="1720" height="914" loading="lazy" decoding="async"/><div class="wrap"><div class="feature-copy"><p class="kicker">The Signature Ritu</p><h2>${esc(lead.name)}</h2><p class="feature-sub">${field(lead, 'subtitle')}</p><p>${field(lead, 'description')}</p>${link('/product/' + lead.slug, 'Explore ' + esc(lead.name), 'btn btn-light')}</div></div></section>` : ''}
  <section class="section" id="find-ritu"><div class="wrap">${sectionHead('The Inspiration', 'India Knows Six Seasons', '<p>And then, there is one more.</p>')}
    <div class="seasons"><div class="season-list" role="group" aria-label="Choose a season">${SEASONS.map(([name, en, mood], i) => `<button data-season="${i}" aria-pressed="${i === 0}"><strong>${name}</strong><span>${en}</span><em>${mood}</em></button>`).join('')}</div><div class="season-view" id="season-view" aria-live="polite">${seasonCard(bySlug(SEASONS[0][3]) || products[0])}</div></div>
  </div></section>
  <section class="section tone"><div class="wrap story">
    <div class="story-image"><img src="/story-distillery.webp" alt="Light and steam in an Indian distillery" width="1200" height="1600" loading="lazy" decoding="async"/></div>
    <div class="story-copy"><p class="kicker">Our Story</p><h2>Indian at Heart. Individual in Expression.</h2><p>As we researched fragrances and the brands people admire, our curiosity brought us closer to home. We wanted to understand Indian perfumery, and the place an Indian brand could hold in modern luxury.</p><p>The Sixth Ritu grew from our wish to answer one question: what would it take for someone to discover an Indian perfume brand and choose it with complete confidence?</p><p class="accent">Not as an alternative, but as their first choice.</p>${link('/about', `Read Our Full Story${icon.arrow}`, 'text-link')}</div>
  </div></section>
  <section class="section"><div class="wrap">${sectionHead('Our Expertise', 'Mastery in Every Note', '<p>Blending tradition, nature and innovation into compositions that endure.</p>')}
    <div class="craft">${[[icon.hand, 'Handcrafted', 'Every fragrance is thoughtfully composed with precision, passion, and care.'], [icon.sun, 'Heritage', 'Inspired by timeless traditions and the rich artistry of fine perfumery.'], [icon.leaf, 'Botanicals', 'Inspired by nature’s finest flowers, woods, spices, and aromatic ingredients.'], [icon.drop, 'Small Batch', 'Thoughtfully created in small batches with attention to every detail.']].map(([i, t, d]) => `<div>${i}<h3>${t}</h3><p>${d}</p></div>`).join('')}</div></div></section>
  ${picks.length ? `<section class="section tone"><div class="wrap">${sectionHead('What They Say', 'Loved by Those Who Wear Us', railArrows('reviews'))}<div class="rail rail-reviews" data-rail="reviews" tabindex="0" aria-label="Customer reviews">${picks.map(({ p, r }) => reviewCard(r, p.name)).join('')}</div></div></section>` : ''}
  <section class="quote" data-bg><div class="wrap"><blockquote>We do not create fragrances merely to be worn. We create them to be remembered.</blockquote></div></section>
  <section class="section"><div class="wrap">${sectionHead('From the Journal', 'Stories & Craft', link('/journal', `Explore the Journal${icon.arrow}`, 'text-link'))}<div class="journal-grid">${journalArticles.slice(0, 3).map(journalCard).join('')}</div></div></section>
  <section class="section insta" id="instagram"><div class="wrap"><div class="insta-card"><div><p class="kicker">Follow Our Journey</p><h2>Moments of luxury, captured on Instagram</h2></div><a class="btn btn-line" href="${INSTAGRAM}" target="_blank" rel="noopener noreferrer">${icon.instagram}@thesixthritu</a></div><div class="insta-feed" data-feed></div></div></section>`);
}
const stars = n => `<span class="stars" role="img" aria-label="${n} out of 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
const reviewCard = (r, on = '') => `<figure class="review">${stars(r.rating)}<blockquote>${esc(r.text)}</blockquote><figcaption><strong>${esc(r.name)}</strong><span>${on ? 'on ' + esc(on) : esc(r.date)}</span></figcaption></figure>`;
const railArrows = name => `<div class="rail-nav"><button class="round-btn" data-rail-prev="${name}" aria-label="Previous">${icon.back}</button><button class="round-btn" data-rail-next="${name}" aria-label="Next">${icon.chevron}</button></div>`;
const journalCard = a => `<a class="journal-card" href="/journal/${esc(a.slug)}"><p class="kicker">${esc(a.tag)}</p><h3>${esc(a.title)}</h3><p>${esc(a.intro)}</p><span class="text-link">Read Story${icon.arrow}</span></a>`;

/* ---------- Catalogue ---------- */
function shopPage() {
  const has = g => products.some(p => p.gender === g);
  return main(`${pageHead('Shop All Fragrances', { copy: 'Six distinctive fragrances, created for the moments you want to remember.', crumbs: [{ label: 'Shop' }] })}
  <section class="section-tight"><div class="wrap"><div class="toolbar"><div class="chips" role="group" aria-label="Filter by">${[['all', 'All'], ['Male', 'For Him'], ['Female', 'For Her'], ['Unisex', 'Unisex']].filter(([g]) => g === 'all' || has(g)).map(([g, l]) => `<button data-filter="${g}" aria-pressed="${g === 'all'}">${l}</button>`).join('')}</div><label class="sort"><span>Sort</span><select data-sort><option value="collection">Featured</option><option value="az">Name: A–Z</option></select></label></div><p class="sr-only" data-result aria-live="polite"></p>${productGrid(products, 'shop')}</div></section>`);
}
let shopFilter = 'all', shopSort = 'collection';
function shopList() {
  const list = products.filter(p => shopFilter === 'all' || p.gender === shopFilter);
  return shopSort === 'az' ? list.sort((a, b) => a.name.localeCompare(b.name)) : list;
}
function collectionPage() {
  return main(`${pageHead('The Collection', { copy: 'From rain-soaked earth and royal rose to golden amber and delicate florals, every creation takes a feeling and gives it a form through fragrance.', crumbs: [{ label: 'The Collection' }] })}
  <section class="section-tight"><div class="wrap lookbook">${products.map((p, i) => `<article class="look"><a class="look-image" href="/product/${p.slug}" data-select="${p.slug}">${picture((p.gallery && p.gallery[1]) || cover(p), p.name, { sizes: '(max-width: 760px) 90vw, 560px', eager: i === 0 })}${offBadge(p)}</a><div class="look-copy"><p class="kicker">${field(p, 'character')}</p><h2>${field(p, 'name')}</h2><p class="look-sub">${field(p, 'subtitle')}</p><p>${field(p, 'description')}</p><p class="card-price">${priceTag(p)}<span class="card-size">Extrait de Parfum, 50 ml</span></p><div class="look-actions"><button class="btn" data-add="${p.slug}">Add to Bag</button>${link('/product/' + p.slug, 'View Details', 'text-link')}</div></div></article>`).join('')}</div></section>`);
}
const qtyControl = (value, attrs, name) => `<div class="qty" role="group" aria-label="Quantity${name ? ' of ' + esc(name) : ''}"><button ${attrs(-1)} aria-label="Decrease quantity"${value <= 1 && !name ? ' disabled' : ''}>${icon.minus}</button><output>${value}</output><button ${attrs(1)} aria-label="Increase quantity"${value >= MAX_QTY ? ' disabled' : ''}>${icon.plus}</button></div>`;

function productPage(p) {
  if (!p) return pricingState === 'loading' ? main('<section class="section"><div class="wrap" style="min-height:60vh" aria-busy="true"></div></section>') : notFound();
  const shots = p.gallery || [p.image];
  const alts = [`${p.name} Extrait de Parfum with box`, `${p.name} 50 ml bottle`, `${p.name} fragrance notes`, 'The Luxury Experience', 'The Five Vows'];
  const list = reviews[p.slug] || [];
  const avg = list.length ? list.reduce((n, r) => n + r.rating, 0) / list.length : 0;
  const saved = wishes.includes(p.slug);
  const notes = [['Top Notes', 'The opening impression', p.topNotes], ['Heart Notes', 'The character of the fragrance', p.heartNotes], ['Base Notes', 'The lasting foundation', p.baseNotes]].filter(n => n[2] && n[2].length);
  const faqs = productFAQs[p.slug] || [];
  return main(`<div class="wrap product">
    <div class="gallery"><div class="gallery-view"><div class="gallery-track" data-gallery tabindex="0" aria-label="${esc(p.name)} images">${shots.map((s, i) => `<div>${picture(s, /the-(luxury-experience|five-vows)\./.test(s) || i < 3 ? alts[i] || p.name : `${p.name}, image ${i + 1}`, { sizes: '(max-width: 900px) 100vw, 600px', fit: '(max-width: 900px) 71vw, 440px', eager: i === 0, first: i === 0 })}</div>`).join('')}</div>${offBadge(p)}${shots.length > 1 ? `<button class="round-btn gallery-prev" data-shot-step="-1" aria-label="Previous image">${icon.back}</button><button class="round-btn gallery-next" data-shot-step="1" aria-label="Next image">${icon.chevron}</button>` : ''}</div>
      ${shots.length > 1 ? `<div class="gallery-thumbs">${shots.map((s, i) => `<button data-shot="${i}" aria-label="Show image ${i + 1}" aria-current="${i === 0}">${picture(s, '', { sizes: '72px' })}</button>`).join('')}</div>` : ''}</div>
    <div class="buy">
      <nav class="crumbs" aria-label="Breadcrumb">${link('/', 'Home')}<i aria-hidden="true">/</i>${link('/shop', 'Shop')}<i aria-hidden="true">/</i><span aria-current="page">${esc(p.name)}</span></nav>
      <h1>${field(p, 'name')}</h1>
      <p class="buy-sub">${field(p, 'subtitle')}</p>
      <p class="buy-price">${priceTag(p)}<span>Inclusive of all taxes</span></p>
      <p class="buy-desc">${field(p, 'description')}</p>
      <dl class="facts"><div><dt>Character</dt><dd>${field(p, 'character')}</dd></div><div><dt>Concentration</dt><dd>Extrait de Parfum</dd></div><div><dt>Size</dt><dd>50 ml</dd></div>${genderLabel(p) ? `<div><dt>Made for</dt><dd>${genderLabel(p)}</dd></div>` : ''}</dl>
      <div class="buy-row" data-buy-row><span data-pdp-qty-slot>${qtyControl(1, d => `data-pdp-qty="${d}"`)}</span>${addButton(p, '', ' data-use-qty')}</div>
      <p class="buy-ship">${icon.truck}Complimentary shipping across India</p>
      <div class="buy-more"><button data-wish="${p.slug}" aria-pressed="${saved}" class="${saved ? 'active' : ''}">${icon.heart}<span>${saved ? 'Saved to Wishlist' : 'Add to Wishlist'}</span></button><button data-share>${icon.arrow}<span>Share</span></button></div>
      ${accordion([...(p.story ? [{ q: 'The Story', a: p.story.map(s => `<p>${s}</p>`).join('') }] : []), { q: 'Delivery & Returns', a: '<p>Complimentary shipping across India.</p><p>Easy returns within 7 days of delivery.</p>' }, ...(faqs.length ? [{ q: 'Questions & Answers', a: faqs.map(f => `<h4>${f.q}</h4><p>${f.a}</p>`).join('') }] : [])], p.story ? 0 : -1)}
    </div></div>
  ${notes.length ? `<section class="section tone"><div class="wrap">${sectionHead('The Composition', 'Fragrance Notes')}<div class="notes">${notes.map(([t, d, n]) => `<div><h3>${t}</h3><p>${d}</p><ul>${n.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></div></section>` : ''}
  <section class="section"><div class="wrap">${sectionHead('Reviews', list.length ? `${avg.toFixed(1)} out of 5` : 'Share Your Experience', `<button class="text-link" data-review-toggle aria-expanded="false">Write a Review</button>`)}
    <form class="review-form" data-review-form="${p.slug}" hidden><fieldset class="star-input"><legend>Your rating</legend>${[1, 2, 3, 4, 5].map(s => `<button type="button" data-star="${s}" aria-label="${plural(s, 'star')}">★</button>`).join('')}</fieldset>${formField('Name', 'rev-name', { required: true })}${formField('Your review', 'rev-text', { required: true, area: true })}${formField('Order number', 'rev-order', { hint: 'Lets us confirm a verified purchase' })}${honeypot}<p class="form-status" role="status" data-status></p><button class="btn">Submit Review</button></form>
    ${list.length ? `<div class="rail rail-reviews" data-rail="reviews" tabindex="0" aria-label="Reviews">${list.map(r => reviewCard(r)).join('')}</div>` : ''}</div></section>
  <section class="section tone"><div class="wrap">${sectionHead('You May Also Like', 'Continue the Season')}${productGrid(products.filter(x => x.slug !== p.slug).slice(0, 3), 'related')}</div></section>
  <div class="buy-bar" data-buy-bar inert><div><strong>${esc(p.name)}</strong>${priceTag(p)}</div>${addButton(p, '', ' data-use-qty')}</div>`, 'has-buy-bar');
}

/* ---------- Shopping bag ---------- */
function bagStages(P) {
  const offers = comboOffers();
  if (pricingState !== 'ready' || !offers.length || !P.lines.length) return '';
  const prices = products.map(p => p.paise).filter(Boolean);
  const low = Math.min(...prices);
  const stages = [{ name: 'Single', price: (new Set(prices).size > 1 ? 'From ' : '') + rupees(low), on: true }, ...offers.map(o => ({ name: offerName(o), price: rupees(o.combo_price), on: comboPool(o, P.lines).length >= o.pick_count }))];
  const last = stages.reduce((n, s, i) => s.on ? i : n, 0);
  const gaps = stages.length - 1;
  const fill = Math.min(100, (last + (last < gaps ? .45 : 0)) / gaps * 100);
  return `<ol class="stages" style="--n:${stages.length}" aria-label="Set pricing progress"><li class="stages-line" aria-hidden="true"><i data-fill="${fill}"></i></li>${stages.map(s => `<li class="stage${s.on ? ' on' : ''}"><span class="stage-dot">${s.on ? icon.check : icon.gift}</span><strong>${esc(s.name)}</strong><span class="stage-price">${s.price}</span></li>`).join('')}</ol>`;
}
function bagBanner(P) {
  if (pricingState !== 'ready' || !P.lines.length) return '';
  const box = (title, text, pill = '', cls = '') => `<div class="offer ${cls}" role="status">${icon.spark}<div><strong>${title}</strong><p>${text}</p></div>${pill ? `<span class="offer-pill">${pill}</span>` : ''}</div>`;
  if (P.offer) return box(`${esc(offerName(P.offer))} Applied`, `${P.slugs.length} perfumes at ${rupees(P.offer.combo_price)} instead of ${rupees(P.full)}`, `You Save ${rupees(P.saving)}`);
  if (P.bestCombo && P.couponSaving) return box(`${esc(coupon)} gives you the better price`, `It saves more than ${esc(offerName(P.bestCombo.offer))} on this bag`, `You Save ${rupees(P.couponSaving)}`);
  const next = comboOffers().find(o => comboPool(o, P.lines).length < o.pick_count);
  if (!next) return '';
  const need = next.pick_count - comboPool(next, P.lines).length;
  return box(`Add ${need} more to unlock ${esc(offerName(next))}`, `Any ${next.pick_count} ${next.allow_duplicates ? '' : 'different '}perfumes for ${rupees(next.combo_price)}`, '', 'offer-next');
}
const bagLine = l => `<li class="line"><a class="line-image" href="/product/${l.slug}" tabindex="-1" aria-hidden="true">${picture(cover(l.product), '', { sizes: '96px', eager: true })}</a>
  <div class="line-info"><h3><a href="/product/${l.slug}">${esc(l.product.name)}</a></h3><p>Extrait de Parfum <span aria-hidden="true">•</span> 50 ML</p>${qtyControl(l.qty, d => `data-qty="${l.slug}" data-step="${d}" data-key="q${d}${l.slug}"`, l.product.name)}</div>
  <button class="line-remove" data-remove="${l.slug}" aria-label="Remove ${esc(l.product.name)}">${icon.close}</button>
  <span class="line-price">${pricingState === 'ready' ? rupees(l.total) : priceText(l.product)}</span></li>`;
function bagRecs(P) {
  const rest = products.filter(p => !p.soldOut && !P.lines.some(l => l.slug === p.slug));
  if (!rest.length) return '';
  return `<section class="recs"><div class="recs-head"><h3>Complete Your Fragrance Ritual</h3><div class="recs-tools">${railArrows('recs')}${link('/shop', `View All${icon.arrow}`, 'recs-all')}</div></div><div class="rail rail-recs" data-rail="recs" tabindex="0" aria-label="Recommended fragrances">${rest.map(p => `<article class="rec"><a href="/product/${p.slug}" tabindex="-1" aria-hidden="true">${picture(cover(p), '', { sizes: '120px' })}</a>${offBadge(p)}<h4><a href="/product/${p.slug}">${esc(p.name)}</a></h4>${priceTag(p)}<button class="btn btn-line btn-small" data-add="${p.slug}" data-key="r${p.slug}" aria-label="Add ${esc(p.name)} to bag">Add to Bag</button></article>`).join('')}</div></section>`;
}
let couponOpen = false, couponBusy = false, couponError = '';
const couponLabel = c => c.discount_type === 'percentage' ? `${c.discount_amount}% off` : `${rupees(c.discount_amount)} off`;
function couponNote(P) {
  if (couponError) return `<p class="coupon-note bad" role="alert">${esc(couponError)}</p>`;
  if (!coupon || !couponInfo) return '';
  if (P.couponSaving) return `<p class="coupon-note good" role="status">${esc(coupon)} applied. You save ${rupees(P.couponSaving)}.</p>`;
  if (P.offer && P.plainCoupon) return `<p class="coupon-note" role="status">${esc(offerName(P.offer))} saves you more, so ${esc(coupon)} is not used. Set pricing and coupons do not combine.</p>`;
  if (P.offer) return `<p class="coupon-note" role="status">${esc(coupon)} does not combine with ${esc(offerName(P.offer))}.</p>`;
  return `<p class="coupon-note" role="status">${esc(coupon)} ${P.subtotal < couponInfo.min ? `applies to orders of ${rupees(couponInfo.min)} and above` : 'does not apply to the fragrances in your bag'}.</p>`;
}
function bagCoupon(P) {
  const inUse = coupon && couponInfo;
  return `<details class="coupon"${couponOpen ? ' open' : ''}><summary>${icon.ticket}<span>${inUse && P.couponSaving ? `${esc(coupon)} applied` : 'Apply Coupon Code'}</span>${icon.chevron}</summary><div class="coupon-body">
    <form data-coupon-form><input name="code" value="${inUse ? esc(coupon) : ''}" ${inUse ? 'readonly' : ''} placeholder="Enter code" aria-label="Coupon code" autocomplete="off" autocapitalize="characters" maxlength="20" data-key="coupon"/>${inUse ? '<button type="button" class="btn btn-line btn-small" data-coupon-remove>Remove</button>' : `<button class="btn btn-small"${couponBusy ? ' disabled' : ''}>${couponBusy ? 'Checking' : 'Apply'}</button>`}</form>${couponNote(P)}
    ${publicCoupons.filter(c => c.code !== coupon).map(c => `<button class="coupon-offer" data-coupon="${esc(c.code)}"><strong>${esc(c.code)}</strong><span>${esc(c.description || couponLabel(c))}</span><em>Apply</em></button>`).join('')}</div></details>`;
}
function bagTotals(P) {
  if (pricingState === 'error') return `<div class="notice" role="alert"><p>We could not load current prices, so checkout is paused. Your bag is saved.</p><button class="btn btn-line btn-small" data-retry>Try Again</button></div>`;
  const wait = '<span class="price-wait" role="img" aria-label="Loading"></span>';
  const row = (a, b, cls = '') => `<div class="${cls}"><dt>${a}</dt><dd>${b}</dd></div>`;
  return `<dl class="totals">${row(`Subtotal <small>(${plural(P.items, 'Item')})</small>`, pricingState === 'ready' ? rupees(P.subtotal) : wait)}${P.saving ? row(`${esc(offerName(P.offer))} Savings`, '−' + rupees(P.saving), 'save') : ''}${P.couponSaving ? row(`Coupon ${esc(coupon)}`, '−' + rupees(P.couponSaving), 'save') : ''}${row('Shipping', 'Complimentary', 'free')}</dl>`;
}
const payRow = P => `<div class="you-pay"><span>You Pay</span><strong data-total>${pricingState === 'ready' ? rupees(P.total) : pricingState === 'error' ? 'Unavailable' : '<span class="price-wait"></span>'}</strong></div>`;
const trustRow = () => `<ul class="trust">${[[icon.shield, 'Secure Checkout'], [icon.truck, 'Free Shipping Across India'], [icon.check, 'All Taxes Included']].map(([i, t]) => `<li>${i}${t}</li>`).join('')}</ul>`;
const checkoutLink = () => pricingState === 'ready' ? `<a class="btn btn-checkout" href="/checkout" data-key="checkout">${icon.lock}Proceed to Checkout</a>` : `<button class="btn btn-checkout" disabled>${icon.lock}Proceed to Checkout</button>`;
const emptyBag = () => emptyState('Your bag is waiting', 'Explore the collection and find your signature scent.', 'Shop the Collection', '/shop');

const flourish = '<svg class="flourish" viewBox="0 0 160 110" fill="none" stroke="currentColor" stroke-width=".8" aria-hidden="true"><path d="M158 6C120 10 78 26 40 62"/><path d="M132 10c-4-10-14-14-22-10 2 10 12 14 22 10ZM112 17c-10-8-22-6-27 2 9 7 20 6 27-2ZM118 15c2 12-6 22-16 23-2-11 5-21 16-23ZM88 29C76 24 65 29 62 38c11 4 22 0 26-9ZM94 26c5 12 0 24-10 28-5-11 0-23 10-28ZM64 44c-12-2-22 5-23 14 11 2 21-4 23-14ZM72 38c6 11 3 24-6 29-7-10-4-23 6-29Z"/></svg>';
function bagPanel() {
  return `<aside class="panel panel-right bag" id="bag" role="dialog" aria-modal="true" aria-labelledby="bag-title" inert>
    <div class="bag-head">${flourish}${logo('bag-logo')}<div class="bag-title"><h2 id="bag-title">Your Shopping Bag</h2><span data-bag-count></span></div><button class="icon-btn" data-close aria-label="Close bag">${icon.close}</button></div>
    <div class="bag-scroll" data-bag-scroll></div><div class="bag-foot" data-bag-foot></div></aside>`;
}
let lastFill = 0;
function refreshBag() {
  const P = priceCart(), has = P.lines.length > 0;
  const focusKey = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : '';
  const typed = $('[data-coupon-form] input')?.value;
  const setRegion = (el, html) => {
    if (!el || el.shown === html) return;
    el.shown = html;
    const top = el.scrollTop, left = $('[data-rail="recs"]', el)?.scrollLeft || 0;
    el.innerHTML = html; el.scrollTop = top;
    const rail = $('[data-rail="recs"]', el); if (rail) rail.scrollLeft = left;
  };
  const list = `<ul class="lines">${P.lines.map(bagLine).join('')}</ul>`;
  if (openLayer.current?.id === 'bag') { // a closed drawer is drawn when it opens
    setRegion($('[data-bag-scroll]'), has ? bagStages(P) + bagBanner(P) + list + bagRecs(P) + bagCoupon(P) + bagTotals(P) : emptyBag());
    setRegion($('[data-bag-foot]'), has ? payRow(P) + checkoutLink() + trustRow() : '');
  }
  setRegion($('[data-cart-page]'), has ? `<div class="cart-main">${bagStages(P)}${bagBanner(P)}${list}${bagRecs(P)}</div><aside class="cart-side">${bagCoupon(P)}${bagTotals(P)}${payRow(P)}${checkoutLink()}${trustRow()}</aside>` : emptyBag());
  setRegion($('[data-order]'), has ? orderSummary(P) : '');
  $('[data-bag-foot]')?.toggleAttribute('hidden', !has);
  $$('[data-count]').forEach(el => { el.textContent = P.items; el.hidden = !P.items; });
  $$('[data-bag-count]').forEach(el => { el.textContent = P.items ? `(${plural(P.items, 'Item')})` : ''; });
  $$('[data-coupon-form] input').forEach(el => { if (!el.readOnly && typed && !el.value) el.value = typed; });
  const pay = $('[data-pay]');
  if (pay && !pay.dataset.busy) { pay.disabled = pricingState !== 'ready' || !has; pay.innerHTML = payLabel(P); }
  $$('[data-fill]').forEach(el => { const to = +el.dataset.fill; el.style.width = lastFill + '%'; requestAnimationFrame(() => requestAnimationFrame(() => { el.style.width = to + '%'; lastFill = to; })); });
  if (focusKey) { const scope = openLayer.current || document; $(`[data-key="${focusKey}"]:not(:disabled)`, scope)?.focus({ preventScroll: true }); }
  return P;
}
const say = msg => { const el = $('#live'); if (el) { el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 30); } };

function addToBag(slug, qty = 1) {
  const row = cart.find(i => i.slug === slug), before = row ? row.qty : 0;
  const next = Math.min(MAX_QTY, before + qty);
  if (next === before) return toast(`You can order up to ${MAX_QTY} of one fragrance.`);
  if (row) row.qty = next; else cart.push({ slug, qty: next });
  persist(); refreshBag(); ga4AddToCart(slug, next - before);
  say(`${bySlug(slug).name} added to your bag.`);
  if (openLayer.current?.id !== 'bag') openLayer('bag');
}
function changeQty(slug, step) {
  const row = cart.find(i => i.slug === slug);
  if (!row) return;
  if (step < 0) ga4RemoveFromCart(slug, 1); else if (row.qty < MAX_QTY) ga4AddToCart(slug, 1);
  row.qty = Math.min(MAX_QTY, row.qty + step);
  if (row.qty < 1) cart = cart.filter(i => i !== row);
  persist(); refreshBag();
}
function removeLine(slug) {
  const row = cart.find(i => i.slug === slug);
  if (!row) return;
  ga4RemoveFromCart(slug, row.qty); cart = cart.filter(i => i !== row);
  persist(); refreshBag(); say(`${bySlug(slug)?.name || 'Item'} removed.`);
  $('.bag [data-close]')?.focus({ preventScroll: true });
}

/* ---------- Coupons ---------- */
async function fetchCoupon(code) {
  const d = await getJSON('/public/coupons/validate?code=' + encodeURIComponent(code));
  return d && d.valid ? { code: d.code, info: { amount: d.discount, type: d.discountType || 'fixed', max: d.maxDiscount || 0, min: d.minCart || 0, eligible: d.eligible || [], excluded: d.excluded || [], comboMode: d.comboMode || 'outside_set' } } : null;
}
async function applyCoupon(raw) {
  const code = raw.trim().toUpperCase();
  couponOpen = true; couponError = '';
  if (!code) { couponError = 'Enter a coupon code.'; return refreshBag(); }
  couponBusy = true; refreshBag();
  try {
    const hit = await fetchCoupon(code);
    if (hit) { coupon = hit.code; couponInfo = hit.info; persist(); } else couponError = 'This code is not valid or has expired.';
  } catch { couponError = 'We could not check this code. Please try again.'; }
  couponBusy = false; refreshBag();
}
function removeCoupon() { coupon = ''; couponInfo = null; couponError = ''; persist(); refreshBag(); }

/* ---------- Checkout ---------- */
const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry'];
// Hidden from people; automated submissions tend to fill it in.
const honeypot = '<input class="sr-only" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"/>';
function formField(label, name, { required = false, area = false, options = null, cls = '', hint = '', ...attrs } = {}) {
  const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('') + (required ? ' required' : '');
  const control = options ? `<select id="${name}" name="${name}"${a}><option value="">Select</option>${options.map(o => `<option>${o}</option>`).join('')}</select>` : area ? `<textarea id="${name}" name="${name}" rows="4"${a}></textarea>` : `<input id="${name}" name="${name}"${a}/>`;
  return `<div class="field ${cls}"><label for="${name}">${label}${required ? '' : ' <small>Optional</small>'}</label>${control}${hint ? `<p class="field-hint">${hint}</p>` : ''}<p class="field-error" id="${name}-error" hidden></p></div>`;
}
const payLabel = P => pricingState === 'ready' ? `${icon.lock}Pay ${rupees(P.total)} Securely` : pricingState === 'error' ? 'Prices unavailable' : 'Loading prices';
function orderSummary(P) {
  return `<h2>Order Summary <small>(${plural(P.items, 'Item')})</small></h2><ul class="mini-lines">${P.lines.map(l => `<li>${picture(cover(l.product), '', { sizes: '64px', eager: true })}<div><h3>${esc(l.product.name)}</h3><p>50 ml <span aria-hidden="true">•</span> Qty ${l.qty}</p></div><span>${pricingState === 'ready' ? rupees(l.total) : priceText(l.product)}</span></li>`).join('')}</ul>${bagTotals(P)}${payRow(P)}<p class="fine">Inclusive of all taxes. ${link('/cart', 'Edit bag')}</p>`;
}
function checkoutPage() {
  const head = pageHead('Checkout', { crumbs: [{ href: '/cart', label: 'Bag' }, { label: 'Checkout' }] });
  if (!cart.length) return main(head + `<section class="section-tight"><div class="wrap">${emptyBag()}</div></section>`);
  return main(`${head}<section class="section-tight"><div class="wrap checkout">
    <aside class="order" data-order aria-label="Order summary"></aside>
    <form class="checkout-form" data-checkout novalidate>
      <fieldset><legend>Contact</legend>${formField('Full name', 'fullname', { required: true, autocomplete: 'name' })}<div class="field-row">${formField('Mobile number', 'mobile', { required: true, type: 'tel', inputmode: 'numeric', pattern: '[0-9]{10}', maxlength: 10, autocomplete: 'tel-national', hint: '10 digits, for delivery updates' })}${formField('Email', 'email', { required: true, type: 'email', autocomplete: 'email', hint: 'For your order confirmation' })}</div></fieldset>
      <fieldset><legend>Delivery Address</legend>${formField('Address', 'address1', { required: true, autocomplete: 'address-line1' })}<div class="field-row">${formField('Apartment, floor', 'address2', { autocomplete: 'address-line2' })}${formField('Landmark', 'landmark')}</div><div class="field-row field-row-3">${formField('PIN code', 'pin', { required: true, inputmode: 'numeric', pattern: '[0-9]{6}', maxlength: 6, autocomplete: 'postal-code' })}${formField('City', 'city', { required: true, autocomplete: 'address-level2' })}${formField('State', 'state', { required: true, options: STATES, autocomplete: 'address-level1' })}</div><p class="fine">We currently deliver within India only.</p></fieldset>
      <fieldset><legend>Payment</legend><div class="pay-option on">${icon.lock}<div><strong>Pay Online</strong><span>UPI, cards and net banking through Razorpay</span></div>${icon.check}</div><div class="pay-option off" aria-disabled="true">${icon.bag}<div><strong>Cash on Delivery</strong><span>Currently unavailable</span></div></div></fieldset>
      <p class="form-status" role="alert" data-status></p>
      <button class="btn btn-checkout" data-pay disabled>Loading prices</button>${trustRow()}
    </form></div></section>`, 'checkout-page');
}
const FIELD_HELP = { fullname: 'Enter your full name.', mobile: 'Enter a 10-digit mobile number.', email: 'Enter a valid email address.', address1: 'Enter your delivery address.', pin: 'Enter a 6-digit PIN code.', city: 'Enter your city.', state: 'Select your state.', name: 'Enter your name.', subject: 'Enter a subject.', message: 'Enter your message.', 'rev-name': 'Enter your name.', 'rev-text': 'Enter your review.' };
function checkField(input) {
  const ok = (!input.required || input.value.trim()) && input.checkValidity();
  const err = document.getElementById(input.id + '-error');
  input.setAttribute('aria-invalid', String(!ok));
  if (err) { err.hidden = ok; err.textContent = ok ? '' : FIELD_HELP[input.name] || 'Check this field.'; if (ok) input.removeAttribute('aria-describedby'); else input.setAttribute('aria-describedby', err.id); }
  return ok;
}
function validForm(form) {
  const bad = $$('input,select,textarea', form).filter(i => !checkField(i));
  bad[0]?.focus();
  return !bad.length;
}
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = ok; s.onerror = fail; document.head.appendChild(s); });
}
async function startPayment(form) {
  const button = $('[data-pay]'), status = $('[data-status]');
  if (button.dataset.busy) return;
  const fail = msg => { status.textContent = msg; delete button.dataset.busy; refreshBag(); };
  status.textContent = '';
  if (!validForm(form)) { status.textContent = 'Please check the highlighted fields.'; return; }
  const P = priceCart();
  if (pricingState !== 'ready' || !P.lines.length) return fail('Current prices are unavailable. Please try again.');
  button.dataset.busy = '1'; button.disabled = true; button.textContent = 'Processing';
  const fd = new FormData(form), v = k => String(fd.get(k) || '').trim();
  const customer = { name: v('fullname'), email: v('email'), mobile: v('mobile'), address1: v('address1'), address2: v('address2'), landmark: v('landmark'), city: v('city'), pin: v('pin'), state: v('state') };
  ga4AddShippingInfo('Standard Free Shipping'); ga4AddPaymentInfo('Razorpay Online');
  try {
    const res = await fetch(TSR_API + '/payments/create-order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: P.lines.map(l => ({ slug: l.slug, qty: l.qty })), coupon: P.couponSaving ? coupon : '', customer, paymentMethod: 'prepaid', expectedTotal: P.total }) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409) await sync(true);
    if (!res.ok) return fail(data.error || 'We could not place your order. Please try again.');
    // The server decides the amount. Never open payment for a figure the customer has not seen.
    if (data.amount !== P.total) { await sync(true); return fail('Prices were updated. Please review the new total before paying.'); }
    await loadRazorpay();
    new window.Razorpay({
      key: data.keyId, amount: data.amount, currency: data.currency, order_id: data.orderId, name: 'The Sixth Ritu', description: 'Luxury Fragrances', image: '/logo.png',
      prefill: { name: customer.name, email: customer.email, contact: customer.mobile }, theme: { color: '#33241a' },
      modal: { ondismiss: () => fail('Payment was not completed. Your bag is saved.') },
      handler: async response => {
        try {
          const check = await fetch(TSR_API + '/payments/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(response) }).then(r => r.json());
          if (!check.verified) return fail('We could not verify this payment. Please contact us before paying again.');
          ga4Purchase(check.orderNumber, data.amount, 'prepaid');
          cart = []; coupon = ''; couponInfo = null; persist();
          location.href = '/order-confirmed?order=' + encodeURIComponent(check.orderNumber) + '&method=prepaid';
        } catch { fail('We could not verify this payment. Please contact us before paying again.'); }
      }
    }).open();
  } catch { fail('We could not reach the payment service. Please try again.'); }
}
function orderConfirmedPage() {
  const order = (new URLSearchParams(location.search).get('order') || '').replace(/[^\w-]/g, '').slice(0, 40);
  return main(`<section class="section"><div class="wrap confirm"><span class="confirm-mark">${icon.check}</span><h1>Thank You</h1><p>Your payment has been received and your fragrance journey with The Sixth Ritu begins here. We are preparing your order with care.</p>${order ? `<p class="confirm-order"><span>Order number</span><strong>${order}</strong></p>` : ''}<p class="fine">A confirmation is on its way to your email. For any queries, please ${link('/contact', 'contact us')}.</p>${link('/shop', 'Continue Shopping', 'btn')}</div></section>`);
}

/* ---------- Brand and support pages ---------- */
function aboutPage(){const cms=cmsPages.about||{};const heroTitle=cms.heroTitle||'Why We Began';const heroIntro=cms.heroIntro||'As we researched fragrances and the brands people admire, our curiosity brought us closer to home. We wanted to understand Indian perfumery, and the place an Indian brand could hold in modern luxury.';const identityHeading=cms.identityHeading||'Indian at Heart.<br/>Individual in Expression.';const identityBody=cms.identityBody||'';const luxuryHeading=cms.luxuryHeading||'Our Idea of Luxury';const foundersNote=cms.foundersNote||'';return `<main id="main" class="about-v5">${pageHead(heroTitle,{kicker:'Our Story',copy:heroIntro,crumbs:[{label:'Our Story'}]})}<section class="about-section about-split"><div class="wrap about-split-grid"><div class="about-split-text"><p class="kicker">Our Identity</p><h2>${identityHeading}</h2><p>For us, an Indian identity is not something to hide behind an unfamiliar name or a borrowed sense of prestige. It is something to express with confidence.</p><p>India is where our story begins. It is not the only reason to choose us. We want The Sixth Ritu to feel connected to India while leaving room for a contemporary, personal idea of luxury, not limited to one image, one occasion or one kind of person.</p><p>Our world draws on the things around us: the anticipation of rain, the brightness of a new morning, the warmth of an evening that passes too quickly. These become personal when someone makes a fragrance their own. A scent may remind one person of home, and another of a fresh beginning. Our role is to offer an expression. Yours is to decide what it means.</p></div><div class="about-split-img"><img src="/story-distillery.webp" alt="The Sixth Ritu" loading="lazy" decoding="async" width="1200" height="1600"/></div></div></section><section class="about-section about-ritu"><div class="wrap"><p class="kicker">The Name</p><h2>Why The Sixth Ritu?</h2><p class="about-ritu-intro">Ritu is the Indian word for season. A season changes more than the landscape. It changes our pace, our surroundings and sometimes the way we see ourselves.</p><div class="about-seasons-visual"><div class="about-season-list"><span>Vasanta<small>Spring</small></span><span>Grishma<small>Summer</small></span><span>Varsha<small>Monsoon</small></span><span>Sharad<small>Autumn</small></span><span>Hemanta<small>Pre-Winter</small></span><span>Shishira<small>Winter</small></span></div><div class="about-sixth"><span>The Sixth Ritu</span><p>A personal season, shaped by mood, memory and individuality rather than a date on the calendar.</p></div></div><p class="about-ritu-close">The Sixth Ritu is not about becoming someone else. It is about finding a fragrance that belongs to the way you feel.</p></div></section><section class="about-section about-luxury"><div class="wrap about-split-grid about-split-reverse"><div class="about-split-img"><img src="/hero-roses.webp" alt="Luxury craftsmanship" loading="lazy" decoding="async" width="1717" height="916"/></div><div class="about-split-text"><p class="kicker">Our Philosophy</p><h2>Our Idea of Luxury</h2><p>We believe luxury should feel considered, not complicated.</p><p>It lives in the details, without needing to announce itself: a visual identity that feels coherent, a bottle you enjoy reaching for, a wooden cap engraved with our lotus, and a fragrance that becomes part of getting ready, stepping out, or taking a moment for yourself.</p><p>Everything we make is made with love and care, from the first idea to the last detail. That is what we want you to feel when you hold a bottle for the first time.</p><p class="about-luxury-accent">The most meaningful fragrance is not necessarily the one everyone recognises. It is the one you return to because it feels right on you, until it quietly becomes yours.</p></div></div></section><section class="about-section about-collection"><div class="wrap"><div class="about-collection-head"><p class="kicker">The Collection</p><h2>Our First Collection</h2><p>One fragrance does not have to express everything about a person. You may love something fresh and luminous, then be drawn to something deeper and warmer. Your choice can change with the occasion, your mood, or simply your curiosity.</p><p>We are beginning with six Extrait de Parfum fragrances, and the collection will grow as our story does. Each one is a different starting point. You may find a signature to wear every day, or different scents for different moments.</p><p class="about-luxury-accent">The pleasure is in discovering what speaks to you.</p></div>${productGrid(products,'all')}</div></section><section class="about-section about-founders"><div class="wrap"><div class="about-founders-card"><p class="kicker">A Note from the Founders</p><h2>Beginning a New Story</h2><p>We began with curiosity and a belief that an Indian fragrance brand could earn its place through its own identity.</p><p>We researched, explored and asked ourselves what we would want as customers. What would make us stop and discover a new name? What would make that first impression meaningful? And what would make us come back?</p><p>The Sixth Ritu is our answer.</p><p>We are not presenting a centuries-old family story. We are beginning a new one, with respect for where we come from and ambition for what we can create. We want you to choose our fragrances because you enjoy wearing them, and because they were made with love. We want you to see our Indian identity as a source of confidence, not a limitation.</p><p class="about-luxury-accent">That is the future we are working toward, one customer and one experience at a time.</p><div class="about-signature"><p class="about-sig-name">Mr. &amp; Mrs. Gandhi.</p><p class="about-sig-title">Founders, The Sixth Ritu</p></div></div></div></section></main>`}
function rituPage() {
  return main(`${pageHead('The Sixth Ritu', { kicker: 'Our Philosophy', copy: 'The Sixth Ritu is not a date on a calendar. It is rain after a storm, the warmth of a ritual, flowers resting on silk, or the memory of someone after they have gone.', crumbs: [{ label: 'The Sixth Ritu' }] })}
  <section class="section-tight"><div class="wrap story"><div class="story-image story-wide"><img src="/hero-roses.webp" srcset="/hero-roses-mobile.webp 768w, /hero-roses.webp 1717w" sizes="(max-width: 900px) 100vw, 620px" alt="Rose petals and copper vessels" width="1717" height="916"/></div><div class="story-copy"><h2>Made to Be Worn. Created to Be Remembered.</h2><p>Every fragrance begins with a feeling. We translate that feeling through scent, bringing together expressive perfume ingredients and a modern approach to luxury. Each creation is designed to unfold gradually on the skin, revealing its character over time.</p><p class="accent">Like a season becoming a memory.</p></div></div></section>
  <section class="section tone"><div class="wrap">${sectionHead('The Inspiration', 'Six Seasons, and One More')}<div class="season-row">${SEASONS.map(([n, en]) => `<div><strong>${n}</strong><span>${en}</span></div>`).join('')}</div></div></section>
  <section class="section"><div class="wrap">${sectionHead('The Collection', 'Find Your Ritu', link('/shop', `Shop All${icon.arrow}`, 'text-link'))}${productGrid(products, 'all')}</div></section>`);
}
function contactPage() {
  return main(`${pageHead('Contact Us', { copy: 'For enquiries, collection information or a note for our team.', crumbs: [{ label: 'Contact' }] })}
  <section class="section-tight"><div class="wrap contact"><div class="contact-list">${[[icon.whatsapp, 'WhatsApp', '+91 91578 06069', waUrl('Hello The Sixth Ritu, I would like to know more about your fragrances.')], [icon.mail, 'Email', 'thesixthritu@gmail.com', 'mailto:thesixthritu@gmail.com'], [icon.instagram, 'Instagram', '@thesixthritu', INSTAGRAM]].map(([i, t, d, h]) => `<a href="${h}"${h.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${i}<span><strong>${t}</strong>${d}</span></a>`).join('')}</div>
  <form class="contact-form" data-contact novalidate><div class="field-row">${formField('Name', 'name', { required: true, autocomplete: 'name' })}${formField('Email', 'email', { required: true, type: 'email', autocomplete: 'email' })}</div><div class="field-row">${formField('Phone', 'phone', { type: 'tel', autocomplete: 'tel' })}${formField('Subject', 'subject', { required: true })}</div>${formField('Message', 'message', { required: true, area: true })}${honeypot}<p class="form-status" role="status" data-status></p><button class="btn">Send Message</button></form></div></section>`);
}
const searchPage = () => main(`${pageHead('Search')}<section class="section-tight"><div class="wrap"><label class="search-box">${icon.search}<input type="search" data-search placeholder="Name, note or mood" aria-label="Search the collection" autofocus/></label><div data-results>${productGrid(products, 'search')}</div></div></section>`);
function searchResults(q) {
  const term = q.trim().toLowerCase();
  const hits = products.filter(p => [p.name, p.mood, p.notes, p.character, ...(p.topNotes || []), ...(p.heartNotes || []), ...(p.baseNotes || [])].join(' ').toLowerCase().includes(term));
  return hits.length ? productGrid(hits, 'search') : emptyState('No fragrances found', 'Try a note such as rose, saffron or vanilla.', 'View All Fragrances', '/shop');
}
const wishlistBody = () => { const saved = wishes.map(bySlug).filter(Boolean); return saved.length ? productGrid(saved, 'wishlist') : emptyState('Your wishlist is waiting', 'Keep the fragrances that speak to you close.', 'Explore the Collection', '/shop'); };
const wishlistPage = () => main(`${pageHead('Wishlist', { crumbs: [{ label: 'Wishlist' }] })}<section class="section-tight"><div class="wrap" data-wishlist-page>${wishlistBody()}</div></section>`);
const cartPage = () => main(`${pageHead('Your Shopping Bag', { crumbs: [{ label: 'Bag' }] })}<section class="section-tight"><div class="wrap cart-page" data-cart-page></div></section>`);
const messagePage = (title, copy, extra = '') => main(`${pageHead(title, { crumbs: [{ label: title }] })}<section class="section-tight"><div class="wrap prose"><p>${copy}</p>${extra}</div></section>`);
const helpLinks = () => `<div class="hero-actions"><a class="btn" href="${waUrl('Hello The Sixth Ritu, I need help with my order.')}" target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>${link('/contact', 'Contact Us', 'text-link')}</div>`;
function policyPage(slug) {
  const p = policies[slug];
  return p ? main(`${pageHead(p.title, { crumbs: [{ label: p.title }] })}<section class="section-tight"><div class="wrap prose">${p.content}</div></section>`) : notFound();
}
const faqPage = () => main(`${pageHead('Frequently Asked Questions', { crumbs: [{ label: 'FAQs' }] })}<section class="section-tight"><div class="wrap faq">${faqGroups.map((g, i) => `<section><h2>${g.title}</h2>${accordion(g.items, i === 0 ? 0 : -1)}</section>`).join('')}</div></section>`);
function guidePage() {
  return main(`${pageHead('Fragrance Guide', { copy: 'Everything you need to understand, choose, and wear fine perfume.', crumbs: [{ label: 'Fragrance Guide' }] })}<section class="section-tight"><div class="wrap prose">${guideSections.map(s => `<h2>${s.h}</h2>${s.body}`).join('')}</div></section>
  <section class="section tone"><div class="wrap">${sectionHead('The Collection', 'At a Glance')}<div class="table-scroll" tabindex="0" role="region" aria-label="Fragrance comparison"><table><thead><tr><th>Fragrance</th><th>Character</th><th>Made for</th><th>Key notes</th><th>Mood</th></tr></thead><tbody>${products.map(p => `<tr><th scope="row">${link('/product/' + p.slug, esc(p.name))}</th><td>${field(p, 'character')}</td><td>${genderLabel(p)}</td><td>${field(p, 'notes')}</td><td>${field(p, 'mood')}</td></tr>`).join('')}</tbody></table></div></div></section>`);
}
const journalPage = () => main(`${pageHead('The Fragrance Journal', { copy: 'Explorations in fragrance, ritual, and the art of remembering.', crumbs: [{ label: 'Journal' }] })}<section class="section-tight"><div class="wrap"><div class="journal-grid">${journalArticles.map(journalCard).join('')}</div></div></section>`);
function articlePage(a) {
  if (!a) return notFound();
  return main(`${pageHead(esc(a.title), { copy: esc(a.intro), crumbs: [{ href: '/journal', label: 'Journal' }, { label: esc(a.tag) }] })}<article class="section-tight"><div class="wrap prose"><img class="article-image" src="${encodeURI(a.hero)}" alt="" width="1944" height="809"/>${a.body.map(b => `<h2>${b.h}</h2><p>${b.p}</p>`).join('')}<p>${link('/journal', `Back to Journal`, 'text-link')}</p></div></article><section class="section tone"><div class="wrap">${sectionHead('Explore', 'Our Fragrances')}${productGrid(products.slice(0, 3), 'related')}</div></section>`);
}
const notFound = () => main(`<section class="section"><div class="wrap">${emptyState('This page has passed into memory', 'The page you are looking for is not here.', 'Return Home', '/').replace(/h2/g, 'h1')}</div></section>`);

function currentPage() {
  const last = route.split('/').pop();
  if (route.startsWith('/product/')) return productPage(bySlug(last));
  if (route.startsWith('/journal/')) return articlePage(journalArticles.find(a => a.slug === last));
  const policy = { '/shipping': 'shipping', '/returns': 'refund', '/refund': 'refund', '/privacy': 'privacy', '/terms': 'terms' }[route];
  if (policy) return policyPage(policy);
  const pages = { '/': homePage, '/shop': shopPage, '/build-your-set': shopPage, '/collection': collectionPage, '/about': aboutPage, '/the-sixth-ritu': rituPage, '/contact': contactPage, '/search': searchPage, '/wishlist': wishlistPage, '/cart': cartPage, '/checkout': checkoutPage, '/order-confirmed': orderConfirmedPage, '/faq': faqPage, '/fragrance-guide': guidePage, '/journal': journalPage,
    '/account': () => messagePage('Your Account', 'Online accounts are not open yet. For help with an order, message us with your order number.', helpLinks()),
    '/account/orders': () => messagePage('Your Orders', 'Online order history is not open yet. For help with an order, message us with your order number.', helpLinks()),
    '/track-order': () => messagePage('Track Your Order', 'Online tracking is not open yet. Message us with your order number and we will share the latest status.', helpLinks()) };
  return (pages[route] || notFound)();
}

/* ---------- Layers: menu, bag, quick view ---------- */
function openLayer(id) {
  const el = document.getElementById(id);
  if (!el || openLayer.current === el) return;
  const from = openLayer.current ? openLayer.from : document.activeElement;
  if (openLayer.current) closeLayer(false);
  welcomeGift.stop();
  openLayer.current = el; openLayer.from = from;
  if (id === 'bag') refreshBag();
  document.documentElement.style.setProperty('--gutter', innerWidth - document.documentElement.clientWidth + 'px');
  document.documentElement.classList.add('locked');
  el.inert = false; el.classList.add('open'); $('.backdrop').classList.add('open');
  $$(`[aria-controls="${id}"][aria-expanded]`).forEach(b => b.setAttribute('aria-expanded', 'true'));
  $('[data-close]', el)?.focus({ preventScroll: true });
  if (id === 'bag') ga4ViewCart();
}
function closeLayer(restore = true) {
  const el = openLayer.current;
  if (!el) return;
  openLayer.current = null;
  el.classList.remove('open'); el.inert = true; $('.backdrop').classList.remove('open');
  document.documentElement.classList.remove('locked');
  $$(`[aria-controls="${el.id}"][aria-expanded]`).forEach(b => b.setAttribute('aria-expanded', 'false'));
  if (restore && openLayer.from?.isConnected) openLayer.from.focus({ preventScroll: true });
  if (el.id === 'welcome') welcomeGift.rest(); else welcomeGift.start();
}
function trapFocus(e, el) {
  const items = $$('a[href],button:not(:disabled),input:not(:disabled),select,textarea,summary,[tabindex="0"]', el).filter(x => x.offsetParent && x.tabIndex >= 0);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!el.contains(document.activeElement) || (e.shiftKey ? document.activeElement === first : document.activeElement === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
}
function quickView(slug) {
  const p = bySlug(slug);
  $('#quick').innerHTML = `<button class="icon-btn" data-close aria-label="Close">${icon.close}</button><div class="quick-image">${picture(cover(p), p.name, { sizes: '(max-width: 700px) 60vw, 360px', eager: true })}${offBadge(p)}</div><div class="quick-copy"><p class="kicker">${esc(p.character)}</p><h2>${esc(p.name)}</h2><p class="buy-price">${priceTag(p)}<span>50 ml, all taxes included</span></p><p>${esc(p.description)}</p>${addButton(p)}${link('/product/' + slug, 'View Full Details', 'text-link')}</div>`;
  openLayer('quick');
}
let toastTimer;
function toast(msg) { const el = $('.toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3000); }

/* ---------- WhatsApp ---------- */
function whatsappWidget() {
  const topics = [['Help me choose a fragrance', 'Can you help me choose a fragrance?'], ['Order and delivery', 'I need help with my order.'], ['Something else', 'I have a question.']];
  return `<div class="wa" data-wa><div class="wa-card" id="wa-card" hidden><p><strong>How can we help?</strong>We reply on WhatsApp.</p>${topics.map(([l, m]) => `<a href="${waUrl('Hello The Sixth Ritu! ' + m)}" target="_blank" rel="noopener noreferrer">${l}${icon.chevron}</a>`).join('')}</div><button class="wa-btn" data-wa-toggle aria-expanded="false" aria-controls="wa-card" aria-label="Chat on WhatsApp">${icon.whatsapp}</button></div>`;
}

/* ---------- Welcome gift ----------
   One controller and one timer. The visitor sees the gift once; showing or closing it rests it for the session and 24 hours, a saved form for good.
   The intro itself is a small script in index.html, so it is on screen before this file has loaded. */
const welcomeGift = {
  timer: 0,
  wait: 2500,
  resting() {
    try { const v = localStorage.getItem('tsr-welcome'); return !!sessionStorage.getItem('tsr-popup-seen') || v === 'done' || +v > Date.now(); }
    catch { return true; } // without storage it could not be remembered, so it is not shown
  },
  rest(forGood) {
    try {
      sessionStorage.setItem('tsr-popup-seen', '1');
      if (forGood) localStorage.setItem('tsr-welcome', 'done');
      else if (localStorage.getItem('tsr-welcome') !== 'done') localStorage.setItem('tsr-welcome', Date.now() + 864e5);
    } catch {}
  },
  stop() { clearTimeout(this.timer); },
  start() {
    this.stop();
    if (!['/checkout', '/order-confirmed', '/cart'].includes(route) && !this.resting()) this.timer = setTimeout(() => this.open(), this.wait);
  },
  open() {
    if (this.resting()) return;
    if (openLayer.current || document.hidden || document.activeElement?.matches('input,select,textarea')) return this.start();
    this.rest();
    welcomePopup();
  }
};
function welcomePopup() {
  const c = (cmsPopup && cmsPopup.content) || {}, code = c.couponCode || 'TSR200';
  const el = $('#welcome');
  el.innerHTML = `<button class="icon-btn" data-close aria-label="Close">${icon.close}</button><div class="welcome-image"><img src="/welcome-vertical.webp" alt="" width="1200" height="1600"/></div><div class="welcome-copy">${logo()}<div data-welcome-step><p class="kicker">${c.kicker || 'A Welcome Gift'}</p><h2>${c.title || 'Welcome to The Sixth Ritu'}</h2><p>${c.subtitle || 'Join our world of Indian luxury fragrance and receive a welcome gift.'}</p>
    <form data-welcome>${formField('Your name', 'popup-name', { required: true, autocomplete: 'given-name' })}${formField('Mobile number', 'popup-mobile', { required: true, type: 'tel', inputmode: 'numeric', pattern: '[0-9]{10}', maxlength: 10, autocomplete: 'tel-national' })}${formField('Date of birth', 'popup-dob', { type: 'date', autocomplete: 'bday' })}<label class="consent"><input type="checkbox" name="popup-consent" required/><span>I agree to receive communications from The Sixth Ritu</span></label><button class="btn">Reveal My Gift</button></form></div></div>`;
  el.dataset.code = code; el.dataset.offer = c.discount || '';
  openLayer('welcome');
}
FIELD_HELP['popup-name'] = 'Enter your name.'; FIELD_HELP['popup-mobile'] = 'Enter a 10-digit mobile number.'; FIELD_HELP['popup-consent'] = '';
function revealGift(form) {
  if (!validForm(form)) return;
  const v = k => form.elements[k].value.trim(), box = $('#welcome');
  ga4GenerateLead('welcome_popup');
  fetch(TSR_API + '/public/leads', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v('popup-name'), phone: v('popup-mobile'), dob: v('popup-dob'), source: 'popup', consent: true }) }).then(r => r.ok && welcomeGift.rest(true)).catch(() => {});
  $('[data-welcome-step]', box).innerHTML = `<p class="kicker">Your Welcome Gift</p><h2 class="gift-code">${esc(box.dataset.code)}</h2><p>${esc(box.dataset.offer || publicCoupons.find(x => x.code === box.dataset.code)?.description || '')}</p><button class="btn" data-gift-apply>Apply and Start Shopping</button>`;
  $('[data-gift-apply]', box).focus();
}

/* ---------- Instagram: the feed only takes space once it has really loaded ---------- */
function setupInstagram() {
  const slot = $('[data-feed]');
  if (!slot || !('IntersectionObserver' in window)) return;
  new IntersectionObserver((entries, io) => {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    const widget = document.createElement('div');
    widget.className = 'elfsight-app-6c68116f-fc57-4d1f-97b6-59eb9b554f10';
    slot.append(widget);
    // The widget draws inside a shadow root. Reveal it only once real posts have loaded; until then the follow card stands alone.
    const loaded = () => [widget, ...$$('*', widget)].some(el => [el, el.shadowRoot].some(root => root && $$('img', root).filter(i => i.naturalWidth > 100).length > 1));
    let tries = 0;
    const timer = setInterval(() => { if (loaded()) { clearInterval(timer); $('#instagram').classList.add('live'); } else if (++tries > 200) clearInterval(timer); }, 300);
    const s = document.createElement('script');
    s.src = 'https://elfsightcdn.com/platform.js'; s.async = true; s.onerror = () => clearInterval(timer);
    document.head.append(s);
  }, { rootMargin: '900px' }).observe($('#instagram'));
}

/* ---------- Events ---------- */
const railOf = name => $$(`[data-rail="${name}"]`).find(r => r.offsetParent);
const moveRail = (name, dir) => { const r = railOf(name); if (r) r.scrollBy({ left: dir * Math.max(160, r.clientWidth * .8), behavior: reducedMotion ? 'auto' : 'smooth' }); };
let pdpQty = 1;
const clicks = {
  open: (el, v) => openLayer(v), close: () => closeLayer(), retry: () => sync(true),
  add: (el, v) => addToBag(v, 'useQty' in el.dataset ? pdpQty : 1),
  qty: (el, v) => changeQty(v, +el.dataset.step), remove: (el, v) => removeLine(v), quick: (el, v) => quickView(v),
  coupon: (el, v) => applyCoupon(v), couponRemove: () => removeCoupon(),
  railPrev: (el, v) => moveRail(v, -1), railNext: (el, v) => moveRail(v, 1),
  select: (el, v) => ga4SelectItem(bySlug(v), route === '/shop' ? 'Shop' : route === '/collection' ? 'Collection' : 'Homepage'),
  wish(el, slug) {
    const on = !wishes.includes(slug);
    wishes = on ? [...wishes, slug] : wishes.filter(x => x !== slug); persist();
    $$(`[data-wish="${slug}"]`).forEach(b => { b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); const t = $('span', b); if (t) t.textContent = on ? 'Saved to Wishlist' : 'Add to Wishlist'; });
    const page = $('[data-wishlist-page]'); if (page) page.innerHTML = wishlistBody();
    toast(on ? 'Saved to your wishlist.' : 'Removed from your wishlist.');
  },
  pdpQty(el, d) { pdpQty = Math.max(1, Math.min(MAX_QTY, pdpQty + +d)); $('[data-pdp-qty-slot]').innerHTML = qtyControl(pdpQty, x => `data-pdp-qty="${x}"`); $(`[data-pdp-qty="${d}"]:not(:disabled)`)?.focus(); },
  shot(el, i) { const t = $('[data-gallery]'); t.scrollTo({ left: i * t.clientWidth, behavior: reducedMotion ? 'auto' : 'smooth' }); },
  shotStep(el, d) { const t = $('[data-gallery]'), n = t.children.length; clicks.shot(el, (Math.round(t.scrollLeft / t.clientWidth) + +d + n) % n); },
  season(el, i) { $$('[data-season]').forEach((b, n) => b.setAttribute('aria-pressed', n === +i)); $('#season-view').innerHTML = seasonCard(bySlug(SEASONS[i][3]) || products[0]); },
  filter(el, g) { shopFilter = g; $$('[data-filter]').forEach(b => b.setAttribute('aria-pressed', b === el)); renderShop(); },
  share() { if (navigator.share) navigator.share({ title: document.title, url: location.href }).catch(() => {}); else navigator.clipboard?.writeText(location.href).then(() => toast('Link copied.'), () => {}); },
  reviewToggle(el) { const f = $('[data-review-form]'); f.hidden = !f.hidden; el.setAttribute('aria-expanded', !f.hidden); el.textContent = f.hidden ? 'Write a Review' : 'Cancel'; },
  star(el, v) { $$('[data-star]').forEach(b => b.classList.toggle('on', +b.dataset.star <= +v)); },
  waToggle(el) { const c = $('#wa-card'); c.hidden = !c.hidden; el.setAttribute('aria-expanded', !c.hidden); },
  giftApply() { const code = $('#welcome').dataset.code; closeLayer(); applyCoupon(code).then(() => toast(couponInfo ? `${code} is saved to your bag.` : 'This code is no longer available.')); }
};
const renderShop = () => { const g = $('[data-grid="shop"]'), list = shopList(); if (g) { g.outerHTML = productGrid(list, 'shop'); $('[data-result]').textContent = plural(list.length, 'fragrance'); } };

document.addEventListener('click', e => {
  if (e.target.classList?.contains('backdrop')) return closeLayer();
  if (!e.target.closest('[data-wa]')) { const c = $('#wa-card'); if (c && !c.hidden) clicks.waToggle($('[data-wa-toggle]')); }
  const el = e.target.closest(Object.keys(clicks).map(k => `[data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]`).join(','));
  if (!el || el.disabled) return;
  const key = Object.keys(clicks).find(k => k in el.dataset);
  clicks[key](el, el.dataset[key]);
});
// Shared by the contact, newsletter and review forms. `done` runs only after the server confirms the record is stored.
const FORM_FAILED = 'We could not send this just now. Please email thesixthritu@gmail.com or message us on WhatsApp.';
async function sendForm(form, path, data, done, failed) {
  const button = $('button:not([type=button])', form);
  if (button.disabled) return;
  button.disabled = true;
  try {
    const res = await fetch(TSR_API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, website: form.elements.website?.value || '' }) });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) { form.reset(); done(); } else failed([400, 429].includes(res.status) && body.error || FORM_FAILED);
  } catch { failed(FORM_FAILED); }
  button.disabled = false;
}
document.addEventListener('submit', e => {
  const f = e.target;
  e.preventDefault();
  if (f.matches('[data-coupon-form]')) applyCoupon(f.elements.code.value);
  else if (f.matches('[data-checkout]')) startPayment(f);
  else if (f.matches('[data-welcome]')) revealGift(f);
  else if (f.matches('[data-newsletter]')) sendForm(f, '/public/newsletter', { email: f.elements.email.value }, () => { ga4GenerateLead('newsletter'); toast('Thank you for joining the season.'); }, toast);
  else if (f.matches('[data-contact]')) {
    const status = $('[data-status]', f), v = n => f.elements[n].value.trim();
    if (!validForm(f)) { status.textContent = 'Please check the highlighted fields.'; return; }
    status.textContent = '';
    sendForm(f, '/public/contact', { name: v('name'), email: v('email'), phone: v('phone'), subject: v('subject'), message: v('message') }, () => { ga4GenerateLead('contact_form'); status.textContent = 'Thank you. Your message has been received.'; }, m => { status.textContent = m; });
  }
  else if (f.matches('[data-review-form]')) {
    const status = $('[data-status]', f), rating = $$('.star-input .on', f).length;
    if (!validForm(f)) return;
    if (!rating) { status.textContent = 'Please choose a star rating.'; return; }
    status.textContent = '';
    sendForm(f, '/public/reviews', { product: f.dataset.reviewForm, name: f.elements['rev-name'].value.trim(), text: f.elements['rev-text'].value.trim(), order: f.elements['rev-order'].value.trim(), rating }, () => { $$('.star-input .on', f).forEach(b => b.classList.toggle('on', false)); clicks.reviewToggle($('[data-review-toggle]')); toast('Thank you. Your review will appear once our team has approved it.'); }, m => { status.textContent = m; });
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (['mobile', 'pin', 'popup-mobile'].includes(t.name)) t.value = t.value.replace(/\D/g, '');
  if (t.getAttribute('aria-invalid') === 'true') checkField(t);
  if (t.matches('[data-search]')) { $('[data-results]').innerHTML = searchResults(t.value); clearTimeout(t._ga); t._ga = setTimeout(() => ga4Search(t.value.trim()), 800); }
  if (t.closest('[data-coupon-form]') && couponError) { couponError = ''; $$('.coupon-note.bad').forEach(n => n.remove()); }
});
document.addEventListener('change', e => { if (e.target.matches('[data-sort]')) { shopSort = e.target.value; renderShop(); } });
document.addEventListener('focusout', e => { if (e.target.closest?.('[data-checkout]') && e.target.value) checkField(e.target); });
document.addEventListener('toggle', e => { if (e.target.matches?.('.coupon') && e.target.offsetParent) couponOpen = e.target.open; }, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (openLayer.current) closeLayer(); else if ($('#wa-card') && !$('#wa-card').hidden) clicks.waToggle($('[data-wa-toggle]')); }
  if (e.key === 'Tab' && openLayer.current) trapFocus(e, openLayer.current);
});
addEventListener('storage', e => { if (e.key === 'tsr-cart') { cart = readStore('tsr-cart', []); refreshBag(); } });
addEventListener('pageshow', e => { if (e.persisted) { cart = readStore('tsr-cart', []); refreshBag(); } });

/* ---------- Page behaviour ---------- */
function setupPage() {
  const track = $('[data-gallery]');
  if (track) track.addEventListener('scroll', () => { const i = Math.round(track.scrollLeft / track.clientWidth); $$('[data-shot]').forEach((b, n) => b.setAttribute('aria-current', n === i)); }, { passive: true });
  const row = $('[data-buy-row]'), bar = $('[data-buy-bar]');
  if (row && bar) new IntersectionObserver(([e]) => { const show = !e.isIntersecting; bar.classList.toggle('show', show); bar.inert = !show; }).observe(row);
  if ('IntersectionObserver' in window) {
    const foot = $('.footer');
    if (foot) new IntersectionObserver(([e]) => document.body.classList.toggle('at-footer', e.isIntersecting)).observe(foot);
    if (!reducedMotion) {
      const io = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('pre'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
      $$('.section-head,.grid-products,.story,.craft,.seasons,.look,.insta-card').filter(el => el.getBoundingClientRect().top > innerHeight).forEach(el => { el.classList.add('pre'); io.observe(el); });
    }
  }
  // Large background pictures are fetched shortly before they scroll into view.
  const bg = 'IntersectionObserver' in window && new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('bg-in'); bg.unobserve(e.target); } }), { rootMargin: '1000px' });
  $$('[data-bg]:not(.bg-in)').forEach(el => bg ? bg.observe(el) : el.classList.add('bg-in'));
  const video = $('.hero video');
  if (video && !reducedMotion && !navigator.connection?.saveData) setTimeout(() => {
    video.addEventListener('playing', () => video.classList.add('on'), { once: true });
    // The film loads and plays only while the hero is on screen, so scrolling the page never pays for it.
    const play = on => { if (!on) return video.pause(); if (!video.src) video.src = matchMedia(PHONE).matches ? '/media/hero-phone.mp4' : '/media/hero-1080.mp4'; video.play().catch(() => {}); };
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => play(e.isIntersecting)).observe(video); else play(true);
  }, matchMedia('(max-width: 900px)').matches ? 8000 : 2500);
  setupInstagram();
}

/* ---------- Live catalogue ---------- */
async function getJSON(path) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  try { const r = await fetch(TSR_API + path, { signal: ctl.signal }); if (!r.ok) throw new Error(path + ' ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}
function applyCatalogue(rows) {
  const look = () => JSON.stringify(products.map(p => [p.slug, !!p.soldOut, p.gallery]));
  const before = look();
  rows.forEach(r => {
    let image = r.image || '';
    if (image.startsWith('/products/')) image = image.replace(/\.png$/, '.webp');
    const next = { slug: r.slug, name: r.name, notes: r.notes || '', subtitle: r.subtitle || '', description: r.description || '', mood: r.mood || '', character: r.character || '', gender: r.gender || '', image, paise: r.price, price: r.price / 100, wasPaise: r.original_price || 0, soldOut: r.in_stock === 0 };
    if (r.gallery && r.gallery.length) next.gallery = r.gallery;
    const cur = bySlug(r.slug);
    if (cur) Object.assign(cur, next); else products.push(next);
  });
  for (let i = products.length - 1; i >= 0; i--) if (!rows.some(r => r.slug === products[i].slug)) products.splice(i, 1);
  const order = rows.map(r => r.slug);
  products.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));
  return before !== look();
}
function paintCatalogue() {
  $$('[data-price]').forEach(el => { const p = bySlug(el.dataset.price); if (p) el.innerHTML = priceAndWas(p); });
  $$('[data-off]').forEach(el => { const p = bySlug(el.dataset.off); if (p) el.textContent = offText(p); });
  $$('[data-field]').forEach(el => { const [slug, key] = el.dataset.field.split('.'), p = bySlug(slug); if (p && el.textContent !== p[key]) el.textContent = p[key]; });
}
// Everything the page needs, in one request. On the bag and checkout pages, and after a price was refused, it comes
// straight from the database; elsewhere it may be up to a minute old. The server prices every order again either way.
const liveOnly = ['/cart', '/checkout'].includes(route);
async function sync(fresh = liveOnly) {
  if (pricingState === 'error') { pricingState = 'loading'; paintCatalogue(); refreshBag(); }
  let repaint = false, extras = {};
  try {
    // Products and offers must both load before any amount can be paid.
    const [store, hit] = await Promise.all([getJSON('/public/store' + (fresh ? '?fresh=' + Date.now() : '')), coupon ? fetchCoupon(coupon) : null]);
    const { products: rows, offers } = extras = store;
    if (!rows.length) throw new Error('empty catalogue');
    repaint = applyCatalogue(rows); activeOffers = offers; pricingState = 'ready';
    if (hit) couponInfo = hit.info; else if (coupon) { coupon = ''; couponInfo = null; persist(); }
    const gone = cart.map(i => bySlug(i.slug)).filter(p => p && p.soldOut);
    if (gone.length) toast(`${gone.map(p => p.name).join(' and ')} ${gone.length > 1 ? 'are' : 'is'} sold out and no longer in your bag.`);
    const known = cart.filter(i => bySlug(i.slug) && !bySlug(i.slug).soldOut).map(i => ({ slug: i.slug, qty: Math.min(MAX_QTY, i.qty) }));
    if (JSON.stringify(known) !== JSON.stringify(cart)) { cart = known; persist(); }
  } catch { pricingState = 'error'; }
  if (repaint || (route.startsWith('/product/') && !bySlug(route.split('/').pop()))) paintMain(); else paintCatalogue();
  const { reviews: revs, pages, popup, coupons } = extras;
  publicCoupons = coupons || []; cmsPopup = popup;
  let copyChanged = false;
  if (revs && revs.length) {
    Object.keys(reviews).forEach(k => delete reviews[k]);
    revs.forEach(r => (reviews[r.product_slug] ||= []).push({ name: r.customer_name, rating: r.rating, date: new Date(r.created_at).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }), text: r.text, verified: !!r.verified_purchase }));
    copyChanged = route === '/' || route.startsWith('/product/');
  }
  (pages || []).forEach(pg => {
    if (!pg.content) return;
    if (pg.slug === 'about') { cmsPages.about = pg.content; copyChanged ||= route === '/about'; }
    else if (pg.content.type === 'journal') {
      const a = { slug: pg.slug, tag: pg.content.tag || 'Journal', title: pg.title || pg.content.title || '', hero: pg.content.hero || '/hero banner 2.webp', intro: pg.content.intro || '', body: (pg.content.body || []).map(b => ({ h: b.h || b.heading || '', p: b.p || b.text || '' })) };
      const i = journalArticles.findIndex(j => j.slug === pg.slug);
      if (i >= 0) journalArticles[i] = a; else journalArticles.push(a);
      copyChanged ||= route === '/' || route.startsWith('/journal');
    }
  });
  if (copyChanged) paintMain();
  refreshBag(); applySEO();
}
function paintMain() { const el = $('#main'); el.outerHTML = currentPage(); pdpQty = 1; setupPage(); refreshBag(); }

/* ---------- Start ---------- */
if ('scrollRestoration' in history && route !== '/checkout') history.scrollRestoration = 'auto';
initGA4();
app.innerHTML = header() + currentPage() + footer() + menuPanel() + bagPanel() + `<div class="backdrop"></div><section class="modal quick" id="quick" role="dialog" aria-modal="true" aria-label="Quick view" inert></section><section class="modal welcome" id="welcome" role="dialog" aria-modal="true" aria-label="Welcome gift" inert></section><div class="toast" role="status"></div><p class="sr-only" id="live" aria-live="polite"></p>` + whatsappWidget();
app.dataset.ready = '';
refreshBag(); applySEO(); setupPage();
sync().then(() => {
  if (route.startsWith('/product/')) ga4ViewItem(bySlug(route.split('/').pop()));
  if (route === '/shop' || route === '/collection') ga4ViewItemList(route === '/shop' ? 'Shop' : 'Collection', products);
  if (route === '/checkout' && cart.length) ga4BeginCheckout();
});
try { sessionStorage.setItem('tsr-loader', '1'); } catch {} // a visit that began on another page never gets the intro
Promise.resolve(window.tsrIntro).then(() => welcomeGift.start());
addEventListener('pageshow', e => { if (e.persisted && openLayer.current?.id === 'welcome') closeLayer(); });
