import { Router } from 'express';
import { activeProducts } from '../lib/catalogue.js';
import { productPage, sitemap } from '../lib/product-page.js';

// These pages must open even if the database is slow or down, so they do not wait for it for ever and never answer with an error page.
export default function pages(ready) {
  const router = Router();
  const products = async () => {
    let timer;
    try {
      return await Promise.race([
        ready().then(activeProducts),
        new Promise((_, no) => { timer = setTimeout(() => no(new Error('took too long')), 6000); }),
      ]);
    } catch (err) {
      console.error('page: products unavailable:', err.message);
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  // The CDN keeps a copy for a minute, so visitors rarely wait and a new price reaches the page source quickly.
  const keep = (res, ok) => res.setHeader('Cache-Control', ok ? 'public, max-age=0, s-maxage=60, stale-while-revalidate=240' : 'no-store');

  router.get('/product/:slug', async (req, res) => {
    const rows = await products();
    const { status, html } = productPage(req.params.slug, rows);
    keep(res, rows);
    res.status(status).type('html').send(html);
  });
  router.get('/sitemap.xml', async (_req, res) => {
    const rows = await products();
    keep(res, rows);
    res.type('application/xml').send(sitemap(rows));
  });
  return router;
}
