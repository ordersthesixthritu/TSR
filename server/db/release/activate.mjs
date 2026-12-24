// Switches the shop to the approved prices.
//   node server/db/release/activate.mjs            shows what would change
//   node server/db/release/activate.mjs --confirm  makes the change
// Every page, the feed and the structured data read these values from the database, so nothing else has to change.
import fs from 'node:fs';
import '../../load-env.js';
import db from '../index.js';
import { splitSql } from '../migrate.js';

async function show(title) {
  console.log(`\n${title}`);
  console.table(await db.prepare('SELECT slug AS item, price / 100 AS rupees, active FROM products ORDER BY sort_order').all());
  console.table(await db.prepare("SELECT title AS item, pick_count, combo_price / 100 AS rupees, allow_duplicates, active, ends_at::text FROM offers WHERE type = 'combo' ORDER BY pick_count").all());
}

await show('Current');
if (process.argv.includes('--confirm')) {
  await db.runTransaction(splitSql(fs.readFileSync(new URL('./approved-pricing.sql', import.meta.url), 'utf8')));
  await show('After activation');
} else {
  console.log('\nNothing was changed. Approved prices: single 1199, Signature Duo 2249, Signature Trio 3249.');
}
