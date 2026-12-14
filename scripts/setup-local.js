import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from '../src/database-url.js';
import { config } from 'dotenv';

async function password() {
  if (!process.stdin.isTTY) throw new Error('Use an interactive terminal.');
  const silent = new Writable({ write(chunk, encoding, done) { done(); } });
  const rl = createInterface({ input: process.stdin, output: silent, terminal: true });
  process.stdout.write('PostgreSQL password for postgres (hidden): ');
  try {
    return await rl.question('');
  } finally {
    rl.close();
    console.log();
  }
}

async function setup() {
  if (process.env.DATABASE_URL || process.env.TEST_DATABASE_URL) {
    throw new Error('Use a new terminal without DATABASE_URL or TEST_DATABASE_URL.');
  }
  if (existsSync('.env')) {
    const { parsed } = config({ path: '.env', quiet: true });
    for (const target of ['work', 'test']) {
      const url = new URL(databaseUrl(target, parsed ?? {}));
      if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '5433' ||
          url.username === 'USER' || url.password === 'PASSWORD') {
        throw new Error('Check .env locally. Expected localhost:5433 and real credentials.');
      }
    }
    console.log('Existing .env preserved. Using the two configured local databases.');
    return;
  }
  const pass = await password();
  if (!pass) throw new Error('Empty password.');
  const admin = new pg.Client({ host: '127.0.0.1', port: 5433, user: 'postgres', password: pass,
    database: 'postgres', connectionTimeoutMillis: 5000 });
  const work = 'auto_parts_coursework';
  const test = 'auto_parts_coursework_test';
  await admin.connect();
  try {
    for (const name of [work, test]) {
      const result = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
      if (!result.rowCount) {
        await admin.query(name === work ? 'CREATE DATABASE auto_parts_coursework'
          : 'CREATE DATABASE auto_parts_coursework_test');
        console.log('Created', name);
      } else {
        console.log('Already exists', name);
      }
    }
  } finally {
    await admin.end();
  }
  const base = 'postgresql://postgres:' + encodeURIComponent(pass) + '@127.0.0.1:5433/';
  writeFileSync('.env', [
    'DATABASE_URL=' + base + work + '?schema=norm_final',
    'TEST_DATABASE_URL=' + base + test + '?schema=norm_final',
    'COURSE_DB_PASSWORD=' + randomBytes(24).toString('hex'), 'PORT=3000', '',
  ].join('\n'), { flag: 'wx', mode: 0o600 });
  console.log('Local .env created. Keep it private.');
}

setup().catch(error => {
  console.error(error.code === '28P01' ? 'Invalid postgres password. Try again.' :
    error.code === 'ECONNREFUSED' ? 'PostgreSQL is unavailable on 127.0.0.1:5433.' : error.message);
  process.exitCode = 1;
});
