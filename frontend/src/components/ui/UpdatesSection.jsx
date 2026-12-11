import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ArrowUpCircle, EyeOff, FileText, Loader2 } from 'lucide-react';
import { cn, cleanDisplayName, middleClick } from '../../utils/helpers';
import { getRepoUrl } from '../../utils/payloadStatus';
import PayloadIcon from './PayloadIcon';
import GithubIcon from './GithubIcon';
import Section from './Section';
import WhatsNewDialog from './WhatsNewDialog';

// Dashboard: the payloads with an update, each with its versions, a link to its repository and
// buttons to read what is new, update it or skip this version.
export default function UpdatesSection({ updates, installingId, ignoredCount, onUpdate, onUpdateAll, onIgnore, onResetIgnored, onOpenRepo, onShowDetails }) {
  const { t } = useTranslation();
  const [notesFor, setNotesFor] = useState(null);
  if (!updates.length && !ignoredCount) return null;
  const busy = installingId !== null && installingId !== undefined;
  const button = "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all disabled:opacity-40";
  return (
    <Section id="dash-updates" title={t("app.dashboard.updates", "Updates available")} count={updates.length} accent actions={<>
        {updates.length > 1 && (
          <button type="button" onClick={onUpdateAll} disabled={busy} className={cn(button, "bg-ps-blue text-white hover:bg-ps-blue/80")}>
            <ArrowUpCircle className="w-4 h-4" />{t("app.dashboard.update_all", "Update all")}
          </button>
        )}
        {updates.length > 0 && onShowDetails && (
          <button type="button" onClick={onShowDetails}
            className={cn(button, "bg-white/5 text-zinc-200 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-ps-blue")}>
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
      {notesFor && <WhatsNewDialog update={notesFor} busy={busy} onClose={() => setNotesFor(null)}
        onUpdate={onUpdate} onIgnore={onIgnore} onOpenLink={onOpenRepo} />}
    </Section>
  );
}
