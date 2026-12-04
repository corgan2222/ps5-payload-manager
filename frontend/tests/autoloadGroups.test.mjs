import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGroups, serializeGroups, cleanGroupName } from '../src/utils/autoloadGroups.js';

test('groups round-trip through the CSV form, with the startup flag and delays', () => {
  const csv = '[Developer]*,repo/ftpsrv@e8,!2000,repo/shsrv@e8,[GTA VI],/mnt/usb0/vi-patch.elf';
  const groups = parseGroups(csv);
  assert.deepEqual(groups, [
    { name: 'Developer', autostart: true, entries: ['repo/ftpsrv@e8', '!2000', 'repo/shsrv@e8'] },
    { name: 'GTA VI', autostart: false, entries: ['/mnt/usb0/vi-patch.elf'] },
  ]);
  assert.equal(serializeGroups(groups), csv);
});

test('names cannot break the format; entries before the first group and unnamed groups are dropped', () => {
  assert.equal(cleanGroupName(' a,[b]*\n c '), 'a b c');
  assert.deepEqual(parseGroups('orphan,[A],x'), [{ name: 'A', autostart: false, entries: ['x'] }]);
  assert.equal(serializeGroups([{ name: ' , ', autostart: true, entries: ['x'] }, { name: 'B', autostart: false, entries: [] }]), '[B]');
  assert.deepEqual(parseGroups(''), []);
});
