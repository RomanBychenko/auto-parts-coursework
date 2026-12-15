import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createClient } from '../src/db.js';

const db = createClient('work');
const server = createApp(db).listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  for (const path of ['/health', '/products', '/products/search?q=filter',
    '/analytics/categories', '/analytics/top-products', '/analytics/customers']) {
    const result = await fetch('http://127.0.0.1:' + server.address().port + path);
    assert.equal(result.status, 200, path);
    const data = await result.json();
    if (path === '/health') assert.equal(data.database, 'connected');
    else assert.ok(Array.isArray(data.items ?? data));
    console.log('HTTP 200', path);
  }
  console.log('AutoParts verification OK');
} finally {
  server.close();
  await db.$disconnect();
}
