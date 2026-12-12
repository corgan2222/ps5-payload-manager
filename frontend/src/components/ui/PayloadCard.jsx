import React from 'react';
import { cn, cleanDisplayName, parsePayloadName, middleClick } from '../../utils/helpers';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ArrowUpCircle, ExternalLink, Star } from 'lucide-react';
import { getRepoUrl } from '../../utils/payloadStatus';
import { fwRange, fwSupported } from '../../utils/firmware';
import PayloadIcon from './PayloadIcon';
import GithubIcon from './GithubIcon';
import { NewChip } from './NewFilter';

const PayloadCard = ({ payload, onClick, href, onOpenRepo, firmware, statusInfo, isUpdate: isUpdateProp, isInstalled: isInstalledProp, isNew = false, groupLabel, onGroupClick }) => {
  const { t } = useTranslation();

  const isUpdate = statusInfo ? statusInfo.isUpdate : Boolean(isUpdateProp);
  const isInstalled = statusInfo ? statusInfo.isInstalled : Boolean(isInstalledProp);
  const alsoInstalledFrom = statusInfo?.alsoInstalledFrom;
  const repoUrl = onOpenRepo ? getRepoUrl(payload) : null;
  // Firmware range from the catalog: green when this console is inside it, red when not.
  const range = fwRange(payload);
  const fwOk = fwSupported(payload, firmware);
  const openRepo = (e) => {
    e.stopPropagation();
    onOpenRepo(repoUrl);
  };
  // GitHub repositories: the release list right after the title.
  const releasesUrl = repoUrl && /^https?:\/\/(www\.)?github\.com\//i.test(repoUrl) ? `${repoUrl.replace(/\/$/, '')}/releases` : null;
  const openReleases = (e) => {
    e.stopPropagation();
    onOpenRepo(releasesUrl);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      {...middleClick(href)}
      className={cn(
        "group flex items-start gap-4 sm:gap-5 p-4 sm:p-5 bg-white/[0.025] hover:bg-white/[0.06] border rounded-2xl md:rounded-3xl transition-all text-left relative overflow-hidden focus:outline-none focus:border-ps-blue focus:bg-white/[0.08]",
        isUpdate
          ? "border-ps-blue/20 hover:border-ps-blue/60 bg-ps-blue/[0.02]"
          : isInstalled
          ? "border-white/5 hover:border-ps-blue/40"
          : "border-white/10 hover:border-ps-blue/50"
      )}
    >
      {/* Icon on the left, full version centered below it */}
      <div className="shrink-0 self-start flex flex-col items-center gap-2 w-16 sm:w-20">
        <PayloadIcon
          icon={payload.icon}
          name={payload.filename}
          className="w-16 h-16 sm:w-20 sm:h-20 text-2xl shadow-md"
        />
        {payload.version && (
          <span className="max-w-full text-center text-[10px] sm:text-[11px] text-zinc-400 font-bold bg-white/10 px-1.5 py-0.5 rounded-md uppercase tracking-wider break-all border border-white/5">
            {payload.version}
          </span>
        )}
        {payload.stars >= 0 && (
          <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 font-bold" title="GitHub">
            <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
            {payload.stars}
          </span>
        )}
      </div>

      {/* Content Column */}
      <div className="flex-1 min-w-0 flex flex-col justify-start">
        {/* Title with the ELF file directly below */}
        <div className="text-base sm:text-lg text-white font-extrabold leading-tight break-words">
          {cleanDisplayName(payload.name, payload.version) || parsePayloadName(payload.filename).displayName}
          {isNew && <NewChip />}
          {releasesUrl && (
            // A span, not <a>: links cannot be nested in the card's <button>.
            <span
              role="link"
              tabIndex={0}
              title={t("payload_card.open_releases", "Releases on GitHub")}
              aria-label={t("payload_card.open_releases", "Releases on GitHub")}
              onClick={openReleases}
              {...middleClick(releasesUrl)}
              onKeyDown={(e) => { if (e.key === 'Enter') openReleases(e); }}
              className="inline-flex align-middle ml-2 p-0.5 rounded text-zinc-500 hover:text-ps-blue cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
            </span>
          )}
        </div>
        {payload.filename && (
          <div className="text-[11px] text-zinc-500 font-mono break-all leading-tight">{payload.filename}</div>
        )}

        {/* Description (max 3 lines) */}
        <p className={cn(
          "text-xs sm:text-sm text-zinc-400 line-clamp-3 leading-relaxed mt-1 break-words",
          isUpdate ? "pr-20 sm:pr-24" : isInstalled ? "pr-7 sm:pr-8" : ""
        )}>
          {payload.description || t("storage_hub.no_description", "No description available")}
        </p>

        {/* Author & Also Installed hint */}
        <div className={cn(
          "flex flex-wrap items-center gap-x-3 gap-y-1 mt-2",
          isUpdate ? "pr-20 sm:pr-24" : isInstalled ? "pr-7 sm:pr-8" : ""
        )}>
          {repoUrl ? (
            // A span, not <a>: links cannot be nested in the card's <button>.
            <span
              role="link"
              tabIndex={0}
              title={repoUrl}
              onClick={openRepo}
              {...middleClick(repoUrl)}
              onKeyDown={(e) => { if (e.key === 'Enter') openRepo(e); }}
              className="inline-flex items-center gap-1 min-w-0 text-[11px] text-zinc-500 font-medium hover:text-ps-blue hover:underline underline-offset-2 cursor-pointer"
            >
              {/github\.com/i.test(repoUrl) && <GithubIcon className="w-3 h-3 shrink-0" />}
              <span className="truncate">{repoUrl.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')}</span>
            </span>
          ) : payload.author && (
            <div className="text-[11px] text-zinc-500 font-medium truncate">
              {payload.author}
            </div>
          )}

          {range && (
            <span
              className={cn("text-[10px] sm:text-[11px] font-bold px-1.5 py-0.5 rounded",
                fwOk === false ? "text-red-300 bg-red-500/15" : fwOk ? "text-emerald-300 bg-emerald-500/10" : "text-zinc-400 bg-white/10")}
              title={fwOk === false
                ? t("payload_card.fw_unsupported", "Not for your firmware ({{firmware}})", { firmware })
                : t("payload_card.fw_range", "Supported firmware")}
            >
              FW {range}
            </span>
          )}

          {payload.package && (
            <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 tracking-wider" title={payload.package.url}>
              ZIP
            </span>
          )}

          {groupLabel && onGroupClick && (
            // A span, not <button>: buttons cannot be nested in the card's <button>.
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => { e.stopPropagation(); onGroupClick(); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onGroupClick(); } }}
              className="text-[10px] sm:text-[11px] font-bold px-2 rounded-full border border-ps-blue/35 text-ps-blue hover:bg-ps-blue/10 cursor-pointer"
            >
              {groupLabel}
            </span>
          )}

          {alsoInstalledFrom && !isInstalled && !isUpdate && (
            <span className="text-[10px] sm:text-[11px] text-amber-400/90 font-medium truncate">
              {t("storage_hub.also_installed_hint", "Also installed from {{source}}", { source: alsoInstalledFrom })}
            </span>
          )}
        </div>
      </div>

      {/* Bottom-right Status Badge: Update badge or Installed checkmark */}
      {isUpdate ? (
        <div
          className="absolute bottom-3 right-3 sm:bottom-3.5 sm:right-3.5 flex items-center pointer-events-none z-10"
          title={t("storage_hub.update_badge", "Update")}
        >
          <span className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-full bg-ps-blue/25 text-ps-blue font-extrabold text-[10px] sm:text-[11px] uppercase tracking-wider border border-ps-blue/50 shadow-sm backdrop-blur-md">
            <ArrowUpCircle className="w-3.5 h-3.5 text-ps-blue shrink-0" />
            <span>{t("storage_hub.update_badge", "Update")}</span>
          </span>
        </div>
      ) : isInstalled ? (
        <div
          className="absolute bottom-3.5 right-3.5 sm:bottom-4 sm:right-4 flex items-center pointer-events-none z-10"
          title={t("storage_hub.installed_badge", "Installed")}
        >
          <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-400 bg-black/40 rounded-full" />
        </div>
      ) : null}
    </button>
  );
};

export default PayloadCard;
