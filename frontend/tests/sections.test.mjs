import test from 'node:test';
import assert from 'node:assert/strict';
import { COLLAPSED_KEY, loadCollapsed, setCollapsed } from '../src/utils/sections.js';

const memory = (initial) => {
  const data = new Map(initial ? [[COLLAPSED_KEY, initial]] : []);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
};

test('closed sections are remembered and opened ones forgotten', () => {
  const storage = memory();
  setCollapsed('dash-usb', true, storage);
  setCollapsed('dash-running', true, storage);
  setCollapsed('dash-usb', false, storage);
  assert.deepEqual([...loadCollapsed(storage)], ['dash-running']);
});

test('damaged or foreign stored values open every section', () => {
  assert.equal(loadCollapsed(memory('{nope')).size, 0);
  assert.equal(loadCollapsed(memory('{"a":1}')).size, 0);
  assert.deepEqual([...loadCollapsed(memory('["a",3,null]'))], ['a']);
});
