// Перевіряємо ціль до підключення. У помилки не потрапляє вміст URL.
export function databaseUrl(target, env = process.env) {
  if (!['work', 'test'].includes(target)) throw new Error('Unknown database target');
  const test = target === 'test';
  const key = test ? 'TEST_DATABASE_URL' : 'DATABASE_URL';
  const name = test ? 'auto_parts_coursework_test' : 'auto_parts_coursework';
  if (!env[key] || !URL.canParse(env[key])) throw new Error('Check ' + key);
  const url = new URL(env[key]);
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname ||
      url.pathname !== '/' + name || url.search !== '?schema=norm_final' || url.hash) {
    throw new Error(key + ' must point to ' + name + '?schema=norm_final');
  }
  return url.href;
}
