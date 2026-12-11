import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dependenciesOf, findTarget, dependencyState, resolvePlan, planToAsk, defaultChoice,
  neededBy, orphanedDependencies, placeInGroup, groupDependencies, globMatch,
} from '../src/utils/dependencies.js';

const SUM = 'a'.repeat(64);
const LIST = 'https://example.org/list.json';
const OTHER = 'https://example.org/other.json';
const mvfg = { id: 'ps5-mvfg-custom', name: 'ps5-mvfg', filename: 'auto-mvfg120_custom_0.10.elf', version: 'v0.10', checksum: SUM,
  source: 'https://github.com/Swordpdf/ps5-mvfg/releases', fw_min: 400, fw_max: 1040 };
const radio = { id: 'gta6-free-radio-fm', name: 'Free Radio FM', filename: 'gta6-free-radio-fm.elf', version: '1.0',
  recommends: [{ id: 'ps5-mvfg-custom', min_version: '0.10', order: 'before', note: 'for the menu' }] };
const sources = (extra = []) => [
  { id: 'list', name: 'My List', url: LIST, payloads: [mvfg, radio, ...extra] },
  { id: 'other', name: 'Other List', url: OTHER, payloads: [{ ...mvfg, version: '0.12' }] },
];
const atList = (e) => ({ ...e, source_url: LIST });

test('dependencies: requires first, at most 8, malformed items left out, order defaults to before', () => {
  const entry = { recommends: [{ id: 'b' }, { note: 'no target' }, 'x'], requires: [{ id: 'a', order: 'after' }, { repo: 'o/n' }] };
  assert.deepEqual(dependenciesOf(entry).map((d) => [d.level, d.id || d.repo, d.order]),
    [['requires', 'a', 'after'], ['requires', 'o/n', 'before'], ['recommends', 'b', 'before']]);
  assert.equal(dependenciesOf({ requires: Array.from({ length: 12 }, (_, i) => ({ id: `d${i}` })) }).length, 8);
  assert.deepEqual(dependenciesOf({}), []);
});

test('targets: same catalog first, then the others; by repo and file glob, case-insensitive', () => {
  assert.equal(findTarget({ id: 'ps5-mvfg-custom' }, atList(radio), sources()).source_url, LIST);
  assert.equal(findTarget({ id: 'ps5-mvfg-custom' }, { source_url: OTHER }, sources()).version, '0.12');
  assert.equal(findTarget({ repo: 'swordpdf/PS5-MVFG', file: 'AUTO-mvfg120*.elf' }, atList(radio), sources()).id, 'ps5-mvfg-custom');
  assert.equal(findTarget({ repo: 'swordpdf/ps5-mvfg', file: 'other*.elf' }, atList(radio), sources()), null);
  assert.equal(findTarget({ id: 'nowhere' }, atList(radio), sources()), null);
  assert.ok(globMatch('a*.elf', 'A-1.ELF') && !globMatch('a.elf', 'axelf') && globMatch('x(1)*', 'x(1)y'));
});

test('state: v0.10 meets 0.10; older, other-source, local and missing copies', () => {
  const target = findTarget(radio.recommends[0], atList(radio), sources());
  const dep = { min_version: '0.10' };
  const repoCopy = (version, url = LIST) => ({ slot: `repo/ps5-mvfg-custom@${url.length}`, kind: 'repo', id: 'ps5-mvfg-custom', version, source_url: url });
  assert.equal(dependencyState(dep, target, [repoCopy('v0.10')]).state, 'installed');
  assert.equal(dependencyState(dep, target, [repoCopy('0.9')]).state, 'outdated');
  assert.equal(dependencyState(dep, target, [repoCopy('0.12', OTHER)]).state, 'other_source');
  assert.equal(dependencyState(dep, target, [repoCopy('0.8', OTHER)]).state, 'outdated');
  assert.equal(dependencyState(dep, target, [{ slot: 'local/x', kind: 'local', filename: 'x.elf', checksum: SUM }]).state, 'other_source');
  const unknown = dependencyState(dep, target, [{ slot: 'local/m', kind: 'local', filename: 'auto-mvfg120_custom.elf' }]);
  assert.equal(unknown.state, 'other_source'); assert.ok(unknown.versionUnknown);
  assert.equal(dependencyState(dep, target, []).state, 'install');
  assert.equal(dependencyState({ min_version: '0.11' }, target, []).catalogBelowMin, true);
  assert.equal(dependencyState(dep, null, []).state, 'unavailable');
});

