import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import db from './index.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export const splitSql = text => text
  .replace(/^\s*--.*$/gm, '')
  .split(/;\s*(?:\r?\n|$)/)
  .map(s => s.trim())
  .filter(Boolean);

// Runs each new migrations/NNN_*.sql file once, in order. A file and its _migrations record are
// committed in one transaction, so a failure (or two servers starting together) leaves nothing half-applied.
const files = () => fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();

// The usual case when a server starts: one question tells us there is nothing to do.
export async function isUpToDate() {
  try {
    const done = new Set((await db.prepare('SELECT name FROM _migrations').all()).map(r => r.name));
    return done.has('010_tsr200_public_visibility') && files().every(f => done.has(f.replace(/\.sql$/, '')));
  } catch (err) {
    if (err.code === '42P01') return false; // no such table yet: a new database
    throw err;
  }
}

export async function runSqlMigrations() {
  const done = new Set((await db.prepare('SELECT name FROM _migrations').all()).map(r => r.name));
  for (const file of files()) {
    const name = file.replace(/\.sql$/, '');
    if (done.has(name)) continue;
    try {
      await db.runTransaction([
        'SELECT pg_advisory_xact_lock(613001)',
        `INSERT INTO _migrations (name) VALUES ('${name}')`,
        ...splitSql(fs.readFileSync(path.join(dir, file), 'utf8')),
      ]);
      console.log(`Migration applied: ${name}`);
    } catch (err) {
      if (err.code === '23505' && await db.prepare('SELECT id FROM _migrations WHERE name = ?').get(name)) continue; // another instance applied it
      throw new Error(`Migration ${name} failed: ${err.message}`);
    }
  }
}
