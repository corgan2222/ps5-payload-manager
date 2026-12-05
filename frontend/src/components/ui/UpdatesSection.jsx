import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ArrowUpCircle, EyeOff, Loader2 } from 'lucide-react';
import { cn, cleanDisplayName, middleClick } from '../../utils/helpers';
import { getRepoUrl } from '../../utils/payloadStatus';
import PayloadIcon from './PayloadIcon';
import GithubIcon from './GithubIcon';

// Dashboard: the payloads with an update, each with its versions, a link to its repository and
// buttons to update it or skip this version.
export default function UpdatesSection({ updates, installingId, ignoredCount, onUpdate, onUpdateAll, onIgnore, onResetIgnored, onOpenRepo }) {
  const { t } = useTranslation();
  if (!updates.length && !ignoredCount) return null;
  const busy = installingId !== null && installingId !== undefined;
  const button = "inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all disabled:opacity-40";
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <p className="text-sm font-bold tracking-widest uppercase text-ps-blue">
          {t("app.dashboard.updates", "Updates available")} {updates.length > 0 && `(${updates.length})`}
        </p>
        {updates.length > 1 && (
          <button type="button" onClick={onUpdateAll} disabled={busy} className={cn(button, "bg-ps-blue text-white hover:bg-ps-blue/80")}>
            <ArrowUpCircle className="w-4 h-4" />{t("app.dashboard.update_all", "Update all")}
          </button>
        )}
        {ignoredCount > 0 && (
          <button type="button" onClick={onResetIgnored} className="ml-auto text-xs text-zinc-500 hover:text-white underline underline-offset-2">
            {t("app.dashboard.show_skipped", "Show {{n}} skipped", { n: ignoredCount })}
          </button>
        )}
      </div>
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
    </div>
  );
}
