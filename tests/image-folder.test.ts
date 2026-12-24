import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOLDER, matchKey } from '../src/lib/image-folder';
import { imageFolderInput } from '../src/validators/image-folder';

const SHAPE = /^designs\/[0-9a-f]+\/photo\.jpg$/;

test('a key is accepted with or without one outlet folder', () => {
  assert.equal(matchKey('designs/ab/photo.jpg', SHAPE)?.folder, null);
  assert.equal(matchKey('3f2b-9_A/designs/ab/photo.jpg', SHAPE)?.folder, '3f2b-9_A');
});

test('traversal and other prefixes are refused', () => {
  for (const key of ['../designs/ab/photo.jpg', './designs/ab/photo.jpg', '/designs/ab/photo.jpg', 'a/b/designs/ab/photo.jpg',
    'a b/designs/ab/photo.jpg', `${'a'.repeat(65)}/designs/ab/photo.jpg`, 'a/designs/ab/../photo.jpg', 'designs/ab/photo.jpg/x']) {
    assert.equal(matchKey(key, SHAPE), null, key);
  }
});

test('the folder field takes letters, digits, hyphen and underscore up to 64, or nothing', () => {
  assert.equal(imageFolderInput.parse({ outletId: '  ' }).outletId, null);
  assert.equal(imageFolderInput.parse({ outletId: ' Shop_1-a ' }).outletId, 'Shop_1-a');
  for (const outletId of ['a/b', '..', 'a b', 'a'.repeat(65)]) assert.equal(imageFolderInput.safeParse({ outletId }).success, false);
  assert.ok(FOLDER.test('6b1f0c2e-1111-2222-3333-444455556666'));
});
