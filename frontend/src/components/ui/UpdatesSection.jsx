import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ArrowUpCircle, CloudDownload, EyeOff, FileText, Info, Loader2, Usb } from 'lucide-react';
import { cn, cleanDisplayName, middleClick, parsePayloadName } from '../../utils/helpers';
import { getRepoUrl } from '../../utils/payloadStatus';
import { compareVersions } from '../../utils/versions';
import PayloadIcon from './PayloadIcon';
import GithubIcon from './GithubIcon';
import Section from './Section';
import WhatsNewDialog from './WhatsNewDialog';

// Dashboard: the payloads with an update, each with its versions, a link to its repository and
// buttons to read what is new, update it or skip this version. Below them, a second group lists
// USB files the catalog has a newer version of (see listUsbUpdates in utils/updates.js).
export default function UpdatesSection({ updates, usbUpdates = [], installingId, ignoredCount, onUpdate, onUpdateAll, onInstallUsb, onIgnore, onResetIgnored, onOpenRepo, onShowDetails }) {
  const { t } = useTranslation();
  const [notesFor, setNotesFor] = useState(null);
  if (!updates.length && !usbUpdates.length && !ignoredCount) return null;
  const busy = installingId !== null && installingId !== undefined;
  const button = "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-ps-blue";
  // Only USB files without an installed copy are offers; the others are information.
  const usbOffers = usbUpdates.filter((u) => !u.installed).length;
  const title = [
    `${t("app.dashboard.updates", "Updates available")}${updates.length ? ` (${updates.length})` : ''}`,
    usbOffers ? t("app.dashboard.updates_on_usb", "on USB ({{n}})", { n: usbOffers }) : '',
  ].filter(Boolean).join(' · ');
  return (
    <Section id="dash-updates" title={title} accent className="scroll-mt-8" actions={<>
        {updates.length > 0 && (
          <button type="button" data-focus-first onClick={onUpdateAll} disabled={busy} className={cn(button, "bg-ps-blue text-white hover:bg-ps-blue/80")}>
            <ArrowUpCircle className="w-4 h-4" />{t("app.dashboard.update_all", "Update all")}
          </button>
        )}
        {updates.length > 0 && onShowDetails && (
          <button type="button" onClick={onShowDetails}
            className={cn(button, "bg-white/5 text-zinc-200 hover:bg-white/10")}>
            <ArrowRight className="w-4 h-4" />{t("app.dashboard.updates_details", "Show in Get Payloads")}
          </button>
        )}
        {ignoredCount > 0 && (
          <button type="button" onClick={onResetIgnored} className="ml-auto text-xs text-zinc-500 hover:text-white underline underline-offset-2">
            {t("app.dashboard.show_skipped", "Show {{n}} skipped", { n: ignoredCount })}
          </button>
        )}
      </>}>
      {updates.length > 0 && (
        <div className="grid gap-3 grid-cols-1 xl:grid-cols-2">
          {updates.map(({ payload, src, from, key }) => {
            const repo = getRepoUrl(payload);
            const installing = installingId === payload.id;
            return (
              <div key={key} className="glass-card rounded-ps-xl border-ps-blue/25 p-4 flex flex-wrap items-center gap-x-4 gap-y-3">
                <PayloadIcon icon={payload.icon} name={payload.filename} className="w-12 h-12 text-xl shrink-0" />
                <div className="min-w-[11rem] flex-1">
                  <div className="text-white font-bold leading-tight line-clamp-2">{cleanDisplayName(payload.name, payload.version) || payload.filename}</div>
                  <div className="flex items-center gap-2 text-xs font-mono mt-1">
                    <span className="text-zinc-400">{from || '?'}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-ps-blue shrink-0" />
                    <span className="text-white font-bold">{payload.version}</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate mt-1">{src.name}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <button type="button" onClick={() => setNotesFor({ payload, src, from })}
                    className={cn(button, "bg-ps-blue/10 text-ps-blue hover:bg-ps-blue/20")}>
                    <FileText className="w-4 h-4" />{t("app.whats_new.button", "What's new")}
                  </button>
                  {repo && (
                    <button type="button" onClick={() => onOpenRepo(repo)} {...middleClick(repo)} title={repo} aria-label={repo}
                      className={cn(button, "bg-white/5 text-zinc-300 hover:bg-white/10")}>
                      <GithubIcon className="w-4 h-4" />
                    </button>
                  )}
                  <button type="button" onClick={() => onIgnore(src, payload)} disabled={busy}
                    title={t("app.dashboard.skip_update", "Skip this version")} aria-label={t("app.dashboard.skip_update", "Skip this version")}
                    className={cn(button, "bg-white/5 text-zinc-300 hover:bg-white/10")}>
                    <EyeOff className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => onUpdate(payload, src)} disabled={busy}
                    className={cn(button, "bg-ps-blue text-white hover:bg-ps-blue/80")}>
                    {installing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpCircle className="w-4 h-4" />}
                    {t("app.dashboard.update", "Update")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {usbUpdates.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-zinc-400">
            <Usb className="w-4 h-4 text-ps-blue" />{t("app.dashboard.usb_group", "On USB")}
          </div>
          <p className="text-xs text-zinc-500">
            {t("app.dashboard.usb_group_note", "Files on a USB drive. Installing puts the list version on the PS5; the USB file stays as it is. Update all leaves these out.")}
          </p>
          <div className="grid gap-3 grid-cols-1 xl:grid-cols-2">
            {usbUpdates.map(({ path, filename, version, entry, installed, key }) => {
              const installing = installingId === entry.id;
              const installedNewer = installed && compareVersions(installed.version, version) > 0;
              return (
                <div key={key} className={cn("glass-card rounded-ps-xl p-4 flex flex-wrap items-center gap-x-4 gap-y-3",
                  installed ? "border-white/5" : "border-amber-400/25")}>
                  <PayloadIcon icon={entry.icon} name={entry.filename} className="w-12 h-12 text-xl shrink-0" />
                  <div className="min-w-[11rem] flex-1">
                    <div className="text-white font-bold leading-tight line-clamp-2">{entry.name || parsePayloadName(filename).displayName}</div>
                    <div className="flex items-center gap-2 text-xs font-mono mt-1">
                      <span className="text-zinc-400">{version}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-ps-blue shrink-0" />
                      <span className="text-white font-bold">{entry.version}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500 mt-1 min-w-0">
                      <Usb className="w-3 h-3 shrink-0 text-ps-blue" /><span className="truncate">{path}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-auto">
                    {installed ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                        <Info className="w-4 h-4 shrink-0" />
                        {installedNewer
                          ? t("app.dashboard.usb_older_than_installed", "Older than your installed copy ({{version}})", { version: installed.version })
                          : t("app.dashboard.usb_installed_copy", "Installed copy: {{version}}", { version: installed.version })}
                      </span>
                    ) : (
                      // Same action and words as the USB list in Get Payloads.
                      <button type="button" onClick={() => onInstallUsb(entry)} disabled={busy}
                        title={t("storage_hub.install_from_repo_hint", "The repository copy is checked for integrity and gets updates through Payload Manager; a USB file never updates.")}
                        className={cn(button, "bg-amber-500/15 text-amber-200 hover:bg-amber-500/25")}>
                        {installing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
                        {t("storage_hub.install_from_repo", "Install from repo")} ({entry.version})
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {notesFor && <WhatsNewDialog update={notesFor} busy={busy} onClose={() => setNotesFor(null)}
        onUpdate={onUpdate} onIgnore={onIgnore} onOpenLink={onOpenRepo} />}
    </Section>
  );
}
