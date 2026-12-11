// Every time the app shows goes through here. The PS5 browser formats dates with
// toLocaleString in UTC, while its Date fields (getHours, getTimezoneOffset) are in the
// PS5's local time. So a time is shifted by the local offset and then formatted as UTC:
// the same local time on the PS5 and in a desktop browser.

// Minutes east of UTC at that moment, from the Date fields (right on the PS5 too).
export const localOffsetMinutes = (ms) => -new Date(ms).getTimezoneOffset()

const pad = value => String(value).padStart(2, '0')

// Local date and time parts of a moment: { year, month, day, hours, minutes, seconds }.
export function localFields(ms, offsetMinutes = localOffsetMinutes(ms)) {
  const d = new Date(ms + offsetMinutes * 60000)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hours: d.getUTCHours(), minutes: d.getUTCMinutes(), seconds: d.getUTCSeconds() }
}

/**
 * A moment (ms) in the user's language and the PS5's local time. options as for toLocaleString
 * (without timeZone). When the browser cannot format, "2026-12-11 15:10" style numbers stand in.
 */
export function formatLocal(ms, locale, options = {}, offsetMinutes = localOffsetMinutes(ms)) {
  const shifted = new Date(ms + offsetMinutes * 60000)
  try {
    return shifted.toLocaleString(locale, { ...options, timeZone: 'UTC' })
  } catch {
    const f = localFields(ms, offsetMinutes)
    const date = options.year ? `${f.year}-${pad(f.month)}-${pad(f.day)}` : options.month || options.day ? `${pad(f.month)}-${pad(f.day)}` : ''
    const time = options.hour || options.minute ? `${pad(f.hours)}:${pad(f.minutes)}` : ''
    return [date, time].filter(Boolean).join(' ')
  }
}

export function formatSyncTime(unixSeconds, locale, useLocalFields = false) {
  const date = new Date(unixSeconds * 1000)
  if (!useLocalFields) return date.toLocaleString(locale)
  // Older PS5 WebKit formats locale dates in UTC. Read local fields directly.
  const f = localFields(unixSeconds * 1000)
  return `${f.year}-${pad(f.month)}-${pad(f.day)} ${pad(f.hours)}:${pad(f.minutes)}:${pad(f.seconds)}`
}

// Time of day only ("14:05"), from local fields, the same on every browser.
export function formatClockTime(unixSeconds) {
  const f = localFields(unixSeconds * 1000)
  return `${pad(f.hours)}:${pad(f.minutes)}`
}
