import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allRights, normalizePermissions, PERMISSION_GRID, permsFor, toggleRight } from '../src/lib/permissions';

const sorted = (list: string[]) => [...list].sort();

test('add, edit and delete bring view with them', () => {
  for (const action of ['add', 'edit', 'delete']) {
    assert.deepEqual(sorted(normalizePermissions([`client.${action}`])), sorted(['client.view', `client.${action}`]));
  }
});

test('undo brings do, and any step right brings challan view', () => {
  assert.deepEqual(sorted(normalizePermissions(['step.machine.undo'])), sorted(['challan.view', 'step.machine.do', 'step.machine.undo']));
});

test('refinish undo brings move and view; report view stands alone', () => {
  assert.deepEqual(sorted(normalizePermissions(['refinish.undo'])), sorted(['refinish.view', 'refinish.move', 'refinish.undo']));
  assert.deepEqual(normalizePermissions(['report.view']), ['report.view']);
});

test('rights the screen does not offer are not saved', () => {
  assert.deepEqual(normalizePermissions(['bin.restore', 'fabric.view', 'nonsense']), []);
});

test('unticking view unticks what needs it', () => {
  const next = toggleRight(permsFor('user', ['client.view', 'client.add', 'client.edit']), 'can_view_party');
  assert.equal(next.can_add_party || next.can_edit_party, false);
});

test('unticking do unticks undo but keeps challan view', () => {
  const next = toggleRight(permsFor('user', ['step.stitch.undo']), 'can_add_stitch');
  assert.equal(next.can_reverse_stitch, false);
  assert.equal(next.can_view_challan, true);
});

test('unticking challan view clears every challan and step right', () => {
  const next = toggleRight(allRights(true), 'can_view_challan');
  const left = PERMISSION_GRID.flatMap((g) => g.rights).filter((r) => next[r.key]).map((r) => r.permission);
  assert.ok(left.every((p) => !p.startsWith('challan.') && !p.startsWith('step.')));
  assert.ok(left.includes('client.view') && left.includes('refinish.view'));
});

test('admins have every right, a user with nothing has none', () => {
  assert.ok(Object.values(permsFor('admin', [])).every(Boolean));
  assert.ok(Object.values(permsFor('user', [])).every((v) => !v));
});
