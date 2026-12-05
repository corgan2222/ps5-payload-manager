// Firmware numbers: the console reports "10.01"; catalogs carry major*100+minor
// (fw_min/fw_max, 1001), where 0 means no limit is known.
export const fwNumber = (text) => {
  const m = /^(\d+)\.(\d+)/.exec(text || '');
  return m ? Number(m[1]) * 100 + Number(m[2]) : 0;
};

export const fwText = (n) => (n > 0 ? `${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}` : '');

// "4.03 – 10.40", "4.03+", "≤ 10.40" or '' when the catalog states no range.
export function fwRange(payload) {
  const min = fwText(payload?.fw_min), max = fwText(payload?.fw_max);
  if (min && max) return min === max ? min : `${min} – ${max}`;
  return min ? `${min}+` : max ? `≤ ${max}` : '';
}

// true/false when the catalog states a range and the console firmware is known, else null.
export function fwSupported(payload, firmware) {
  const fw = fwNumber(firmware), min = payload?.fw_min || 0, max = payload?.fw_max || 0;
  if (!fw || (!min && !max)) return null;
  return (!min || fw >= min) && (!max || fw <= max);
}
