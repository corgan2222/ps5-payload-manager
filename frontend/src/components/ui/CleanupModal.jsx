import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Trash2 } from 'lucide-react';
import Modal from './Modal';
import PayloadIcon from './PayloadIcon';

// Offers to swap local copies for the repository version of the same payload.
// Copies that look newer than the catalog start unticked.
export default function CleanupModal({ candidates, sourceName, onClose, onReplace, onDelete }) {
  const { t } = useTranslation();
  const [skipped, setSkipped] = useState(null); // slots the user unticked; null = defaults
  if (!candidates) return null;
  const off = skipped || new Set(candidates.filter((c) => c.localNewer).map((c) => c.local.slot));
  const chosen = candidates.filter((c) => !off.has(c.local.slot));
  const toggle = (slot) => {
    const next = new Set(off);
    if (!next.delete(slot)) next.add(slot);
    setSkipped(next);
  };
  const button = "flex-1 py-3 px-4 rounded-xl text-white font-bold uppercase text-sm transition-all";
  return (
    <Modal
      show
      title={t("cleanup.title", "Clean up local copies")}
      onClose={onClose}
      footer={
        <div className="flex flex-col sm:flex-row w-full gap-3">
          <button type="button" onClick={onClose} className={`${button} bg-white/5 hover:bg-white/10`}>
            {t("app.buttons.cancel", "Cancel")}
          </button>
          <button type="button" disabled={!chosen.length} onClick={() => onReplace(chosen)}
            className={`${button} bg-ps-blue hover:bg-ps-blue/80 disabled:opacity-40`}>
            {t("cleanup.replace", "Replace {{n}}", { n: chosen.length })}
          </button>
        </div>
      }
    >
      <p className="text-sm text-zinc-400 mb-4">
        {t("cleanup.intro", "These payloads were added by hand, but a repository offers them too. The repository copy is checked for integrity and gets updates; autoload and favorites follow the swap.")}
      </p>
      <p className="text-sm text-emerald-400 mb-4">
        {t("cleanup.note", "Nothing else changes: your payloads, settings and autoload order stay as they are.")}
      </p>
      <ul className="space-y-2 max-h-[45vh] overflow-y-auto custom-scrollbar text-sm">
        {candidates.map((c) => (
          <li key={c.local.slot} className="flex items-stretch gap-2">
            <label className="flex-1 min-w-0 flex items-center gap-3 p-3 rounded-xl bg-black/30 border border-white/5 cursor-pointer">
              <input type="checkbox" className="w-5 h-5 shrink-0 accent-ps-blue" checked={!off.has(c.local.slot)} onChange={() => toggle(c.local.slot)} />
              <PayloadIcon icon={c.entry.icon} name={c.entry.filename} className="w-10 h-10 text-base shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-white font-bold truncate">{c.entry.name}</div>
                <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono text-zinc-400">
                  <span className="break-all">{c.local.filename}</span>
                  <ArrowRight className="w-3 h-3 shrink-0 text-ps-blue" />
                  <span className="break-all text-zinc-200">{c.entry.version || c.entry.filename} · {sourceName(c.entry)}</span>
                </div>
                {/* what the swap does to this payload */}
                <div className="text-[11px] text-emerald-400 mt-1">
                  {c.installed
                    ? t("cleanup.already", "Already installed from the repository. Only your extra copy is removed.")
                    : t("cleanup.switch", "Switches to the repository version, which then updates automatically.")}
                </div>
                {c.localNewer && (
                  <div className="text-[11px] text-amber-400 mt-1">
                    {t("cleanup.local_newer", "Your copy looks newer ({{version}}) than the repository version.", { version: c.localVersion })}
                  </div>
                )}
              </div>
            </label>
            {/* no replacement wanted: just delete the local copy */}
            <button type="button" onClick={() => onDelete(c)} title={t("app.dashboard.removePayload", "Remove Payload")} aria-label={t("app.dashboard.removePayload", "Remove Payload")}
              className="shrink-0 px-3 rounded-xl bg-black/30 border border-white/5 text-zinc-500 hover:text-red-400 hover:border-red-500/40">
              <Trash2 className="w-5 h-5" />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
