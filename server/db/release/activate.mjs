// Applies one of the approved .sql files in this folder to the live shop.
//   node server/db/release/activate.mjs <name>            shows the current settings, changes nothing
//   node server/db/release/activate.mjs <name> --confirm  makes the change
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

const name = process.argv[2];
if (!['approved-pricing', 'any-bottles', 'original-price'].includes(name)) throw new Error('Name the file: approved-pricing, any-bottles or original-price');
await show('Current');
if (process.argv.includes('--confirm')) {
  await db.runTransaction(splitSql(fs.readFileSync(new URL(`./${name}.sql`, import.meta.url), 'utf8')));
  await show('After activation');
} else {
  console.log('\nNothing was changed.');
}