test('plan: dependencies first, transitive to depth 3, cycles cut, a target reached twice listed once', () => {
  const e = (id, deps = {}) => ({ id, name: id, filename: `${id}.elf`, version: '1', ...deps });
  const chain = [
    e('a', { requires: [{ id: 'b' }, { id: 'c' }] }),
    e('b', { requires: [{ id: 'c', min_version: '2' }], recommends: [{ id: 'x' }] }),
    e('c', { requires: [{ id: 'd' }, { id: 'a' }] }),
    e('d', { requires: [{ id: 'e' }] }),
    e('e'), e('x', { requires: [{ id: 'missing' }] }),
  ];
  const srcs = [{ id: 's', name: 'S', url: LIST, payloads: chain }];
  const plan = resolvePlan(atList(chain[0]), { sources: srcs });
  assert.deepEqual(plan.map((it) => it.target?.id || it.key), ['d', 'c', 'missing|missing', 'x', 'b']);
  const c = plan.find((it) => it.target?.id === 'c');
  assert.equal(c.dep.min_version, '2'); assert.deepEqual(c.neededBy, ['b', 'a']);
  assert.equal(plan.find((it) => it.key === 'missing|missing').level, 'recommends', 'below a recommendation');
  assert.equal(plan.find((it) => it.key === 'missing|missing').state, 'unavailable');
  assert.ok(!plan.some((it) => it.target?.id === 'e'), 'depth 3 is the limit');
});

test('plan: firmware limits and what is asked on install and on update', () => {
  const plan = resolvePlan(atList(radio), { sources: sources(), items: [], firmware: '11.00' });
  assert.equal(plan.length, 1); assert.equal(plan[0].fw, false); assert.equal(plan[0].level, 'recommends');
  assert.equal(planToAsk(plan).length, 1);
  assert.equal(planToAsk(plan, true).length, 0, 'an update does not ask for a recommendation again');
  const old = resolvePlan(atList(radio), { sources: sources(), items: [{ slot: 's', kind: 'repo', id: 'ps5-mvfg-custom', version: '0.9', source_url: LIST }] });
  assert.equal(planToAsk(old, true).length, 1);
  assert.deepEqual(['install', 'outdated', 'other_source', 'installed'].map((state) => defaultChoice({ state })), ['install', 'replace', 'keep', 'skip']);
});

test('needed by, removal offers and autoload group placement', () => {
  assert.deepEqual(neededBy(atList(mvfg), sources()).map((e) => e.id), ['gta6-free-radio-fm']);
  const items = [
    { slot: 'repo/radio', kind: 'repo', id: 'gta6-free-radio-fm', source_url: LIST, version: '1.0' },
    { slot: 'repo/mvfg', kind: 'repo', id: 'ps5-mvfg-custom', source_url: LIST, version: 'v0.10' },
  ];
  const entryOf = (it) => sources()[0].payloads.map(atList).find((e) => e.id === it.id) || null;
  assert.deepEqual(orphanedDependencies('repo/radio', items, entryOf, sources()).map((it) => it.slot), ['repo/mvfg']);
  const second = { id: 'second', name: 'second', filename: 's.elf', requires: [{ id: 'ps5-mvfg-custom' }] };
  const both = [...items, { slot: 'repo/second', kind: 'repo', id: 'second', source_url: LIST }];
  const entryOf2 = (it) => sources([second])[0].payloads.map(atList).find((e) => e.id === it.id) || null;
  assert.deepEqual(orphanedDependencies('repo/radio', both, entryOf2, sources([second])), [], 'still needed by another payload');
  assert.deepEqual(placeInGroup(['x', 'radio'], 'radio', [{ slot: 'mvfg', order: 'before' }, { slot: 'tail', order: 'after' }, { slot: 'x' }]),
    ['x', 'mvfg', 'radio', 'tail']);
  assert.deepEqual(placeInGroup([], 'radio', [{ slot: 'mvfg', order: 'before' }]), ['mvfg', 'radio']);
  assert.deepEqual(groupDependencies(atList(radio), { sources: sources(), items }), [{ slot: 'repo/mvfg', order: 'before', name: 'ps5-mvfg' }]);
});
