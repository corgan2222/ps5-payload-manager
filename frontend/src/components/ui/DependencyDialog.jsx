import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import Modal from './Modal';
import PayloadIcon from './PayloadIcon';
import { cn } from '../../utils/helpers';
import { defaultChoice, stateText, vText } from '../../utils/dependencies';
import { fwRange } from '../../utils/firmware';
import { normalizeUrl } from '../../utils/payloadStatus';

const levelBadge = (level, t) => (
  <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider shrink-0",
    level === 'requires' ? "bg-amber-500/15 text-amber-300 border border-amber-500/30" : "bg-white/5 text-zinc-400 border border-white/10")}>
    {level === 'requires' ? t("deps.required", "Required") : t("deps.recommended", "Recommended")}
  </span>
);

/**
 * "This also needs…": what an install brings along. Required items are always part of it
 * (only Cancel leaves them out), recommended ones have a checkbox. An installed copy that is
 * too old or from another source gets an explicit choice: replace it and switch its source,
 * or keep it. Resolves with { key: 'install' | 'replace' | 'keep' | 'skip' } or null.
 */
export default function DependencyDialog({ request, sourceName, firmware, onClose }) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState(() => Object.fromEntries((request?.plan || []).map((it) => [it.key, defaultChoice(it)])));
  if (!request) return null;
  const { entry, plan } = request;
  const set = (key, value) => setChoice((prev) => ({ ...prev, [key]: value }));
  const button = "flex-1 py-3 px-4 rounded-xl text-white font-bold uppercase text-sm transition-all";
  const pill = (active) => cn("px-3 py-2 rounded-lg text-xs font-bold border transition-all text-left",
    active ? "bg-ps-blue border-ps-blue text-white" : "bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10");
  return (
    <Modal
      show
      title={t("deps.title", "This also needs…")}
      onClose={() => onClose(null)}
      footer={
        <div className="flex flex-col sm:flex-row w-full gap-3">
          <button type="button" onClick={() => onClose(null)} className={`${button} bg-white/5 hover:bg-white/10`}>
            {t("app.buttons.cancel", "Cancel")}
          </button>
          <button type="button" autoFocus onClick={() => onClose(choice)} className={`${button} bg-ps-blue hover:bg-ps-blue/80`}>
            {t("deps.confirm", "Continue")}
          </button>
        </div>
      }
    >
      <p className="text-sm text-zinc-400 mb-4">
        {t("deps.intro", "{{name}} works with these payloads. They are installed first.", { name: entry.name || entry.filename })}
      </p>
      <ul className="space-y-2 max-h-[50vh] overflow-y-auto custom-scrollbar text-sm">
        {plan.map((it) => {
          const name = it.target?.name || it.dep.id || `${it.dep.repo}${it.dep.file ? ` · ${it.dep.file}` : ''}`;
          const picked = choice[it.key];
          const replaceable = it.state === 'outdated' || it.state === 'other_source';
          const toggleable = it.level === 'recommends' && it.state === 'install';
          const row = (
            <>
              {toggleable && (
                <input type="checkbox" className="w-5 h-5 shrink-0 accent-ps-blue mt-1" checked={picked === 'install'}
                  onChange={() => set(it.key, picked === 'install' ? 'skip' : 'install')} />
              )}
              <PayloadIcon icon={it.target?.icon} name={it.target?.filename || name} className="w-10 h-10 text-base shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-white font-bold break-words">{name}</span>
                  {levelBadge(it.level, t)}
                </div>
                {it.target && (
                  <div className="text-[11px] font-mono text-zinc-400 break-words">
                    {[vText(it.target.version), sourceName(it.target)].filter(Boolean).join(' · ')}
                  </div>
                )}
                <div className={cn("text-xs mt-0.5", it.state === 'unavailable' ? "text-amber-400" : it.state === 'install' ? "text-emerald-400" : "text-zinc-300")}>
                  {stateText(it, sourceName, t)}
                </div>
                {it.state === 'unavailable' && it.level === 'requires' && (
                  <div className="text-xs text-amber-400 flex items-start gap-1 mt-0.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                    {t("deps.unavailable_required", "{{name}} may not work without it.", { name: entry.name || entry.filename })}
                  </div>
                )}
                {it.catalogBelowMin && (
                  <div className="text-xs text-amber-400 mt-0.5">
                    {t("deps.catalog_below_min", "The list offers {{version}}, older than the needed {{min}}", { version: vText(it.target.version), min: vText(it.dep.min_version) })}
                  </div>
                )}
                {it.fw === false && (
                  <div className="text-xs text-red-400 mt-0.5">
                    {t("deps.fw_unsupported", "Not listed for firmware {{fw}} (supports {{range}})", { fw: firmware, range: fwRange(it.target) })}
                  </div>
                )}
                {it.dep.note && <div className="text-xs text-zinc-500 italic mt-0.5 break-words">{it.dep.note}</div>}
                {replaceable && (
                  <div className="flex flex-col sm:flex-row gap-2 mt-2">
                    <button type="button" className={pill(picked === 'replace')} onClick={() => set(it.key, 'replace')} aria-pressed={picked === 'replace'}>
                      {it.copy?.kind === 'repo' && normalizeUrl(it.copy.source_url) === normalizeUrl(it.target.source_url)
                        ? t("deps.update_to", "Update to {{version}}", { version: vText(it.target.version) })
                        : t("deps.replace", "Replace and switch to {{source}}", { source: sourceName(it.target) })}
                    </button>
                    <button type="button" className={pill(picked === 'keep')} onClick={() => set(it.key, 'keep')} aria-pressed={picked === 'keep'}>
                      {t("deps.keep", "Keep mine")}
                    </button>
                  </div>
                )}
              </div>
            </>
          );
          return (
            <li key={it.key}>
              {toggleable
                ? <label className="flex items-start gap-3 p-3 rounded-xl bg-black/30 border border-white/5 cursor-pointer">{row}</label>
                : <div className="flex items-start gap-3 p-3 rounded-xl bg-black/30 border border-white/5">{row}</div>}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

// Unticked checkboxes for dependency copies nothing else needs, shown in the remove dialog.
export function RemoveDependencies({ candidates, chosenRef }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState(() => new Set());
  if (!candidates.length) return null;
  const toggle = (slot) => {
    const next = new Set(picked);
    if (!next.delete(slot)) next.add(slot);
    chosenRef.current = next;
    setPicked(next);
  };
  return (
    <div className="mt-4">
      <p className="text-sm text-zinc-400 mb-2">{t("deps.remove_also", "Also remove what only this payload needed:")}</p>
      <ul className="space-y-2">
        {candidates.map((it) => (
          <li key={it.slot}>
            <label className="flex items-center gap-3 p-2 rounded-xl bg-black/30 border border-white/5 cursor-pointer text-base">
              <input type="checkbox" className="w-5 h-5 shrink-0 accent-ps-blue" checked={picked.has(it.slot)} onChange={() => toggle(it.slot)} />
              <span className="text-white font-bold break-words">{it.name || it.display_name || it.filename}</span>
              {it.version && <span className="text-xs font-mono text-zinc-400">{vText(it.version)}</span>}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Catalog version, or installed version, or "installed vX → vY" when the catalog is newer.
export function VersionLine({ installed, catalog, newer }) {
  const { t } = useTranslation();
  if (!installed && !catalog) return null;
  if (installed && catalog && newer) {
    return (
      <span className="text-[11px] font-mono text-zinc-400 whitespace-nowrap">
        {t("app.dashboard.installed_version", "Installed: {{version}}", { version: vText(installed) })} → <span className="text-ps-blue font-bold">{vText(catalog)}</span>
      </span>
    );
  }
  return <span className="text-[11px] font-mono text-zinc-400 whitespace-nowrap">{vText(installed || catalog)}</span>;
}
