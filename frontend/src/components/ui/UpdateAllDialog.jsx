import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';
import { cn, cleanDisplayName } from '../../utils/helpers';
import Modal from './Modal';
import PayloadIcon from './PayloadIcon';

const STATUS_ICON = {
  waiting: <Circle className="w-4 h-4 text-zinc-600" />,
  running: <Loader2 className="w-4 h-4 text-ps-blue animate-spin" />,
  ok: <CheckCircle2 className="w-4 h-4 text-emerald-400" />,
  failed: <XCircle className="w-4 h-4 text-red-400" />,
};

/**
 * "Update all": first lists what will change (name, old -> new version), then shows each
 * payload's progress while they run one after another, and at the end how many worked.
 * `run` is { list, status: { key: 'waiting' | 'running' | 'ok' | 'failed' }, phase: 'confirm' | 'running' | 'done' }.
 */
export default function UpdateAllDialog({ run, onStart, onClose }) {
  const { t } = useTranslation();
  if (!run) return null;
  const { list, status, phase } = run;
  const finished = list.filter((u) => status[u.key] === 'ok' || status[u.key] === 'failed').length;
  const ok = list.filter((u) => status[u.key] === 'ok').length;
  const button = "flex-1 py-3 px-4 rounded-xl text-white font-bold uppercase text-sm transition-all focus:outline-none focus:ring-2 focus:ring-ps-blue disabled:opacity-40";
  const statusText = {
    waiting: t("update_all.waiting", "Waiting"),
    running: t("update_all.running", "Updating…"),
    ok: t("update_all.ok", "Updated"),
    failed: t("update_all.failed", "Not updated"),
  };
  return (
    <Modal
      show
      title={t("app.dashboard.update_all", "Update all")}
      onClose={phase === 'running' ? () => { } : onClose}
      footer={phase === 'confirm' ? (
        <div className="flex flex-col sm:flex-row w-full gap-3">
          <button type="button" onClick={onClose} className={`${button} bg-white/5 hover:bg-white/10`}>
            {t("app.buttons.cancel", "Cancel")}
          </button>
          <button type="button" autoFocus onClick={onStart} className={`${button} bg-ps-blue hover:bg-ps-blue/80`}>
            {t("update_all.start", "Update {{n}} now", { n: list.length })}
          </button>
        </div>
      ) : (
        <button type="button" autoFocus={phase === 'done'} disabled={phase !== 'done'} onClick={onClose} className={`${button} bg-white/5 hover:bg-white/10`}>
          {t("app.buttons.close", "Close")}
        </button>
      )}
    >
      <p className="text-sm text-zinc-400 mb-4">
        {phase === 'confirm'
          ? t("update_all.intro", "These installed payloads are updated one after another. A payload that needs more asks first. Files on USB stay as they are.")
          : phase === 'running'
            ? t("update_all.progress", "{{done}} of {{total}} done", { done: finished, total: list.length })
            : t("update_all.summary", "Updated: {{ok}} · Not updated: {{failed}}", { ok, failed: list.length - ok })}
      </p>
      {phase !== 'confirm' && (
        <div className="h-2 bg-white/5 rounded-full overflow-hidden mb-4">
          <div className="h-full bg-ps-blue transition-all duration-500" style={{ width: `${list.length ? (finished / list.length) * 100 : 0}%` }} />
        </div>
      )}
      <ul className="space-y-2 max-h-[45vh] overflow-y-auto custom-scrollbar text-sm">
        {list.map(({ key, payload, from }) => (
          <li key={key} className="flex items-center gap-3 p-3 rounded-xl bg-black/30 border border-white/5">
            <PayloadIcon icon={payload.icon} name={payload.filename} className="w-9 h-9 text-base shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-white font-bold truncate">{cleanDisplayName(payload.name, payload.version) || payload.filename}</div>
              <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                <span>{from || '?'}</span>
                <ArrowRight className="w-3 h-3 shrink-0 text-ps-blue" />
                <span className="text-zinc-200">{payload.version}</span>
              </div>
            </div>
            {phase !== 'confirm' && (
              <span className={cn("inline-flex items-center gap-1.5 text-xs shrink-0",
                status[key] === 'failed' ? "text-red-300" : status[key] === 'ok' ? "text-emerald-300" : "text-zinc-400")}>
                {STATUS_ICON[status[key]]}{statusText[status[key]]}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
