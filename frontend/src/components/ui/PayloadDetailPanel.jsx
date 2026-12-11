import React, { useState, useEffect, useRef } from 'react';
import {
  CloudDownload,
  Loader2,
  ArrowLeft,
  ArrowUpCircle,
  CheckCircle2,
  CircleUser,
  ExternalLink,
  FileText,
  Trash2,
  Globe,
  RotateCw,
} from 'lucide-react';
import { parseMarkdown } from '../../utils/markdown';
import { isGitHubUrl, getRepoUrl } from '../../utils/payloadStatus';
import { categoryLabel } from '../../utils/packages';
import { useTranslation } from 'react-i18next';
import PayloadIcon from './PayloadIcon';
import ExternalLinkModal from './ExternalLinkModal';
import ReleaseDetails from './ReleaseDetails';
import RepoStats from './RepoStats';
import GithubIcon from './GithubIcon';
import { stateText } from '../../utils/dependencies';

// "Requires" / "Recommends" with each item's state, and "Needed by" for a dependency.
const DependencySection = ({ dependencies, sourceName }) => {
  const { t } = useTranslation();
  const { plan = [], neededBy = [], conflicts = [] } = dependencies || {};
  if (!plan.length && !neededBy.length && !conflicts.length) return null;
  const name = (it) => it.target?.name || it.dep.id || it.dep.repo;
  const group = (level, title) => {
    const list = plan.filter((it) => it.level === level);
    if (!list.length) return null;
    return (
      <div className="min-w-0">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 mb-2">{title}</h4>
        <ul className="space-y-1.5">
          {list.map((it) => (
            <li key={it.key} className="text-sm min-w-0">
              <span className="text-white font-bold break-words">{name(it)}</span>
              {it.dep.min_version && <span className="text-xs font-mono text-zinc-400"> ≥ {it.dep.min_version}</span>}
              <span className={it.state === 'installed' ? "text-emerald-400" : it.state === 'unavailable' ? "text-amber-400" : "text-zinc-400"}>
                {' · '}{stateText(it, sourceName || (() => ''), t)}
              </span>
              {it.dep.note && <span className="block text-xs text-zinc-500 italic break-words">{it.dep.note}</span>}
            </li>
          ))}
        </ul>
      </div>
    );
  };
  return (
    <div className="mt-6 glass-panel p-5 rounded-2xl border border-white/5 grid gap-5 sm:grid-cols-2 min-w-0">
      {group('requires', t("deps.details_requires", "Requires"))}
      {group('recommends', t("deps.details_recommends", "Recommends"))}
      {neededBy.length > 0 && (
        <div className="min-w-0">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 mb-2">{t("deps.details_needed_by", "Needed by")}</h4>
          <p className="text-sm text-white break-words">{neededBy.map((e) => e.name || e.id).join(', ')}</p>
        </div>
      )}
      {conflicts.length > 0 && (
        <div className="min-w-0">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-red-300 mb-2">{t("conflicts.details_title", "Conflicts with")}</h4>
          <ul className="space-y-1.5">
            {conflicts.map((c) => (
              <li key={c.entry.id || c.entry.filename} className="text-sm min-w-0">
                <span className="text-white font-bold break-words">{c.entry.name || c.entry.id}</span>
                {(c.running || c.installed) && (
                  <span className={c.running === 'yes' ? "text-red-300" : "text-zinc-400"}>
                    {' · '}{c.running === 'yes' ? t("starter.running", "Running")
                      : c.running === 'maybe' ? t("running.maybe", "A payload with this process name is running")
                      : t("deps.state_installed", "Installed")}
                  </span>
                )}
                {c.note && <span className="block text-xs text-zinc-500 italic break-words">{c.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const getReadmeUrls = (payload, srcUrl) => {
  const urls = [];

  // 1. Explicit details_url
  if (payload?.details_url) {
    let url = payload.details_url;
    if (typeof url === 'string' && !url.startsWith('http') && srcUrl) {
      const base = srcUrl.substring(0, srcUrl.lastIndexOf('/') + 1);
      url = base + url;
    }
    urls.push(url);
  }

  // 2. GitHub repo README fallback
  const repo = getRepoUrl(payload);
  if (repo) {
    const match = repo.match(/^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)/i);
    if (match) {
      const owner = match[1];
      const repoName = match[2].replace(/\.git$/, '');
      urls.push(`https://raw.githubusercontent.com/${owner}/${repoName}/HEAD/README.md`);
      urls.push(`https://raw.githubusercontent.com/${owner}/${repoName}/main/README.md`);
      urls.push(`https://raw.githubusercontent.com/${owner}/${repoName}/master/README.md`);
    }
  }

  return urls;
};

const PayloadDetailPanel = ({
  payload,
  onClose,
  onInstall,
  onDelete,
  // Payload Manager NG with a downloaded, newer version: restart into it (App.jsx restartSelf).
  onRestartSelf,
  statusInfo,
  isInstalled,
  isUpdate,
  isInstalling = false,
  srcUrl,
  srcId,
  dependencies = null,
  sourceName,
  externalLinkUrl: propExternalLinkUrl,
  setExternalLinkUrl: propSetExternalLinkUrl,
  // An app from the Apps tab brings its own actions (install, update, remove) and facts (sizes).
  actions = null,
  facts = null,
}) => {
  const { t } = useTranslation();
  const [detailsHtml, setDetailsHtml] = useState(null);
  const [detailsError, setDetailsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [localLinkUrl, setLocalLinkUrl] = useState(null);
  const detailsRef = useRef(null);

  const linkModalUrl = propExternalLinkUrl !== undefined ? propExternalLinkUrl : localLinkUrl;
  const setLinkModalUrl = propSetExternalLinkUrl || setLocalLinkUrl;

  const repoUrl = getRepoUrl(payload);
  const installedSlot = statusInfo?.installedSlot?.slot;
  const canRemove = Boolean(isInstalled && installedSlot && onDelete);

  const handleMarkdownClick = (e) => {
    const link = e.target.closest('a');
    if (!link) return;
    const href = link.getAttribute('href');
    if (!href) return;
    if (href.startsWith('#')) return;

    e.preventDefault();
    e.stopPropagation();
    setLinkModalUrl(href);
  };

  useEffect(() => {
    const urls = getReadmeUrls(payload, srcUrl);
    if (urls.length === 0) {
      return;
    }

    let cancelled = false;
    const fetchDetails = async () => {
      setDetailsHtml(null);
      setDetailsError(false);
      setLoading(true);
      let foundText = null;

      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (res.ok) {
            const text = await res.text();
            if (text && !text.trim().startsWith('<!DOCTYPE') && !text.trim().startsWith('<html')) {
              foundText = text;
              break;
            }
          }
        } catch {
          /* try next candidate */
        }
      }

      if (cancelled) return;

      if (foundText) {
        const cleanHtml = parseMarkdown(foundText);
        setDetailsHtml(cleanHtml);
      } else {
        setDetailsError(true);
      }
      setLoading(false);
    };

    fetchDetails();
    return () => {
      cancelled = true;
    };
  }, [payload, srcUrl]);

  if (!payload) return null;

  return (
    <div className="flex flex-col w-full min-h-full min-w-0 max-w-full animate-in fade-in duration-300 pb-16">
      {/* Back button */}
      <div className="flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={onClose}
          className="flex items-center space-x-2.5 text-zinc-400 hover:text-white transition-colors bg-white/5 hover:bg-white/10 px-4 py-2 rounded-xl border border-white/5 hover:border-white/10"
        >
          <ArrowLeft className="w-5 h-5" />
          <span className="font-bold text-sm uppercase tracking-wider">
            {t("storage_hub.back_to_repository", "Back to Repository")}
          </span>
        </button>
      </div>

      {/* Hero Header Card */}
      <div className="glass-card p-6 md:p-8 rounded-3xl border border-white/10 flex flex-col md:flex-row items-start gap-6 relative min-w-0 max-w-full overflow-hidden">
        {/* Left: Big Icon */}
        <div className="shrink-0 self-start">
          <PayloadIcon
            icon={payload.icon}
            name={payload.filename}
            className="w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 text-3xl sm:text-4xl shadow-2xl"
          />
        </div>

        {/* Center: Details & Metadata */}
        <div className="flex-1 min-w-0 flex flex-col justify-start gap-3 w-full">
          {/* Title + Version pill */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white tracking-tight break-words">
              {payload.name || payload.filename}
            </h1>
            {payload.version && (
              <span className="px-2.5 py-1 rounded-lg bg-ps-blue/15 text-ps-blue border border-ps-blue/30 font-extrabold text-xs sm:text-sm tracking-wider uppercase shrink-0">
                {String(payload.version).startsWith('v') ? payload.version : `v${payload.version}`}
              </span>
            )}
            {isInstalled && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-extrabold text-xs sm:text-sm tracking-wider uppercase inline-flex items-center gap-1.5 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t("payload_detail.installed", "Installed")}</span>
              </span>
            )}
            {isUpdate && !isInstalled && (
              <span className="px-2.5 py-1 rounded-lg bg-ps-blue/20 text-ps-blue border border-ps-blue/40 font-extrabold text-xs sm:text-sm tracking-wider uppercase inline-flex items-center gap-1.5 shrink-0">
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span>{t("storage_hub.update_badge", "Update")}</span>
              </span>
            )}
            {payload.category && (
              <span className="px-2.5 py-1 rounded-lg bg-white/5 text-zinc-400 border border-white/10 font-bold text-xs uppercase tracking-wider shrink-0">
                {t(`category.${payload.category}`, categoryLabel(payload.category))}
              </span>
            )}
          </div>

          {statusInfo?.restartRequired && (onRestartSelf ? (
            <button type="button" onClick={() => onRestartSelf(statusInfo.installedSlot?.version || '')}
              className="self-start inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-bold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 focus:outline-none focus:ring-2 focus:ring-ps-blue">
              <RotateCw className="w-4 h-4" />
              {t("self_restart.restart_now", "Restart now to apply v{{version}}", { version: String(statusInfo.installedSlot?.version || '').replace(/^v/i, '') })}
            </button>
          ) : (
            <p className="text-sm text-emerald-400">
              {t("app.toasts.self_update_downloaded", "Update downloaded — applies on next start")}
            </p>
          ))}

          {/* Author & Repository Metadata */}
          <div className="flex flex-wrap items-center gap-y-2 gap-x-4 text-xs sm:text-sm text-zinc-400">
            {payload.author && (
              <div className="flex items-center gap-1.5 shrink-0">
                <CircleUser className="w-4 h-4 text-zinc-400 shrink-0" />
                <span>
                  {t("storage_hub.by_author", "by {{author}}", { author: payload.author })}
                </span>
              </div>
            )}
            {repoUrl && (() => {
              const isGithub = isGitHubUrl(repoUrl);
              const displayRepo = isGithub
                ? repoUrl.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').replace(/\/$/, '')
                : repoUrl.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/\/$/, '');
              return (
                <a
                  href={repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.preventDefault();
                    setLinkModalUrl(repoUrl);
                  }}
                  className="flex items-center gap-1.5 text-ps-blue hover:text-white transition-colors underline-offset-2 hover:underline shrink-0 max-w-full"
                  title={repoUrl}
                >
                  {isGithub ? (
                    <GithubIcon className="w-4 h-4 shrink-0" />
                  ) : (
                    <Globe className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate max-w-[240px] sm:max-w-[320px]">
                    {displayRepo}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" />
                </a>
              );
            })()}
            {payload.filename && (
              <span className="font-mono text-zinc-500 text-xs break-all" title={payload.filename}>
                {payload.filename}
              </span>
            )}
          </div>

          {repoUrl && isGitHubUrl(repoUrl) && <RepoStats repoUrl={repoUrl} />}

          {/* Short description */}
          {payload.description && (
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-3xl pt-1">
              {payload.description}
            </p>
          )}
          {facts && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-zinc-500">{facts}</div>
          )}
          {statusInfo?.alsoInstalledFrom && (
            <p className="text-xs sm:text-sm text-amber-400/90 font-medium pt-1">
              {t("storage_hub.also_installed_hint", "Also installed from {{source}}", { source: statusInfo.alsoInstalledFrom })}
            </p>
          )}
        </div>

        {/* Action Button: Compact, nicely proportioned */}
        <div className="shrink-0 w-full sm:w-auto md:self-start pt-1 flex flex-col gap-2">
          {actions ? <div className="flex flex-col items-stretch sm:items-end gap-2">{actions}</div> : (() => {
            const buttonAction = statusInfo ? statusInfo.buttonAction : (isUpdate ? 'update' : (isInstalled ? 'reinstall' : 'install'));

            if (isInstalling) {
              const label = (buttonAction === 'update' || isUpdate)
                ? t("payload_detail.updating", "Updating...")
                : t("payload_detail.installing", "Installing...");
              return (
                <button
                  type="button"
                  disabled
                  className="w-full sm:w-auto inline-flex items-center justify-center space-x-2.5 px-7 py-3.5 rounded-2xl font-extrabold text-base transition-all bg-ps-blue/60 text-white cursor-not-allowed opacity-90 shadow-lg"
                >
                  <Loader2 className="w-5 h-5 shrink-0 animate-spin" />
                  <span>{label}</span>
                </button>
              );
            }

            if (buttonAction === 'update') {
              return (
                <button
                  type="button"
                  onClick={() => onInstall(payload, srcId, srcUrl, statusInfo)}
                  className="w-full sm:w-auto inline-flex items-center justify-center space-x-2.5 px-7 py-3.5 rounded-2xl font-extrabold text-base transition-all active:scale-95 shadow-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/40"
                >
                  <ArrowUpCircle className="w-5 h-5 shrink-0" />
                  <span>{t("payload_detail.update", "Update")}</span>
                </button>
              );
            }

            if (buttonAction === 'reinstall') {
              return null;
            }

            if (buttonAction === 'install') {
              return (
                <button
                  type="button"
                  onClick={() => onInstall(payload, srcId, srcUrl, statusInfo)}
                  className="w-full sm:w-auto inline-flex items-center justify-center space-x-2.5 px-7 py-3.5 rounded-2xl font-extrabold text-base transition-all active:scale-95 shadow-lg bg-ps-blue hover:bg-ps-blue/80 text-white shadow-ps-blue/20"
                >
                  <CloudDownload className="w-5 h-5 shrink-0" />
                  <span>{t("payload_detail.install", "Install")}</span>
                </button>
              );
            }

            if (canRemove) return null;

            // The manager itself has no removable payload slot.
            return (
              <div className="w-full sm:w-auto inline-flex items-center justify-center space-x-2.5 px-7 py-3.5 rounded-2xl font-extrabold text-base bg-white/5 text-zinc-400 border border-white/10">
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
                <span>{t("payload_detail.installed", "Installed")}</span>
              </div>
            );
          })()}
          {canRemove && (
            <button type="button" disabled={isInstalling}
              onClick={() => onDelete(installedSlot, payload.name || payload.filename)}
              className="w-full sm:w-auto inline-flex items-center justify-center space-x-2.5 px-7 py-3.5 rounded-2xl font-extrabold text-base transition-colors bg-red-600/10 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 disabled:opacity-50 disabled:pointer-events-none">
              <Trash2 className="w-5 h-5 shrink-0" />
              <span>{t("app.dashboard.removePayload", "Remove Payload")}</span>
            </button>
          )}
        </div>
      </div>

      <DependencySection dependencies={dependencies} sourceName={sourceName} />

      <ReleaseDetails
        key={JSON.stringify([srcUrl, payload.id, payload.filename, payload.version, payload.source_direct, payload.url, payload.source, payload.repository, payload.repo_url])}
        payload={payload} onMarkdownClick={handleMarkdownClick}
      />

      {/* Full Description / README Section */}
      <div className="mt-8 space-y-4 min-w-0 max-w-full">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-ps-blue" />
            <span>{t("payload_detail.readme_title", "README")}</span>
          </h3>
          {repoUrl && (
            <a
              href={repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                setLinkModalUrl(repoUrl);
              }}
              className="text-xs text-zinc-400 hover:text-ps-blue flex items-center gap-1.5 transition-colors"
            >
              <span>
                {isGitHubUrl(repoUrl)
                  ? t("payload_detail.view_on_github", "View on GitHub")
                  : t("payload_detail.view_source", "View Source")}
              </span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {loading ? (
          <div className="py-16 glass-panel rounded-2xl border border-white/5 flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-8 h-8 text-ps-blue animate-spin" />
            <p className="text-zinc-400 text-sm">
              {t("payload_detail.loading_details", "Loading README...")}
            </p>
          </div>
        ) : detailsHtml ? (
          <div className="glass-panel p-6 sm:p-8 rounded-3xl border border-white/5 bg-black/20 min-w-0 max-w-full overflow-hidden">
            <div
              ref={detailsRef}
              className="markdown-body min-w-0 max-w-full"
              onClick={handleMarkdownClick}
              dangerouslySetInnerHTML={{ __html: detailsHtml }}
            />
          </div>
        ) : detailsError ? (
          <div className="py-12 glass-panel rounded-2xl border border-white/5 text-center text-zinc-500">
            <p className="text-sm">
              {t("payload_detail.no_readme", "No README available for this payload.")}
            </p>
          </div>
        ) : (
          <div className="py-12 glass-panel rounded-2xl border border-white/5 text-center text-zinc-500">
            <p className="text-sm">
              {t("payload_detail.no_readme", "No README available for this payload.")}
            </p>
          </div>
        )}
      </div>

      <ExternalLinkModal url={linkModalUrl} onClose={() => setLinkModalUrl(null)} />
    </div>
  );
};

export default PayloadDetailPanel;
