import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import Modal from './Modal';

/**
 * Payload Manager restarting into a downloaded update. `state` comes from runSelfRestart
 * (utils/selfRestart.js): { phase: 'restarting' | 'done' | 'failed' | 'timeout', version, message }.
 * While it restarts the dialog cannot be closed; after a failure or timeout it offers "Try again".
 */
export default function SelfRestartDialog({ state, onRetry, onClose }) {
  const { t } = useTranslation();
  if (!state) return null;
  const { phase, version, message } = state;
  const ended = phase === 'failed' || phase === 'timeout';
  const button = "flex-1 py-3 px-4 rounded-xl text-white font-bold uppercase text-sm transition-all focus:outline-none focus:ring-2 focus:ring-ps-blue";
  const icon = phase === 'done' ? <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
    : ended ? <XCircle className="w-8 h-8 text-red-400 shrink-0" />
      : <Loader2 className="w-8 h-8 text-ps-blue animate-spin shrink-0" />;
  const headline = {
    restarting: t("self_restart.restarting", "Restarting into v{{version}}…", { version }),
    done: t("self_restart.done", "v{{version}} is running. Reloading…", { version }),
    failed: t("self_restart.failed", "The update to v{{version}} was not applied", { version }),
    timeout: t("self_restart.timeout", "v{{version}} did not answer within 60 seconds", { version }),
  }[phase];
  const detail = {
    restarting: t("self_restart.restarting_hint", "Payload Manager hands the new version to the ELF loader and starts it. Running payloads keep running. This page reloads by itself."),
    done: '',
    failed: t("self_restart.failed_hint", "This version keeps running. Check the PS5's notifications."),
    timeout: t("self_restart.timeout_hint", "Reload this page in a moment. If Payload Manager stays away, start it again from your ELF loader."),
  }[phase];
  return (
    <Modal
      show
      title={t("self_restart.title", "Payload Manager update")}
      onClose={ended ? onClose : () => { }}
      footer={ended && (
        <div className="flex flex-col sm:flex-row w-full gap-3">
          <button type="button" onClick={onClose} className={`${button} bg-white/5 hover:bg-white/10`}>
            {t("app.buttons.close", "Close")}
          </button>
          <button type="button" autoFocus onClick={onRetry} className={`${button} bg-ps-blue hover:bg-ps-blue/80`}>
            {t("self_restart.retry", "Try again")}
          </button>
        </div>
      )}
    >
      <div className="flex items-start gap-4" role="status" aria-live="polite">
        {icon}
        <div className="space-y-2">
          <p className="text-white font-bold">{headline}</p>
          {message && <p className="text-sm text-red-300">{message}</p>}
          {detail && <p className="text-sm text-zinc-400">{detail}</p>}
        </div>
      </div>
    </Modal>
  );
}
