// Product pages and the sitemap, filled in from the database so the price, name and stock in the page source
// (what Google and link previews read) always match what customers pay. The browser code then takes over as before.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wasPrice } from './catalogue.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'pages');
const SITE = 'https://www.thesixthritu.in';
const cache = new Map();
function template(name) {
  if (!cache.has(name)) {
    const f = path.join(dir, name);
    cache.set(name, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
  }
  return cache.get(name);
}
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rupees = paise => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const stock = p => 'https://schema.org/' + (p.in_stock ? 'InStock' : 'OutOfStock');
// Google's way to say "was 1,499, now 1,199": the offer keeps the selling price, the former one is a strikethrough price.
const was = p => wasPrice(p) ? { priceSpecification: { '@type': 'UnitPriceSpecification', priceType: 'https://schema.org/StrikethroughPrice', price: wasPrice(p) / 100, priceCurrency: 'INR' } } : {};
const json = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

// The six original fragrances keep their indexed wording; {{price:slug}}, {{amount:slug}}, {{was:slug}} and {{stock:slug}} are filled in here.
function fill(html, products) {
  const bySlug = new Map(products.map(p => [p.slug, p]));
  return html
    .replace(/<li><a href="\/product\/([a-z0-9-]+)">.*?<\/a><\/li>/g, (li, slug) => bySlug.has(slug) ? li : '')
    .replace(/\{\{(price|amount|was|stock):([a-z0-9-]+)\}\}/g, (_, kind, slug) => {
      const p = bySlug.get(slug);
      if (!p) return '';
      return kind === 'price' ? rupees(p.price) : kind === 'amount' ? String(p.price / 100) : kind === 'was' ? JSON.stringify(was(p)).replace(/^\{(.+)\}$/, ',$1').replace('{}', '') : stock(p);
    });
}

// Products added in the admin panel. Same wording pattern as applySEO() in dist/seo.js.
function build(p) {
  const url = `${SITE}/product/${p.slug}`, shot = p.gallery[0] || p.image, image = encodeURI(shot.startsWith('/') ? SITE + shot : shot);
  const notes = (p.notes || '').split(' • ').filter(Boolean).slice(0, 2).join(' & ');
  const audience = { Male: 'For Him', Female: 'For Her', Unisex: 'Unisex' }[p.gender];
  const title = `${p.name} — ${notes ? notes + ' ' : ''}Extrait de Parfum | The Sixth Ritu`;
  const about = `${[`${p.name} by The Sixth Ritu${p.character ? ' — ' + p.character : ''}`, audience, `Extrait de Parfum, 50 ML, ${rupees(p.price)}`].filter(Boolean).join('. ')}. Free shipping across India.`;
  const tag = (attr, name, content) => `<meta ${attr}="${name}" content="${esc(content)}" />`;
  const head = [
    tag('name', 'description', about), `<link rel="canonical" href="${esc(url)}" />`,
    tag('property', 'og:title', title), tag('property', 'og:description', about), tag('property', 'og:image', image), tag('property', 'og:url', url),
    tag('property', 'og:type', 'product'), tag('property', 'og:site_name', 'The Sixth Ritu'), tag('property', 'og:locale', 'en_IN'),
    tag('name', 'twitter:card', 'summary_large_image'), tag('name', 'twitter:title', title), tag('name', 'twitter:description', about), tag('name', 'twitter:image', image),
    json({ '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description, image, brand: { '@type': 'Brand', name: 'The Sixth Ritu' }, sku: p.slug, category: 'Fragrances > Extrait de Parfum',
      offers: { '@type': 'Offer', url, priceCurrency: 'INR', price: p.price / 100, ...was(p), availability: stock(p), seller: { '@type': 'Organization', name: 'The Sixth Ritu' } } }),
  ].join('\n    ');
  const body = `<h1>${esc(p.name)}</h1><p>${esc(p.description)}</p>${p.notes ? `<p><strong>Notes:</strong> ${esc(p.notes)}</p>` : ''}<p><strong>Price:</strong> ${rupees(p.price)}</p><p>Inclusive of all applicable taxes. Free shipping across India.</p><nav><a href="/">Home</a> <a href="/shop">Shop All Fragrances</a></nav>`;
  return template('product-view.html')
    .replace(/<title>.*?<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => head)
    .replace('<div id="app"></div>', () => `<div id="app">${body}</div>`);
}

// products: active rows, or null when the database could not be read (the page then loads its details in the browser).
export function productPage(slug, products) {
  const p = products?.find(x => x.slug === slug);
  if (!p) return { status: products ? 404 : 200, html: template('product-view.html') };
  const own = template(`product/${p.slug}.html`);
  return { status: 200, html: own ? fill(own, products) : build(p) };
}

export function sitemap(products) {
  const base = template('sitemap.xml');
  if (!products) return base;
  const live = new Set(products.map(p => p.slug)), listed = new Set();
  const kept = base.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<loc>[^<]*\/product\/([^<]+)<\/loc>[\s\S]*?<\/url>/g, (block, slug) => { listed.add(slug); return live.has(slug) ? block : ''; });
  const added = products.filter(p => !listed.has(p.slug)).map(p => `  <url>\n    <loc>${SITE}/product/${esc(p.slug)}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`).join('');
  return kept.replace('</urlset>', () => added + '</urlset>');
}
