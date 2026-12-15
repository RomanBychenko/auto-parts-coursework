import { createClient } from './db.js';
import { createApp } from './app.js';

const db = createClient('work');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
await db.products.count();
const server = createApp(db).listen(port, host, () => {
  console.log('AutoParts Store: http://' + host + ':' + port);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => db.$disconnect()));
}
