import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronDown, ChevronUp, CloudDownload, PackageOpen } from 'lucide-react';
import { cn } from '../../utils/helpers';
import { STARTER_PACKS, resolvePack } from '../../utils/starterPacks';
import PayloadIcon from './PayloadIcon';

// Curated sets for people who do not know what to install: one button installs
// what is still missing. Collapses by itself once every pack is complete.
export default function StarterPacks({ findEntry, items, firmware, onInstall, onSelect }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(() => localStorage.getItem('starterPacksOpen'));
  const text = {
    essentials: [t("starter.essentials.name", "Essentials"), t("starter.essentials.desc", "Kernel patches, automatic game mounting and file access. Load only one kstuff at a time.")],
    saves: [t("starter.saves.name", "Backup & saves"), t("starter.saves.desc", "Get save games, game dumps and files off the console.")],
    comfort: [t("starter.comfort.name", "Comfort & maintenance"), t("starter.comfort.desc", "Keep the console cool, tidy and free of update prompts.")],
    developer: [t("starter.developer.name", "Developer"), t("starter.developer.desc", "Logs, a shell and a debugger for writing your own payloads.")],
  };
  const packs = STARTER_PACKS.map((p) => resolvePack(p, findEntry, items, firmware)).filter((p) => p.list.length > 1);
  if (!packs.length) return null;
  const isOpen = open === null ? packs.some((p) => p.missing.length) : open === '1';
  const toggle = () => { const next = isOpen ? '0' : '1'; localStorage.setItem('starterPacksOpen', next); setOpen(next); };
  const installAll = async (pack) => {
    setBusy(pack.key);
    for (const entry of pack.missing) await onInstall(entry, entry.source_id, entry.source_url);
    setBusy(null);
  };
  return (
    <section className="glass-card rounded-ps-2xl border-white/10 p-4 md:p-6">
      <button type="button" onClick={toggle} className="w-full flex items-center justify-between gap-3 text-left">
        <span className="flex items-center gap-3 min-w-0">
          <PackageOpen className="w-6 h-6 text-ps-blue shrink-0" />
          <span className="min-w-0">
            <span className="block text-lg md:text-xl font-extrabold text-white">{t("starter.title", "Starter packs")}</span>
            <span className="block text-xs md:text-sm text-zinc-500">{t("starter.subtitle", "Not sure what to install? Start with one of these sets.")}</span>
          </span>
        </span>
        {isOpen ? <ChevronUp className="w-5 h-5 text-zinc-500 shrink-0" /> : <ChevronDown className="w-5 h-5 text-zinc-500 shrink-0" />}
      </button>
      {isOpen && (
        <div className="grid gap-4 mt-5 grid-cols-1 lg:grid-cols-2 2xl:grid-cols-4">
          {packs.map((pack) => (
            <div key={pack.key} className="flex flex-col rounded-2xl bg-black/30 border border-white/5 p-4">
              <div className="text-white font-extrabold">{text[pack.key]?.[0] || pack.key}</div>
              <p className="text-xs text-zinc-400 mt-1 mb-3">{text[pack.key]?.[1]}</p>
              <ul className="space-y-1.5 flex-1">
                {pack.list.map(({ entry, installed }) => (
                  <li key={entry.id}>
                    <button type="button" onClick={() => onSelect(entry)} title={entry.description}
                      className="w-full flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white/5 text-left">
                      <PayloadIcon icon={entry.icon} name={entry.filename} className="w-8 h-8 text-sm shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-white font-bold truncate">{entry.name}</span>
                        <span className="block text-[11px] text-zinc-500 truncate">{entry.description}</span>
                      </span>
                      {installed && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" disabled={!pack.missing.length || busy !== null} onClick={() => installAll(pack)}
                className={cn("mt-4 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-bold text-xs uppercase transition-all",
                  pack.missing.length ? "bg-ps-blue hover:bg-ps-blue/80 text-white disabled:opacity-50" : "bg-emerald-500/10 text-emerald-400")}>
                {pack.missing.length ? (
                  <><CloudDownload className="w-4 h-4" />{t("starter.install", "Install {{n}} missing", { n: pack.missing.length })}</>
                ) : (
                  <><CheckCircle2 className="w-4 h-4" />{t("starter.complete", "All installed")}</>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
