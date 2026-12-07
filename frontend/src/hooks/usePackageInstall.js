import { useCallback, useEffect, useRef, useState } from 'react';
import { installPackage, packageStatus } from '../utils/packageApi';
import { downloadProgress, installRequest } from '../utils/packages';

const POLL_MS = 500;

/**
 * One package install at a time: starts it, follows GET /package_status and
 * reports the end. The dialog can be hidden while the install keeps running.
 */
export default function usePackageInstall({ onDone, onError }) {
  const [job, setJob] = useState(null); // { pkg, elf, status, progress, open }
  const callbacks = useRef({ onDone, onError });
  useEffect(() => { callbacks.current = { onDone, onError }; }, [onDone, onError]);
  const jobRef = useRef(null);
  useEffect(() => { jobRef.current = job; }, [job]);

  const running = Boolean(job);
  const jobKey = job ? `${job.pkg.id}|${job.elf}` : null;

  useEffect(() => {
    if (!jobKey) return undefined;
    let previous = null;
    let stopped = false;
    const timer = setInterval(async () => {
      const status = await packageStatus();
      // A status left over from an earlier install names another package.
      if (stopped || !status || (status.id && status.id !== jobRef.current?.pkg.id)) return;
      const now = Date.now();
      const progress = downloadProgress(status, previous, now);
      previous = { bytes: progress.bytes, at: now };
      if (status.state === 'done' || status.state === 'error') {
        stopped = true;
        clearInterval(timer);
        const current = jobRef.current;
        setJob(null);
        if (current && status.state === 'done') callbacks.current.onDone(current.pkg, current.elf);
        else if (current) callbacks.current.onError(current.pkg, status.message || '');
        return;
      }
      setJob((current) => current && { ...current, status, progress });
    }, POLL_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [jobKey]);

  const start = useCallback(async (pkg, elf = '') => {
    if (running) return;
    const result = await installPackage(installRequest(pkg, elf));
    if (!result.ok) {
      callbacks.current.onError(pkg, result.message);
      return;
    }
    setJob({ pkg, elf, status: { state: 'space' }, progress: null, open: true });
  }, [running]);

  // The backend has no cancel route: closing the dialog only hides it, the install goes on.
  const hide = useCallback(() => setJob((current) => current && { ...current, open: false }), []);
  const show = useCallback(() => setJob((current) => current && { ...current, open: true }), []);

  return { job, start, hide, show };
}
