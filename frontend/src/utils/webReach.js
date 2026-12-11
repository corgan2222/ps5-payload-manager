// Which ports a PC or phone can open: the browser asks each port over the network. The PS5 only
// sees its own loopback, where another listener can answer or a port can be loopback-only.

// Ports browsers refuse to fetch ("bad ports"): https://fetch.spec.whatwg.org/#port-blocking
export const BAD_PORTS = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95,
  101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513,
  514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049,
  3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);

// Loaders run whatever arrives (9020, 9021): never sent a request.
const NEVER = new Set([9020, 9021]);

// The PS5's network address for the check: the page's own host when a PC opened it, else the
// address the PS5 reported (/getip). '' when neither is a network address.
export function reachHost(ip, hostname) {
  const local = (h) => !h || h === 'localhost' || h === '0.0.0.0' || h.startsWith('127.') || h === '[::1]';
  if (!local(hostname)) return hostname;
  return local(ip) ? '' : ip;
}

// The check's result, or null when it does not work in this browser: an ad blocker or a policy can
// refuse every request to another port at once. It works when a port other than the page's own
// answered; otherwise the list stays as the PS5 reported it.
export function usableReach(reach, ownPort) {
  if (!reach) return null;
  for (const [port, state] of reach) if (port !== ownPort && state === 'yes') return reach;
  return null;
}

const defaultFetch = (url, signal) => fetch(url, { mode: 'no-cors', cache: 'no-store', signal });

/**
 * Asks each port for "/" over the network, at most `limit` at a time, each for `timeout` ms.
 * Resolves to port -> 'yes' (an HTTP answer of any kind), 'no' (network error, no answer in time)
 * or 'blocked' (a bad port, not asked). fetcher(url, signal) is fetch for the tests.
 */
export async function checkReach(ports, host, { fetcher = defaultFetch, limit = 6, timeout = 2500 } = {}) {
  const result = new Map();
  const queue = [...new Set(ports)].filter((p) => Number.isInteger(p) && p > 0 && !NEVER.has(p));
  for (const p of queue) if (BAD_PORTS.has(p)) result.set(p, 'blocked');
  const todo = queue.filter((p) => !BAD_PORTS.has(p));
  const worker = async () => {
    while (todo.length) {
      const port = todo.shift();
      // A plain timer, not AbortSignal.timeout: Node does not wait for the latter's timer.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        await fetcher(`http://${host}:${port}/`, controller.signal);
        result.set(port, 'yes');
      } catch {
        result.set(port, 'no');
      } finally {
        clearTimeout(timer);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, todo.length) }, worker));
  return result;
}
