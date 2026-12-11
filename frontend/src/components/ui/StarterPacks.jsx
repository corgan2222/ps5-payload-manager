import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronDown, ChevronUp, CloudDownload, Layers, PackageOpen, Star } from 'lucide-react';
import { cn, middleClick, parsePayloadName } from '../../utils/helpers';
import { compareVersions } from '../../utils/versions';
import { VersionLine } from './DependencyDialog';
import { STARTER_PACKS, resolvePack } from '../../utils/starterPacks';
import PayloadIcon from './PayloadIcon';
import GithubIcon from './GithubIcon';
import { getRepoUrl } from '../../utils/payloadStatus';

// Curated sets for people who do not know what to install: one button installs
// what is still missing and puts the pack into an autoload group of its name
// (not loaded at startup). Collapses by itself once every pack is done.
export default function StarterPacks({ findEntry, items, firmware, groupNames = [], onInstallPack, onSelect, onOpenRepo, isRunning = () => false }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(() => localStorage.getItem('starterPacksOpen'));
  const text = {
    basis: [t("starter.basis.name", "Basics"), t("starter.basis.desc", "Kernel patches, game mounting and the helpers most setups run. Load only one kstuff at a time.")],
    files: [t("starter.files.name", "Files"), t("starter.files.desc", "Send games and packages from a PC and manage files in the browser.")],
    saves: [t("starter.saves.name", "Backup & saves"), t("starter.saves.desc", "Get save games, game dumps and files off the PS5.")],
    comfort: [t("starter.comfort.name", "Comfort & maintenance"), t("starter.comfort.desc", "Keep the PS5 cool, tidy and free of update prompts.")],
    developer: [t("starter.developer.name", "Developer"), t("starter.developer.desc", "Logs, a shell and a debugger for writing your own payloads.")],
    gta: ['GTA VI', t("starter.gta.desc", "Patches and frame generation for GTA VI (PPSA38500).")],
    gta_radio: ['GTAVI - Free Radio FM', t("starter.gta_radio.desc", "Free Radio FM for GTA VI (PPSA38500) together with ps5-mvfg 0.10 and its auto-launcher, which waits for the game.")],
  };
  const packs = STARTER_PACKS.map((p) => resolvePack(p, findEntry, items, firmware)).filter((p) => p.list.length > 1)
    .map((p) => ({ ...p, name: text[p.key][0], done: !p.missing.length && groupNames.includes(text[p.key][0]) }));
  if (!packs.length) return null;
  const isOpen = open === null ? packs.some((p) => !p.done) : open === '1';
  const toggle = () => { const next = isOpen ? '0' : '1'; localStorage.setItem('starterPacksOpen', next); setOpen(next); };
  const installAll = async (pack) => {
    setBusy(pack.key);
    await onInstallPack(pack, pack.name);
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
        <div className="grid gap-4 mt-5 grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3">
          {packs.map((pack) => (
            <div key={pack.key} className="flex flex-col rounded-2xl bg-black/30 border border-white/5 p-4">
              <div className="text-white font-extrabold">{pack.name}</div>
              <p className="text-xs text-zinc-400 mt-1 mb-3">{text[pack.key]?.[1]}</p>
              <ul className="space-y-1.5 flex-1">
                {pack.list.map(({ entry, installed, slot }) => {
                  // Installed copy's version, and whether the catalog has a newer one.
                  const copy = items.find((i) => i.slot === slot);
                  const have = copy ? copy.version || parsePayloadName(copy.filename).version || '' : '';
                  const newer = Boolean(have && entry.version && compareVersions(entry.version, have) > 0);
                  // 'yes': runs (installed, or sent to the ELF loader directly without a copy here);
                  // 'maybe': a process runs whose name several catalog entries declare.
                  const run = isRunning(entry);
                  const runText = run === 'maybe' ? t("running.maybe", "A payload with this process name is running")
                    : run && installed ? t("starter.running", "Running")
                    : run ? t("starter.running_not_installed", "Running, not installed") : '';
                  return (
                  <li key={entry.id} className="flex items-center gap-1">
                    <button type="button" onClick={() => onSelect(entry)} title={entry.description}
                      className="min-w-0 flex-1 flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-white/5 text-left">
                      <PayloadIcon icon={entry.icon} name={entry.filename} className="w-8 h-8 text-sm shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-sm text-white font-bold truncate">{entry.name}</span>
                          <VersionLine installed={have} catalog={entry.version} newer={newer} />
                        </span>
                        {runText
                          ? <span className={cn("block text-[11px] truncate", run === 'yes' && installed ? "text-emerald-300" : "text-amber-300")}>{runText}</span>
                          : <span className="block text-[11px] text-zinc-500 truncate">{entry.description}</span>}
                      </span>
                      {installed && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                    </button>
                    {getRepoUrl(entry) && (
                      <button type="button" onClick={() => onOpenRepo(getRepoUrl(entry))} {...middleClick(getRepoUrl(entry))} title={getRepoUrl(entry)} aria-label={getRepoUrl(entry)}
                        className="shrink-0 p-1.5 rounded-lg text-zinc-500 hover:text-ps-blue hover:bg-white/5">
                        <GithubIcon className="w-4 h-4" />
                      </button>
                    )}
                    <span className="shrink-0 w-14 inline-flex items-center justify-end gap-1 text-[11px] text-zinc-400 font-bold" title="GitHub">
                      {entry.stars >= 0 && <><Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />{entry.stars}</>}
                    </span>
                  </li>
                  );
                })}
              </ul>
              <button type="button" disabled={pack.done || busy !== null} onClick={() => installAll(pack)}
                className={cn("mt-4 flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-bold text-xs uppercase transition-all",
                  pack.done ? "bg-emerald-500/10 text-emerald-400" : "bg-ps-blue hover:bg-ps-blue/80 text-white disabled:opacity-50")}>
                {pack.done ? (
                  <><CheckCircle2 className="w-4 h-4" />{t("starter.complete", "All installed")}</>
                ) : pack.missing.length ? (
                  <><CloudDownload className="w-4 h-4" />{t("starter.install", "Install {{n}} missing", { n: pack.missing.length })}</>
                ) : (
                  <><Layers className="w-4 h-4" />{t("starter.make_group", "Create autoload group")}</>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
