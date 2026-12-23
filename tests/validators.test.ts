import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settingsInput } from '../src/validators/settings';
import { userInput } from '../src/validators/user';

const user = { id: '', name: 'Asha', mobile: '9000000009', email: 'asha@example.test', password: 'long-enough', role: 'user', isActive: 'false', permissions: [] };

test('blank id means a new user and "false" means inactive', () => {
  const parsed = userInput.parse(user);
  assert.equal(parsed.id, null);
  assert.equal(parsed.isActive, false);
});
test('an admin edits without a password box on the form', () => {
  const { password, ...withoutPassword } = user;
  assert.ok(password);
  assert.equal(userInput.parse({ ...withoutPassword, id: '6f9619ff-8b86-4d01-b42d-00cf4fc964ff' }).password, null);
});
test('unknown permission is refused', () => assert.equal(userInput.safeParse({ ...user, permissions: ['all.everything'] }).success, false));
test('short password and bad mobile are refused', () => {
  assert.equal(userInput.safeParse({ ...user, password: 'short' }).success, false);
  assert.equal(userInput.safeParse({ ...user, mobile: '12345' }).success, false);
});
test('name, email and a 10 digit mobile are required', () => {
  for (const change of [{ name: '' }, { email: '' }, { email: 'a@b' }, { mobile: '' }, { mobile: '98250000001' }]) {
    assert.equal(userInput.safeParse({ ...user, ...change }).success, false);
  }
  assert.equal(userInput.safeParse({ ...user, role: 'super_admin' }).success, false);
});
test('bad GSTIN is refused', () => {
  const settings = { companyName: 'Om Jay', gstin: 'bad', address: '', phone: '', numberPrefix: 'OJC', overdueDays: '30', valueAddAlertDays: '5', jobWorkDueDays: '7' };
  assert.equal(settingsInput.safeParse(settings).success, false);
  assert.equal(settingsInput.safeParse({ ...settings, gstin: '' }).success, true);
});
