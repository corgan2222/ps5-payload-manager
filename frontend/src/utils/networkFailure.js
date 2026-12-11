// Whether a rejection is only a failed network request: the browser could not reach the PS5, or something
// between page and PS5 cancelled the request. A browser extension that wraps window.fetch can leave such a
// rejection unhandled inside its own code, and the PS5 going to rest mode does the same to every request
// in flight. Neither is a crash of the page, so the page does not show its error screen for them.
const NETWORK_MESSAGES = /failed to fetch|networkerror when attempting to fetch|load failed|network request failed|the network connection was lost|err_blocked_by_client|err_internet_disconnected|err_network_changed/i

export function isNetworkFailure(reason) {
  if (!reason || typeof reason !== 'object') return false
  if (reason.name === 'AbortError') return true
  return reason.name === 'TypeError' && NETWORK_MESSAGES.test(String(reason.message || ''))
}
