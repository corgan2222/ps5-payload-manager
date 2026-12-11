// Stopping a process: success only when Payload Manager says it is gone. A process that outlived
// SIGKILL (a stopped one can) answers 409 with its state.

/** { ok, state, message } for one pid; fetcher is mutationFetch. */
export async function killProcess(pid, fetcher, options = {}) {
  const res = await fetcher(`/process_kill?pid=${pid}`, options);
  const data = await res.json().catch(() => null);
  return { ok: Boolean(res.ok && data?.ok !== false), state: typeof data?.state === 'string' ? data.state : '', message: data?.message || '' };
}

/** The error text for a failed stop: the state when the process is still there. */
export function killErrorText(t, name, result) {
  return result?.state
    ? t('process.still_there', '{{name}} did not end: still there, state {{state}}', { name, state: result.state })
    : t('active_processes.kill_failed', 'Failed to kill {{name}}', { name });
}
