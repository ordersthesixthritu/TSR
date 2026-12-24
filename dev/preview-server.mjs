/* Local design preview only.
   Serves dist/ with fixture pricing. It never opens a database connection, never
   calls Razorpay, and lives outside dist/ and server/, so Vercel does not ship it.
   PREVIEW_MODE=target (default) approved pricing: 1,199 / 2,249 / 3,249
   PREVIEW_MODE=live   what production returns today: 1,499 and no active offers */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { productPage, sitemap } from '../server/lib/product-page.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', 'dist');
const fx = JSON.parse(fs.readFileSync(path.join(here, 'fixtures.json'), 'utf8'));
const live = process.env.PREVIEW_MODE === 'live';
const port = Number(process.env.PORT || 8770);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.xml': 'application/xml', '.txt': 'text/plain' };

function api(url, res) {
  const send = (body, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  const p = url.pathname.replace('/api/public/', '');
  if (p === 'store') return send({ products: fx.products.map(x => ({ ...x, price: live ? 149900 : 119900, original_price: live ? null : 149900 })), offers: live ? [] : fx.offers, coupons: fx.publicCoupons, reviews: [], pages: [], popup: null });
  if (p === 'products') return send(fx.products.map(x => ({ ...x, price: live ? 149900 : 119900, original_price: live ? null : 149900 })));
  if (p === 'offers/active') return send(live ? [] : fx.offers);
  if (p === 'coupons/public') return send(fx.publicCoupons);
  if (p === 'coupons/validate') return send(fx.coupons[(url.searchParams.get('code') || '').toUpperCase()] || { valid: false });
  if (p === 'reviews' || p === 'pages') return send([]);
  if (p === 'popups/active') return send(null);
  if (p === 'leads') return send({ ok: true });
  return send({ error: 'Payments are switched off in the design preview.' }, 503);
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) return api(url, res);
  const redirects = { '/build-your-set': '/shop', '/refund': '/returns' };
  if (redirects[url.pathname]) { res.writeHead(307, { Location: redirects[url.pathname] }); return res.end(); }
  const catalogue = fx.products.map(x => ({ in_stock: 1, ...x, gallery: x.gallery || [x.image], price: live ? 149900 : 119900, original_price: live ? null : 149900 }));
  const product = /^\/product\/([^/]+)\/?$/.exec(url.pathname);
  if (product) { const { status, html } = productPage(product[1], catalogue); res.writeHead(status, { 'Content-Type': types['.html'], 'Cache-Control': 'no-store' }); return res.end(html); }
  if (url.pathname === '/sitemap.xml') { res.writeHead(200, { 'Content-Type': types['.xml'] }); return res.end(sitemap(catalogue)); }
  const file = path.normalize(path.join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  const hit = [file, path.join(file, 'index.html')].find(f => fs.existsSync(f) && fs.statSync(f).isFile()) || path.join(root, '404.html');
  const size = fs.statSync(hit).size;
  const head = { 'Content-Type': types[path.extname(hit)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (range) {
    const start = Number(range[1]), end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    return fs.createReadStream(hit, { start, end }).on('error', () => res.end()).pipe(res);
  }
  res.writeHead(hit.endsWith('404.html') ? 404 : 200, { ...head, 'Content-Length': size });
  fs.createReadStream(hit).pipe(res);
}).listen(port, () => console.log(`Design preview (${live ? 'live pricing' : 'approved target pricing'}): http://localhost:${port}`));
