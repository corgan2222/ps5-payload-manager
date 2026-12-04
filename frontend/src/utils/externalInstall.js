// Installs run by other payloads block Payload Manager's own installs until
// they finish. ShadowMountPlus reports its current job on port 10101 and allows
// cross-origin requests, so the page asks it directly.
export const SHADOWMOUNT_PORT = 10101;

export async function fetchShadowMountJob(host, transport = fetch) {
  const response = await transport(`http://${host}:${SHADOWMOUNT_PORT}/api/v1/games/storage/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    cache: 'no-store',
  });
  if (!response.ok) return null;
  const job = await response.json();
  if (!job || job.status !== 0 || !job.active) return null;
  const total = Number(job.total_bytes) || 0;
  const done = Number(job.processed_bytes) || 0;
  const speed = Number(job.speed_bytes_per_second) || 0;
  return {
    operation: String(job.operation || ''),
    title: String(job.title_name || job.title_id || ''),
    percent: Math.max(0, Math.min(100, Number(job.progress_percent) || 0)),
    processed: done,
    total,
    speed,
    remainingSeconds: speed > 0 && total > done ? Math.round((total - done) / speed) : null,
  };
}

export function formatBytes(bytes) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let value = Math.max(0, bytes), unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

// "1:03:56" / "7:05": remaining time like the ShadowMountPlus UI shows it.
export function formatClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}
