// The line under the version in the side menu: the state of the app's own payload list.
import { normalizeUrl, SELF_UPDATE_REPOSITORY_URL } from './payloadStatus.js';
import { formatLocal, localOffsetMinutes } from './syncTime.js';

// Milliseconds of the catalog's "updated" (ISO 8601), or 0 when it has none or a broken one.
export function catalogUpdatedMs(source) {
  const ms = typeof source?.updated === 'string' && source.updated ? Date.parse(source.updated) : NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/**
 * { text, compact, title, sourceId } for the footer, or null when no list is known yet.
 * The NG list (PS5 Payloads (NG)) when it is enabled, else the first list. The date is when the
 * list's content changed ("updated" of the catalog); a catalog without it shows when the PS5
 * fetched it, and the tooltip says so. The tooltip also names the list, its payload count, the
 * fetch time, a failed fetch with its next attempt, and the other lists.
 * fmt: { short(ms), day(ms), long(ms), time(ms) } in the user's locale; t: i18next.
 */
export function catalogFooter(sources = [], t, fmt) {
  if (!sources.length) return null;
  const main = sources.find((s) => normalizeUrl(s.url) === normalizeUrl(SELF_UPDATE_REPOSITORY_URL)) || sources[0];
  const changed = catalogUpdatedMs(main);
  const fetched = main.last_update > 0 ? main.last_update * 1000 : 0;
  const shown = changed || fetched;
  if (!shown) return null;
  const count = (main.payloads || []).length;
  const lines = [changed
    ? t('footer.catalog_changed', '{{name}}: changed {{date}}', { name: main.name, date: fmt.long(changed) })
    : t('footer.catalog_fetched_only', '{{name}}: fetched {{date}} (the list gives no date)', { name: main.name, date: fmt.long(fetched) }),
  t('footer.catalog_count', 'Payloads: {{n}}', { n: String(count) })];
  if (changed && fetched) lines.push(t('footer.catalog_fetched', 'Fetched by the PS5: {{date}}', { date: fmt.long(fetched) }));
  if (main.error) {
    lines.push(main.retry_at > 0
      ? t('footer.catalog_failed_retry', 'Last fetch failed; next attempt {{time}}', { time: fmt.time(main.retry_at * 1000) })
      : t('footer.catalog_failed', 'Last fetch failed'));
  }
  for (const other of sources) {
    if (other === main) continue;
    const ms = catalogUpdatedMs(other) || (other.last_update > 0 ? other.last_update * 1000 : 0);
    if (ms) lines.push(`${other.name}: ${fmt.long(ms)}`);
  }
  return {
    text: t('footer.catalog', 'List {{date}}', { date: fmt.short(shown) }),
    compact: fmt.day(shown),
    title: lines.join('\n'),
    sourceId: main.id,
    stale: Boolean(main.error),
  };
}

// Date formats in the user's locale and the PS5's local time, for catalogFooter. offsetMinutes:
// for tests; otherwise the local offset of each moment (see syncTime.js).
export function footerFormats(locale, offsetMinutes) {
  const make = (options) => (ms) => formatLocal(ms, locale, options, offsetMinutes ?? localOffsetMinutes(ms));
  return {
    short: make({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    day: make({ day: '2-digit', month: '2-digit' }),
    long: make({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
    time: make({ hour: '2-digit', minute: '2-digit' }),
  };
}
