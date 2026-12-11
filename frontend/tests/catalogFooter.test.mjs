import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { catalogFooter, catalogUpdatedMs } from '../src/utils/catalogFooter.js';

const NG = 'https://corgan2222.github.io/PS5-Repository-List/json/payload_all.json';
const t = (key, fallback, values = {}) => fallback.replace(/{{(\w+)}}/g, (_, k) => values[k]);
const iso = (ms) => new Date(ms).toISOString();
const fmt = { short: (ms) => `S${iso(ms)}`, day: (ms) => `D${iso(ms).slice(5, 10)}`, long: (ms) => `L${iso(ms)}`, time: (ms) => `T${iso(ms).slice(11, 16)}` };
const fetched = Date.parse('2026-12-11T14:00:00Z') / 1000;
const ng = { id: 'ng', name: 'PS5 Payloads (NG)', url: NG, updated: '2026-12-11T13:43:00Z', last_update: fetched, payloads: [{}, {}] };
const official = { id: 'default', name: 'Official Repository', url: 'https://example.invalid/payloads.json', updated: '', last_update: fetched - 3600, payloads: [{}] };

test('the date of the list when the catalog gives one, with name, count and fetch time in the tooltip', () => {
  const line = catalogFooter([ng], t, fmt);
  assert.equal(line.text, 'List S2026-12-11T13:43:00.000Z');
  assert.equal(line.compact, 'D12-11');
  assert.equal(line.title, 'PS5 Payloads (NG): changed L2026-12-11T13:43:00.000Z\nPayloads: 2\nFetched by the PS5: L2026-12-11T14:00:00.000Z');
  assert.equal(line.stale, false);
});

test('without a date in the catalog: the fetch time, marked as such', () => {
  const line = catalogFooter([{ ...ng, updated: '' }], t, fmt);
  assert.equal(line.text, 'List S2026-12-11T14:00:00.000Z');
  assert.match(line.title, /^PS5 Payloads \(NG\): fetched L2026-12-11T14:00:00\.000Z \(the list gives no date\)/);
  assert.equal(catalogUpdatedMs({ updated: 'yesterday' }), 0);
  assert.equal(catalogFooter([{ ...ng, updated: '', last_update: 0 }], t, fmt), null);
  assert.equal(catalogFooter([], t, fmt), null);
});

test('several lists: the NG list is shown, the others are in the tooltip', () => {
  const line = catalogFooter([official, ng], t, fmt);
  assert.equal(line.sourceId, 'ng');
  assert.ok(line.title.endsWith('\nOfficial Repository: L2026-12-11T13:00:00.000Z'), line.title);
  // Without the NG list the first one stands in.
  assert.equal(catalogFooter([official], t, fmt).sourceId, 'default');
});

test('PS5 local time: a UTC JavaScript zone with an offset of +60 minutes gives 15:10, German and English', () => {
  // Run in a child process whose zone is UTC, like the PS5 browser's formatter.
  const code = `import { footerFormats } from './src/utils/catalogFooter.js';
    import { formatLocal, formatClockTime } from './src/utils/syncTime.js';
    const ms = Date.parse('2026-12-11T14:10:46Z');
    console.log(JSON.stringify([footerFormats('de-DE', 60).short(ms), footerFormats('en-US', 60).short(ms),
      footerFormats('de-DE', 60).time(ms), formatLocal(ms, 'de-DE', { hour: '2-digit', minute: '2-digit' }, 60), formatClockTime(ms / 1000)]));`;
  const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code],
    { cwd: new URL('../', import.meta.url), env: { ...process.env, TZ: 'UTC' }, encoding: 'utf8' }));
  assert.match(out[0], /11\.12\..*15:10/);
  assert.match(out[1], /12\/11.*03:10\s?PM/);
  assert.equal(out[2], '15:10');
  assert.equal(out[3], '15:10');
  assert.equal(out[4], '14:10', 'the Date fields themselves stay UTC in a UTC zone');
  // Without an explicit offset the Date fields decide: Europe/Berlin in winter is +60.
  const berlin = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { footerFormats } from './src/utils/catalogFooter.js';
     Date.prototype.toLocaleString = function (l, o) { return Intl.DateTimeFormat(l, { ...o }).format(this); };
     console.log(footerFormats('de-DE').time(Date.parse('2026-12-11T14:10:46Z')));`],
  { cwd: new URL('../', import.meta.url), env: { ...process.env, TZ: 'Europe/Berlin' }, encoding: 'utf8' }).trim();
  assert.equal(berlin, '15:10');
});

test('a failed fetch shows the cached list with its next attempt', () => {
  const retry = Date.parse('2026-12-11T14:05:00Z') / 1000;
  const line = catalogFooter([{ ...ng, error: true, stale: true, retry_at: retry }], t, fmt);
  assert.equal(line.stale, true);
  assert.ok(line.title.includes('Last fetch failed; next attempt T14:05'), line.title);
  assert.ok(catalogFooter([{ ...ng, error: true }], t, fmt).title.includes('Last fetch failed'));
});
