import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ArrowUpCircle, ExternalLink, EyeOff, Loader2 } from 'lucide-react';
import { cn, cleanDisplayName } from '../../utils/helpers';
import { fetchReleasesSince } from '../../utils/releaseNotes';
import { createRequestScope } from '../../utils/requestScope';
import { parseMarkdown } from '../../utils/markdown';
import PayloadIcon from './PayloadIcon';
import { formatLocal } from '../../utils/syncTime';

// A leading "# Title" mostly repeats the payload name and version the header already shows.
const withoutTitle = (body) => body.replace(/^\s*#\s[^\n]*\n+/, '');
// The PS5's local day (its browser formats in UTC), see syncTime.js.
const day = (iso) => (iso && Date.parse(iso) ? formatLocal(Date.parse(iso), undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }) : '');

// What an update brings: the GitHub release notes between the installed and the offered version.
export default function WhatsNewDialog({ update, busy, onClose, onUpdate, onIgnore, onOpenLink }) {
  const { t } = useTranslation();
  const { payload, src, from } = update;
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    const scope = createRequestScope();
    fetchReleasesSince(payload, from, { signal: scope.signal })
      .then((data) => { if (!scope.aborted) setState({ data }); })
      .catch(() => { if (!scope.aborted) setState({ failed: true }); });
    return () => scope.abort();
  }, [payload, from]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const openLink = (e) => {
    const href = e.target.closest('a')?.getAttribute('href');
    if (!href || href.startsWith('#')) return;
    e.preventDefault();
    onOpenLink(href);
  };

  const data = state.data;
  const releases = data?.releases || [];
  const repoUrl = data?.repo ? `https://github.com/${data.repo}/releases` : null;
  const compareUrl = data?.repo && data.fromTag && releases[0]
    ? `https://github.com/${data.repo}/compare/${encodeURIComponent(data.fromTag)}...${encodeURIComponent(releases[0].tag)}` : null;
  const written = releases.filter((r) => r.body.trim());
  const button = "inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl text-xs font-bold uppercase transition-all disabled:opacity-40";

  let body;
  if (state.loading) {
    body = <div className="flex items-center gap-2 text-sm text-zinc-400 py-10 justify-center" role="status">
      <Loader2 className="w-4 h-4 animate-spin" />{t("app.whats_new.loading", "Loading release notes...")}</div>;
  } else if (state.failed || !data) {
    body = <p className="text-sm text-zinc-400 py-10 text-center">{state.failed
      ? t("app.whats_new.failed", "GitHub did not answer. Without sign-in it allows 60 requests per hour; try again later.")
      : t("app.whats_new.no_source", "This payload does not come from a GitHub release, so there are no release notes.")}</p>;
  } else if (!written.length) {
    body = <div className="text-center py-10 text-zinc-400">
      <div className="text-white font-bold text-lg mb-1">{t("app.whats_new.none_title", "The developer wrote nothing about this version.")}</div>
      <div className="text-sm">{t("app.whats_new.none_text", "What changed in the code shows on GitHub.")}</div>
      {(compareUrl || repoUrl) && <button type="button" onClick={() => onOpenLink(compareUrl || repoUrl)}
        className={cn(button, "mt-5 bg-white/5 text-zinc-300 hover:bg-white/10 normal-case")}>
        <ExternalLink className="w-4 h-4" />{compareUrl
          ? t("app.whats_new.compare", "Changes {{from}} → {{to}} on GitHub", { from: data.fromTag, to: releases[0].tag })
          : t("app.whats_new.on_github", "On GitHub")}
      </button>}
    </div>;
  } else if (releases.length === 1) {
    body = <div className="markdown-body text-sm min-w-0 max-w-full" onClick={openLink}
      dangerouslySetInnerHTML={{ __html: parseMarkdown(withoutTitle(releases[0].body)) }} />;
  } else {
    body = releases.map((r, i) => (
      <details key={r.tag} open={i === 0} className="group border-b border-white/5 last:border-0">
        <summary className="flex items-baseline gap-3 py-3 list-none cursor-pointer">
          <span className="font-mono font-extrabold text-white">{r.tag}</span>
          <span className="text-xs text-zinc-500">{day(r.date)}</span>
          {i === 0 && <span className="text-[11px] text-ps-blue border border-ps-blue/40 rounded-full px-2">{t("app.whats_new.newest", "new")}</span>}
          <span className="ml-auto text-zinc-500 group-open:rotate-180 transition-transform">▾</span>
        </summary>
        {r.body.trim()
          ? <div className="markdown-body text-sm min-w-0 max-w-full pb-4" onClick={openLink}
              dangerouslySetInnerHTML={{ __html: parseMarkdown(withoutTitle(r.body)) }} />
          : <p className="text-sm text-zinc-500 pb-4">{t("app.whats_new.none_title", "The developer wrote nothing about this version.")}</p>}
      </details>
    ));
  }

  const subtitle = releases.length > 1
    ? t("app.whats_new.since", "{{n}} new versions since yours", { n: releases.length })
    : releases[0]?.date ? t("app.whats_new.released", "released on {{date}}", { date: day(releases[0].date) }) : '';

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 md:p-8" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />
      <div className="relative w-full max-w-3xl max-h-[calc(100vh-4rem)] flex flex-col glass-panel rounded-ps-3xl border border-white/10 shadow-[0_0_100px_rgba(0,0,0,0.5)] overflow-hidden">
        <div className="flex items-center gap-4 px-6 md:px-8 pt-6 pb-4 border-b border-white/5">
          <PayloadIcon icon={payload.icon} name={payload.filename} className="w-12 h-12 text-xl shrink-0" />
          <div className="min-w-0 flex-1">
            <h3 className="text-2xl font-black text-white uppercase italic tracking-tighter truncate">
              {cleanDisplayName(payload.name, payload.version) || payload.filename}</h3>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-400">
              <span className="font-mono">{from || '?'}</span>
              <ArrowRight className="w-3.5 h-3.5 text-ps-blue shrink-0" />
              <span className="font-mono font-bold text-white">{payload.version}</span>
              {subtitle && <span>· {subtitle}</span>}
            </div>
          </div>
          {repoUrl && <button type="button" onClick={() => onOpenLink(repoUrl)}
            className="self-start shrink-0 inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white border border-white/10 hover:border-ps-blue rounded-lg px-3 py-1.5">
            <ExternalLink className="w-3.5 h-3.5" />{t("app.whats_new.on_github", "On GitHub")}</button>}
        </div>
        <div className="overflow-y-auto px-6 md:px-8 py-4 text-zinc-300" tabIndex={0}>{body}</div>
        <div className="flex flex-wrap gap-3 px-6 md:px-8 py-4 border-t border-white/5">
          <button type="button" onClick={onClose} className={cn(button, "bg-white/5 text-zinc-300 hover:bg-white/10")}>
            {t("app.whats_new.close", "Close")}</button>
          <button type="button" onClick={() => { onIgnore(src, payload); onClose(); }} disabled={busy}
            className={cn(button, "bg-white/5 text-zinc-300 hover:bg-white/10")}>
            <EyeOff className="w-4 h-4" />{t("app.dashboard.skip_update", "Skip this version")}</button>
          <button type="button" onClick={() => { onUpdate(payload, src); onClose(); }} disabled={busy}
            className={cn(button, "ml-auto bg-ps-blue text-white hover:bg-ps-blue/80")}>
            <ArrowUpCircle className="w-4 h-4" />{t("app.dashboard.update", "Update")}</button>
        </div>
      </div>
    </div>
  );
}
