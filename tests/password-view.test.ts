import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openPassword, sealPassword } from '../src/lib/password-view';

test('a kept password reads back only with the same key', () => {
  process.env.PASSWORD_VIEW_KEY = 'first key';
  const sealed = sealPassword('secret-pass-1')!;
  assert.ok(!sealed.includes('secret'));
  assert.equal(openPassword(sealed), 'secret-pass-1');
  process.env.PASSWORD_VIEW_KEY = 'another key';
  assert.equal(openPassword(sealed), null);
});

test('without a key nothing is kept or shown', () => {
  delete process.env.PASSWORD_VIEW_KEY;
  assert.equal(sealPassword('secret-pass-1'), null);
  assert.equal(openPassword('anything'), null);
});
