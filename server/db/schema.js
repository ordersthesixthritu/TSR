import db from './index.js';
import bcrypt from 'bcryptjs';

export async function initDatabase() {
  const schemaCheck = await db.prepare(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'admins'"
  ).get();
  if (schemaCheck) {
    console.log('Database: schema already exists — running migrations');
    await runMigrations();
    return;
  }
  console.log('Database: creating schema...');

  await db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'editor' CHECK(role IN ('super_admin','admin','editor')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login TIMESTAMPTZ
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      character TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      price INTEGER NOT NULL DEFAULT 0,
      image TEXT NOT NULL DEFAULT '',
      mood TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      category_id INTEGER REFERENCES categories(id),
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      payment_method TEXT NOT NULL DEFAULT 'prepaid',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      customer_name TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      shipping_address TEXT NOT NULL DEFAULT '',
      shipping_city TEXT NOT NULL DEFAULT '',
      shipping_state TEXT NOT NULL DEFAULT '',
      shipping_pincode TEXT NOT NULL DEFAULT '',
      items TEXT NOT NULL DEFAULT '[]',
      subtotal INTEGER NOT NULL DEFAULT 0,
      discount INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      coupon_used TEXT NOT NULL DEFAULT '',
      invoice_number TEXT NOT NULL DEFAULT '',
      invoice_url TEXT NOT NULL DEFAULT '',
      tracking_number TEXT NOT NULL DEFAULT '',
      courier TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS coupons (
      id SERIAL PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      discount_amount INTEGER NOT NULL DEFAULT 0,
      discount_type TEXT NOT NULL DEFAULT 'fixed',
      max_discount INTEGER NOT NULL DEFAULT 0,
      min_cart INTEGER NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 0,
      current_uses INTEGER NOT NULL DEFAULT 0,
      per_customer_limit INTEGER NOT NULL DEFAULT 0,
      eligible_products TEXT NOT NULL DEFAULT '[]',
      excluded_products TEXT NOT NULL DEFAULT '[]',
      visibility TEXT NOT NULL DEFAULT 'hidden' CHECK(visibility IN ('public','hidden')),
      description TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      starts_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS reviews (
      id SERIAL PRIMARY KEY,
      product_slug TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 5 CHECK(rating BETWEEN 1 AND 5),
      text TEXT NOT NULL DEFAULT '',
      verified_purchase INTEGER NOT NULL DEFAULT 0,
      approved INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS popups (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'welcome',
      content TEXT NOT NULL DEFAULT '{}',
      active INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS pages (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '{}',
      published INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      dob TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'popup',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS media (
      id SERIAL PRIMARY KEY,
      filename TEXT UNIQUE NOT NULL,
      original_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT '',
      size INTEGER NOT NULL DEFAULT 0,
      path TEXT NOT NULL DEFAULT '',
      alt_text TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '{}',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS webhook_events (
      id SERIAL PRIMARY KEY,
      event_id TEXT UNIQUE,
      event_type TEXT NOT NULL,
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      payload TEXT NOT NULL DEFAULT '{}',
      processed INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS invoices (
      id SERIAL PRIMARY KEY,
      invoice_number TEXT UNIQUE NOT NULL,
      order_id INTEGER NOT NULL,
      order_number TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      taxable_amount INTEGER NOT NULL DEFAULT 0,
      cgst INTEGER NOT NULL DEFAULT 0,
      sgst INTEGER NOT NULL DEFAULT 0,
      igst INTEGER NOT NULL DEFAULT 0,
      total_amount INTEGER NOT NULL DEFAULT 0,
      pdf_path TEXT NOT NULL DEFAULT '',
      pdf_data TEXT NOT NULL DEFAULT '',
      email_sent INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS email_queue (
      id SERIAL PRIMARY KEY,
      type TEXT NOT NULL,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      html TEXT NOT NULL DEFAULT '',
      attachment_path TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 3,
      last_error TEXT NOT NULL DEFAULT '',
      order_id INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      sent_at TIMESTAMPTZ
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS failed_jobs (
      id SERIAL PRIMARY KEY,
      job_type TEXT NOT NULL,
      order_id INTEGER,
      error TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL DEFAULT '{}',
      retry_count INTEGER NOT NULL DEFAULT 0,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.exec(`
    CREATE TABLE IF NOT EXISTS invoice_counter (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      current_number INTEGER NOT NULL DEFAULT 0,
      prefix TEXT NOT NULL DEFAULT 'TSR',
      financial_year TEXT NOT NULL DEFAULT '2026-27'
    )
  `);

  const existing = await db.prepare('SELECT id FROM invoice_counter WHERE id = 1').get();
  if (!existing) {
    await db.prepare('INSERT INTO invoice_counter (id, current_number, prefix, financial_year) VALUES (1, 0, ?, ?)').run('TSR', '2026-27');
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS offers (
      id SERIAL PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'combo',
      title TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      pick_count INTEGER NOT NULL DEFAULT 2,
      combo_price INTEGER NOT NULL DEFAULT 0,
      buy_qty INTEGER NOT NULL DEFAULT 0,
      get_qty INTEGER NOT NULL DEFAULT 0,
      get_discount_pct INTEGER NOT NULL DEFAULT 100,
      eligible_products TEXT NOT NULL DEFAULT '[]',
      reward_products TEXT NOT NULL DEFAULT '[]',
      allow_duplicates INTEGER NOT NULL DEFAULT 1,
      stackable INTEGER NOT NULL DEFAULT 0,
      max_uses INTEGER NOT NULL DEFAULT 0,
      current_uses INTEGER NOT NULL DEFAULT 0,
      priority INTEGER NOT NULL DEFAULT 0,
      promo_message TEXT NOT NULL DEFAULT '',
      show_on_homepage INTEGER NOT NULL DEFAULT 1,
      show_in_cart INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 0,
      starts_at TIMESTAMPTZ,
      ends_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await seedAdmin();
  await seedProducts();
  await seedCoupons();
  await seedOffers();
  await seedCategories();
}

async function seedAdmin() {
  const existing = await db.prepare('SELECT id FROM admins LIMIT 1').get();
  if (existing) return;

  const email = process.env.ADMIN_EMAIL || 'admin@thesixthritu.com';
  const password = process.env.ADMIN_PASSWORD || 'changeme123';
  const hash = bcrypt.hashSync(password, 12);

  await db.prepare(
    'INSERT INTO admins (email, password_hash, name, role) VALUES (?, ?, ?, ?)'
  ).run(email, hash, 'Admin', 'super_admin');

  console.log(`Seeded admin: ${email}`);
}

async function seedProducts() {
  const existing = await db.prepare('SELECT id FROM products LIMIT 1').get();
  if (existing) return;

  const products = [
    ['dark-monsoon', 'Dark Monsoon', 'The Power After the Storm', 'Deep • Earthy • Mysterious', 'Amber • Agar Wood Oil • Suede', 'Deep, atmospheric and quietly commanding. Dark Monsoon captures the feeling of rain settling into the earth — where freshness meets depth and oud leaves behind a powerful, lingering presence.', 119900, '/products/dark Monsoon.png', 'bold', 'Male', 1],
    ['royal-zafran-rose', 'Royal Zafran Rose', 'A Royal Evening Ritual', 'Rich • Floral • Opulent', 'Bergamot • Saffron Pure • Saffron Musk', 'Opulent and regal. Royal Zafran Rose pairs the warmth of Indian saffron with the depth of heritage rose — a fragrance that lingers like a rich evening melody.', 119900, '/products/royal zefran rose.png', 'warm', 'Unisex', 2],
    ['golden-ritual', 'Golden Ritual', 'The Evening You Deserve', 'Warm • Sensual • Enveloping', 'Tea • Jasmine • Vanilla', 'Warm, enveloping and deeply personal. Golden Ritual captures the feeling of a perfect evening — where amber and vanilla meet sandalwood in a quiet celebration of presence.', 119900, '/products/golden ritual.png', 'warm', 'Unisex', 3],
    ['golden-leaf', 'Golden Leaf', 'The Brightness of a New Day', 'Bright • Fresh • Uplifting', 'Bergamot • Agarwood • Tonka Bean', 'Bright, optimistic and effortlessly uplifting. Golden Leaf captures the clarity of morning light — where citrus freshness meets green tea and settles into a grounded vetiver base.', 119900, '/products/golden leaf.png', 'fresh', 'Male', 4],
    ['crystal-bloom', 'Crystal Bloom', 'The Clarity of Morning Light', 'Clean • Luminous • Airy', 'Sea Water • Jasmine • Cedar', 'Clean, luminous and quietly beautiful. Crystal Bloom captures the first light of morning — where white florals meet a delicate dewdrop freshness and settle into a soft, lasting musk.', 119900, '/products/crystal bloom.png', 'fresh', 'Male', 5],
    ['flora-silk', 'Flora Silk', 'Where Softness Meets Strength', 'Soft • Floral • Graceful', 'Bergamot • Rose • Musk', 'Soft, graceful and quietly confident. Flora Silk weaves jasmine and peony into a delicate bouquet — a fragrance that feels like wearing silk against the skin.', 119900, '/products/flora silk.png', 'floral', 'Female', 6],
  ];

  for (const p of products) {
    await db.prepare(
      'INSERT INTO products (slug, name, subtitle, character, notes, description, price, image, mood, gender, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(...p);
  }
  console.log('Seeded 6 products');
}

async function runMigrations() {
  // Create migration tracking table
  await db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  async function hasMigration(name) {
    const row = await db.prepare('SELECT id FROM _migrations WHERE name = ?').get(name);
    return !!row;
  }
  async function markMigration(name) {
    await db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(name);
  }

  const migrations = [
    { name: '001_coupon_discount_type', fn: async () => {
      const colCheck = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'coupons' AND column_name = 'discount_type'").get();
      if (!colCheck) {
        await db.exec("ALTER TABLE coupons ADD COLUMN discount_type TEXT NOT NULL DEFAULT 'fixed'");
        await db.exec("ALTER TABLE coupons ADD COLUMN max_discount INTEGER NOT NULL DEFAULT 0");
      }
    }},
    { name: '002_products_gender', fn: async () => {
      const genderCheck = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'gender'").get();
      if (!genderCheck) {
        await db.exec("ALTER TABLE products ADD COLUMN gender TEXT NOT NULL DEFAULT ''");
        await db.exec("UPDATE products SET gender = 'Male' WHERE slug IN ('dark-monsoon', 'golden-leaf', 'crystal-bloom')");
        await db.exec("UPDATE products SET gender = 'Female' WHERE slug = 'flora-silk'");
        await db.exec("UPDATE products SET gender = 'Unisex' WHERE slug IN ('royal-zafran-rose', 'golden-ritual')");
      }
    }},
    { name: '003_create_offers_table', fn: async () => {
      const offersCheck = await db.prepare("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'offers'").get();
      if (!offersCheck) {
        await db.exec(`
          CREATE TABLE IF NOT EXISTS offers (
            id SERIAL PRIMARY KEY, type TEXT NOT NULL DEFAULT 'combo', title TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '', pick_count INTEGER NOT NULL DEFAULT 2,
            combo_price INTEGER NOT NULL DEFAULT 0, buy_qty INTEGER NOT NULL DEFAULT 0,
            get_qty INTEGER NOT NULL DEFAULT 0, get_discount_pct INTEGER NOT NULL DEFAULT 100,
            eligible_products TEXT NOT NULL DEFAULT '[]', reward_products TEXT NOT NULL DEFAULT '[]',
            allow_duplicates INTEGER NOT NULL DEFAULT 1, stackable INTEGER NOT NULL DEFAULT 0,
            max_uses INTEGER NOT NULL DEFAULT 0, current_uses INTEGER NOT NULL DEFAULT 0,
            priority INTEGER NOT NULL DEFAULT 0, promo_message TEXT NOT NULL DEFAULT '',
            show_on_homepage INTEGER NOT NULL DEFAULT 1, show_in_cart INTEGER NOT NULL DEFAULT 1,
            active INTEGER NOT NULL DEFAULT 0, starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `);
      }
    }},
    { name: '004_coupons_starts_at', fn: async () => {
      const startsAtCheck = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'coupons' AND column_name = 'starts_at'").get();
      if (!startsAtCheck) await db.exec("ALTER TABLE coupons ADD COLUMN starts_at TIMESTAMPTZ");
    }},
    { name: '005_create_categories_table', fn: async () => {
      const catCheck = await db.prepare("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'categories'").get();
      if (!catCheck) {
        await db.exec(`
          CREATE TABLE IF NOT EXISTS categories (
            id SERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `);
      }
    }},
    { name: '006_products_category_id', fn: async () => {
      const catIdCheck = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'category_id'").get();
      if (!catIdCheck) await db.exec("ALTER TABLE products ADD COLUMN category_id INTEGER REFERENCES categories(id)");
    }},
    { name: '007_coupon_extensions', fn: async () => {
      const pcCheck = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'coupons' AND column_name = 'per_customer_limit'").get();
      if (!pcCheck) {
        await db.exec("ALTER TABLE coupons ADD COLUMN per_customer_limit INTEGER NOT NULL DEFAULT 0");
        await db.exec("ALTER TABLE coupons ADD COLUMN eligible_products TEXT NOT NULL DEFAULT '[]'");
        await db.exec("ALTER TABLE coupons ADD COLUMN excluded_products TEXT NOT NULL DEFAULT '[]'");
        await db.exec("ALTER TABLE coupons ADD COLUMN visibility TEXT NOT NULL DEFAULT 'hidden'");
        await db.exec("ALTER TABLE coupons ADD COLUMN display_order INTEGER NOT NULL DEFAULT 0");
      }
    }},
    { name: '008_offer_extensions', fn: async () => {
      const prioCheck = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'offers' AND column_name = 'priority'").get();
      if (!prioCheck) {
        await db.exec("ALTER TABLE offers ADD COLUMN priority INTEGER NOT NULL DEFAULT 0");
        await db.exec("ALTER TABLE offers ADD COLUMN promo_message TEXT NOT NULL DEFAULT ''");
        await db.exec("ALTER TABLE offers ADD COLUMN show_on_homepage INTEGER NOT NULL DEFAULT 1");
        await db.exec("ALTER TABLE offers ADD COLUMN show_in_cart INTEGER NOT NULL DEFAULT 1");
      }
    }},
    { name: '009_coupons_description', fn: async () => {
      const descCheck = await db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'coupons' AND column_name = 'description'").get();
      if (!descCheck) await db.exec("ALTER TABLE coupons ADD COLUMN description TEXT NOT NULL DEFAULT ''");
    }},
    { name: '010_tsr200_public_visibility', fn: async () => {
      const tsr200Check = await db.prepare("SELECT id, visibility FROM coupons WHERE code = 'TSR200' LIMIT 1").get();
      if (tsr200Check && tsr200Check.visibility !== 'public') {
        await db.prepare("UPDATE coupons SET visibility = 'public', description = '₹200 off on orders above ₹1,499' WHERE code = 'TSR200'").run();
      }
    }},
    // --- COMMERCIAL PRICING MIGRATIONS (deferred — only run with RUN_PRICING_MIGRATIONS=1) ---
    { name: '011_product_prices_1499_to_1199', pricing: true, fn: async () => {
      const priceCheck = await db.prepare('SELECT price FROM products WHERE slug = ? LIMIT 1').get('dark-monsoon');
      if (priceCheck && priceCheck.price === 149900) {
        await db.prepare('UPDATE products SET price = ?, updated_at = NOW() WHERE price = ?').run(119900, 149900);
      }
    }},
    { name: '012_offer_prices_and_dates_v2', pricing: true, fn: async () => {
      // Update Duo: price ₹2,599 → ₹2,249, clear expired dates
      await db.prepare(
        "UPDATE offers SET combo_price = 224900, starts_at = NULL, ends_at = NULL, active = 1, allow_duplicates = 0, updated_at = NOW() WHERE title = 'Pick Any 2' AND type = 'combo'"
      ).run();
      // Update Trio: price ₹3,699 → ₹3,249, clear expired dates
      await db.prepare(
        "UPDATE offers SET combo_price = 324900, starts_at = NULL, ends_at = NULL, active = 1, allow_duplicates = 0, updated_at = NOW() WHERE title = 'Pick Any 3' AND type = 'combo'"
      ).run();
    }},
  ];

  const runPricing = process.env.RUN_PRICING_MIGRATIONS === '1';

  for (const m of migrations) {
    if (await hasMigration(m.name)) continue;
    if (m.pricing && !runPricing) {
      console.log(`Migration deferred (pricing): ${m.name} — set RUN_PRICING_MIGRATIONS=1 to execute`);
      continue;
    }
    try {
      await m.fn();
      await markMigration(m.name);
      console.log(`Migration applied: ${m.name}`);
    } catch (err) {
      console.error(`Migration error (${m.name}):`, err.message);
    }
  }

  await ensureAdmin();
  await seedCoupons();
  await seedOffers();
  await seedCategories();
}

async function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;

  const existing = await db.prepare('SELECT id FROM admins WHERE email = ?').get(email);
  if (existing) return;

  const admins = await db.prepare('SELECT id, email FROM admins').all();
  if (admins.length === 1 && admins[0].email === 'admin@thesixthritu.com') {
    const hash = bcrypt.hashSync(password, 12);
    await db.prepare('UPDATE admins SET email = ?, password_hash = ?, role = ? WHERE id = ?')
      .run(email, hash, 'super_admin', admins[0].id);
    console.log(`Updated default admin to ${email}`);
    return;
  }

  if (admins.length === 0) {
    const hash = bcrypt.hashSync(password, 12);
    await db.prepare('INSERT INTO admins (email, password_hash, name, role) VALUES (?, ?, ?, ?)')
      .run(email, hash, 'Admin', 'super_admin');
    console.log(`Seeded admin: ${email}`);
  }
}

async function seedCoupons() {
  const existing = await db.prepare('SELECT id FROM coupons WHERE code = ?').get('TSR200');
  if (!existing) {
    await db.prepare(
      "INSERT INTO coupons (code, discount_amount, discount_type, min_cart, max_uses, active) VALUES (?, ?, 'fixed', ?, ?, ?)"
    ).run('TSR200', 20000, 149900, 0, 1);
    console.log('Seeded coupon TSR200');
  }

  const familyCoupons = [
    ['BST', 30],
    ['SKV', 30],
    ['PPV', 30],
  ];
  for (const [code, pct] of familyCoupons) {
    const exists = await db.prepare('SELECT id FROM coupons WHERE code = ?').get(code);
    if (!exists) {
      await db.prepare(
        "INSERT INTO coupons (code, discount_amount, discount_type, min_cart, max_uses, active) VALUES (?, ?, 'percentage', ?, ?, ?)"
      ).run(code, pct, 0, 0, 1);
      console.log(`Seeded family coupon ${code} (${pct}%)`);
    }
  }
}

async function seedOffers() {
  const allSlugs = JSON.stringify(['dark-monsoon','royal-zafran-rose','golden-ritual','golden-leaf','crystal-bloom','flora-silk']);
  const offers = [
    {
      type: 'combo',
      title: 'Pick Any 2',
      description: 'Choose any 2 luxury fragrances at a special price',
      pick_count: 2,
      combo_price: 224900,
      eligible_products: allSlugs,
      active: 1,
      promo_message: 'Add one more for the Duo Set — save ₹149!',
      show_on_homepage: 1,
      show_in_cart: 1,
    },
    {
      type: 'combo',
      title: 'Pick Any 3',
      description: 'Choose any 3 luxury fragrances at an exclusive price',
      pick_count: 3,
      combo_price: 324900,
      eligible_products: allSlugs,
      active: 1,
      promo_message: 'Add two more for the Trio Set — save ₹234!',
      show_on_homepage: 1,
      show_in_cart: 1,
    },
  ];

  for (const o of offers) {
    const dupes = await db.prepare('SELECT id FROM offers WHERE title = ? AND type = ?').all(o.title, o.type);
    if (dupes.length > 1) {
      for (let i = 1; i < dupes.length; i++) {
        await db.prepare('DELETE FROM offers WHERE id = ?').run(dupes[i].id);
      }
      console.log(`Cleaned ${dupes.length - 1} duplicate(s) of: ${o.title}`);
      continue;
    }
    if (dupes.length === 1) continue;
    await db.prepare(
      `INSERT INTO offers (type, title, description, pick_count, combo_price, eligible_products, active, promo_message, show_on_homepage, show_in_cart)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(o.type, o.title, o.description, o.pick_count, o.combo_price, o.eligible_products, o.active, o.promo_message || '', o.show_on_homepage || 1, o.show_in_cart || 1);
    console.log(`Seeded offer: ${o.title}`);
  }
}

async function seedCategories() {
  const existing = await db.prepare('SELECT id FROM categories LIMIT 1').get();
  if (existing) return;

  const categories = [
    ['perfumes', 'Perfumes', 'Luxury Extrait de Parfum fragrances', '', 1],
    ['attars', 'Attars', 'Traditional Indian attars', '', 2],
    ['discovery-sets', 'Discovery Sets', 'Sample and explore our collection', '', 3],
    ['combos', 'Combos', 'Build your own fragrance sets', '', 4],
  ];

  for (const [slug, name, description, image, sort_order] of categories) {
    await db.prepare(
      'INSERT INTO categories (slug, name, description, image, sort_order) VALUES (?, ?, ?, ?, ?)'
    ).run(slug, name, description, image, sort_order);
  }
  console.log('Seeded 4 categories');
}
