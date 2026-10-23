#!/usr/bin/env node
/**
 * Local development PostgreSQL without Docker.
 *
 * Downloads/uses real PostgreSQL binaries (via the `embedded-postgres` package)
 * and stores data in <repo>/.pgdata. For production or if you have Docker,
 * use docker-compose.yml instead.
 *
 * Usage:
 *   node scripts/dev-db.mjs start   # start (initialise on first run), stays in foreground
 *   node scripts/dev-db.mjs ensure  # initialise + start + print URL + exit when ready
 *   node scripts/dev-db.mjs stop    # stop a running instance
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, '.pgdata');
const port = Number(process.env.CAFE_DB_PORT || 5433);
const user = process.env.CAFE_DB_USER || 'cafe';
const password = process.env.CAFE_DB_PASSWORD || 'cafe';
const dbName = process.env.CAFE_DB_NAME || 'cafe';

const cmd = process.argv[2] || 'start';

async function makePg() {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  return new EmbeddedPostgres({
    databaseDir: dataDir,
    user,
    password,
    port,
    persistent: true,
    onLog: () => {},
    onError: (msg) => process.stderr.write(String(msg) + '\n'),
  });
}

async function main() {
  if (!fs.existsSync(dataDir)) {
    console.log('[dev-db] initialising PostgreSQL data directory...');
    const pg = await makePg();
    await pg.initialise();
    await pg.start();
    await pg.createDatabase(dbName).catch(() => {});
    if (cmd === 'ensure') {
      console.log(`[dev-db] ready at postgres://${user}:${password}@127.0.0.1:${port}/${dbName}`);
      // keep running until killed
    } else {
      console.log(`[dev-db] PostgreSQL ${await safeVersion(pg)} running on port ${port} (db: ${dbName})`);
    }
    await waitForever(pg);
    return;
  }

  const pg = await makePg();
  if (cmd === 'stop') {
    try {
      await pg.stop();
      console.log('[dev-db] stopped');
    } catch {
      console.log('[dev-db] was not running');
    }
    return;
  }
  try {
    await pg.start();
  } catch (err) {
    console.error('[dev-db] failed to start:', err?.message || err);
    process.exit(1);
  }
  if (cmd === 'ensure') {
    console.log(`[dev-db] ready at postgres://${user}:${password}@127.0.0.1:${port}/${dbName}`);
  } else {
    console.log(`[dev-db] PostgreSQL running on port ${port} (db: ${dbName})`);
  }
  await waitForever(pg);
}

async function safeVersion() {
  return '';
}

function waitForever(pg) {
  return new Promise((resolve) => {
    const shutdown = async () => {
      try { await pg.stop(); } catch {}
      resolve();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
