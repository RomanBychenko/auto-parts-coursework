import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseUrl } from '../../src/database-url.js';

const work = 'postgresql://localhost:5433/auto_parts_coursework?schema=norm_final';
const testDb = work.replace('coursework?', 'coursework_test?');
const env = { DATABASE_URL: work, TEST_DATABASE_URL: testDb };

test('Work and test use different databases', () => {
  assert.equal(databaseUrl('work', env), work);
  assert.equal(databaseUrl('test', env), testDb);
});
test('A test never falls back to the work URL', () => {
  assert.throws(() => databaseUrl('test', { DATABASE_URL: work }), /TEST_DATABASE_URL/);
  assert.throws(() => databaseUrl('test', { TEST_DATABASE_URL: work }), /TEST_DATABASE_URL/);
});
test('A laboratory database is rejected before connecting', () => {
  const old = work.replace('coursework', 'lab6_recovery');
  assert.throws(() => databaseUrl('work', { DATABASE_URL: old }), /DATABASE_URL/);
});
test('Neither public nor a second schema argument is allowed', () => {
  for (const value of [work.replace('norm_final', 'public'), work + '&schema=public']) {
    assert.throws(() => databaseUrl('work', { DATABASE_URL: value }), /DATABASE_URL/);
  }
});
