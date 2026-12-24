import './load-env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { initDatabase } from './db/schema.js';
import paymentRoutes from './routes/payments.js';
import adminRoutes from './routes/admin.js';
import publicRoutes from './routes/public.js';
import instagramRoutes from './routes/instagram.js';
import pages from './routes/pages.js';
import { retryFailed } from './services/emails.js';

const app = express();
// Vercel puts the visitor's address in X-Forwarded-For. Without this every visitor shares one rate limit.
app.set('trust proxy', 1);

let _initPromise = null;
export async function ensureInit() {
  if (!_initPromise) {
    _initPromise = (async () => {
      const t0 = Date.now();
      await initDatabase();
      console.log(`Init: database ready (${Date.now() - t0}ms)`);
      console.log(`Init: complete (${Date.now() - t0}ms)`);
    })().catch(err => {
      _initPromise = null;
      throw err;
    });
  }
  return _initPromise;
}

app.disable('x-powered-by');
app.use(pages(ensureInit));

app.use(async (_req, _res, next) => {
  try {
    await ensureInit();
    next();
  } catch (err) {
    next(err);
  }
});

app.use(helmet({ contentSecurityPolicy: false }));

const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:8765')
  .split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    cb(null, false);
  },
}));

app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));
app.use(express.json());

const apiLimiter = rateLimit({ windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false });
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, max: 5, message: { error: 'Too many login attempts — try again later' } });
const formLimiter = rateLimit({ windowMs: 10 * 60_000, max: 8, message: { error: 'Too many messages in a short time. Please try again in a few minutes.' } });
const couponLimiter = rateLimit({ windowMs: 10 * 60_000, max: 40, message: { error: 'Too many coupon attempts. Please try again in a few minutes.' } });
const orderLimiter = rateLimit({ windowMs: 60_000, max: 10, message: { error: 'Too many requests — try again later' } });

app.use('/api/', apiLimiter);
app.use('/api/admin/login', loginLimiter);
app.use('/api/admin/me/password', rateLimit({ windowMs: 15 * 60_000, max: 10, message: { error: 'Too many attempts. Please try again in 15 minutes.' } }));
app.use('/api/payments/create-order', orderLimiter);
app.use('/api/public/coupons/validate', couponLimiter);
app.post(['/api/public/newsletter', '/api/public/contact', '/api/public/reviews', '/api/public/leads'], formLimiter);

// Orders, customers and admin data are never stored by a browser or by Vercel.
app.use(['/api/payments', '/api/admin'], (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/instagram', instagramRoutes);

app.get('/google-merchant-feed.tsv', (req, res, next) => { req.url = '/merchant-feed'; publicRoutes(req, res, next); });

app.get('/api/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

app.get('/api/cron/process-emails', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    res.json({ status: 'ok', ...await retryFailed() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, _req, res, _next) => {
  if (err instanceof URIError) return res.status(404).type('text').send('Not found');
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request' });
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'That image is too large (4 MB maximum).' });
  console.error('request error:', err.message);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

export default app;
