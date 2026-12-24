import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rightsOver, type Account } from '../src/lib/access-rules';

const account = (id: string, role: Account['role'], isBaseAdmin = false): Account => ({ id, role, isBaseAdmin });
const root = account('s', 'super_admin');
const base = account('b', 'admin', true);
const admin = account('a', 'admin');
const user = account('u', 'user');
const nothing = { edit: false, remove: false, resetPassword: false, seePassword: false };

test('super admin manages and resets everyone', () => {
  assert.deepEqual(rightsOver(root, admin), { edit: true, remove: true, resetPassword: true, seePassword: true });
  assert.equal(rightsOver(root, user).resetPassword, true);
});
test('the base admin cannot be deleted, even by the super admin', () => assert.equal(rightsOver(root, base).remove, false));
test('another admin cannot touch the base admin', () => assert.deepEqual(rightsOver(admin, base), nothing));
test('no admin can touch the super admin', () => assert.deepEqual(rightsOver(base, root), nothing));
test('admins manage admins and users but never see or reset passwords', () => {
  assert.deepEqual(rightsOver(base, admin), { edit: true, remove: true, resetPassword: false, seePassword: false });
  assert.deepEqual(rightsOver(admin, user), { edit: true, remove: true, resetPassword: false, seePassword: false });
});
test('a user manages nobody', () => assert.deepEqual(rightsOver(user, admin), nothing));
test('your own account is changed only on My account', () => assert.deepEqual(rightsOver(root, root), nothing));
