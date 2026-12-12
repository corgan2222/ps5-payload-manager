import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowUpCircle, CheckCircle2, CloudDownload, ExternalLink, Loader2, Play, Star } from 'lucide-react';
import { cn } from '../../utils/helpers';
import { formatBytes } from '../../utils/externalInstall';
import { filterPackages, groupCounts, groupOf, groupName, packageState, sortPackages } from '../../utils/packages';
import PayloadIcon from '../ui/PayloadIcon';
import { NewChip, NewFilter } from '../ui/NewFilter';
import GroupChips from '../ui/GroupChips';
import GithubIcon from '../ui/GithubIcon';

const btn = 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-extrabold text-xs uppercase whitespace-nowrap transition-all disabled:opacity-50';

/** Install, update, remove or setup guide for an app: on its tile and in its details. */
export const PackageActions = ({ pkg, state, installing, busy, onInstall, onRemove, onOpenRepo }) => {
  const { t } = useTranslation();
  let action;
  if (installing) {
    action = <span className={cn(btn, 'bg-ps-blue/20 text-ps-blue')}><Loader2 className="w-4 h-4 animate-spin" />{t('packages.installing', 'Installing...')}</span>;
  } else if (state.state === 'guide') {
    action = (
      <>
        <button type="button" className={cn(btn, 'bg-white/5 text-zinc-300 hover:bg-white/10')} onClick={() => onOpenRepo(pkg.source)}>
          {t('packages.setup_guide', 'Setup guide')}<ExternalLink className="w-3.5 h-3.5" />
        </button>
        <span className="text-[11px] text-zinc-500">{t('packages.setup_guide_hint', 'Needs a second file')}</span>
      </>
    );
  } else if (state.state === 'installed') {
    action = (
      <>
        <span className={cn(btn, 'bg-emerald-500/10 text-emerald-400')}><CheckCircle2 className="w-4 h-4" />{t('packages.installed', 'Installed')}</span>
        <button type="button" className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10" onClick={() => onRemove(pkg)}>
          {t('packages.remove', 'Remove')}
        </button>
      </>
    );
  } else if (state.state === 'update') {
    action = (
      <>
        <button type="button" disabled={busy} className={cn(btn, 'bg-ps-blue hover:bg-ps-blue/80 text-white')} onClick={() => onInstall(pkg)}>
          <ArrowUpCircle className="w-4 h-4" />{t('storage_hub.update_badge', 'Update')}
        </button>
        <span className="text-[11px] font-mono text-zinc-500">{state.from} → {state.to}</span>
        <button type="button" className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10" onClick={() => onRemove(pkg)}>
          {t('packages.remove', 'Remove')}
        </button>
      </>
    );
  } else if (state.state === 'on_ps5') {
    action = <span className={cn(btn, 'bg-white/5 text-zinc-300')} title={`/data/homebrew/${pkg.title_id}`}><CheckCircle2 className="w-4 h-4" />{t('packages.on_ps5', 'On the PS5')}</span>;
  } else {
    action = (
      <button type="button" disabled={busy} className={cn(btn, 'bg-ps-blue hover:bg-ps-blue/80 text-white')} onClick={() => onInstall(pkg)}>
        <CloudDownload className="w-4 h-4" />{t('packages.install', 'Install')}
      </button>
    );
  }
  return action;
};

/** Download and disk size, title ID and stars of an app: on its tile and in its details. */
export const PackageFacts = ({ pkg }) => {
  const { t } = useTranslation();
  return (
    <>
      {pkg.size > 0 && <span>↓ {formatBytes(pkg.size)}</span>}
      {pkg.installed_size > 0 && <span>{t('packages.installed_size', '{{size}} installed', { size: formatBytes(pkg.installed_size) })}</span>}
      {pkg.title_id && <span>{pkg.title_id}</span>}
      {pkg.stars >= 0 && <span className="inline-flex items-center gap-1"><Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />{pkg.stars}</span>}
    </>
  );
};

const PackageCard = ({ pkg, state, isNew, installing, busy, onInstall, onRemove, onOpenRepo, onGroup, onOpen }) => {
  const { t } = useTranslation();
  const author = pkg.author || (/github\.com\/([^/]+)/i.exec(pkg.source || '') || [])[1];
  const repoUrl = /^https:\/\/github\.com\//i.test(pkg.source || '') ? pkg.source.replace(/\/releases\/?$/i, '') : null;

  // The icon and the texts open the details (click, or the controller's confirm button); the
  // repository link, the group chip and the actions stay separate buttons.
  return (
    <div className={cn('glass-card flex gap-4 p-4 sm:p-5 rounded-ps-2xl',
      state.state === 'installed' || state.state === 'update' ? 'border-emerald-500/40' : 'border-white/10')}>
      <div className="flex-1 min-w-0">
        <button type="button" onClick={() => onOpen?.(pkg)} title={t('local_info.button', 'Details')}
          className="w-full flex gap-4 text-left rounded-xl -m-1 p-1 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-ps-blue">
          <PayloadIcon icon={pkg.icon} name={pkg.name} className="w-14 h-14 sm:w-16 sm:h-16 text-xl shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-base sm:text-lg text-white font-extrabold leading-tight break-words">{pkg.name}{isNew && <NewChip />}</span>
            <span className="block text-[11px] text-zinc-500">{[pkg.version, author].filter(Boolean).join(' · ')}</span>
            <span className="block text-xs sm:text-sm text-zinc-400 line-clamp-2 mt-1 break-words">
              {pkg.description || t('storage_hub.no_description', 'No description available')}
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[11px] font-mono text-zinc-500">
          <PackageFacts pkg={pkg} />
          {repoUrl && (
            <a href={repoUrl} target="_blank" rel="noopener noreferrer" title={repoUrl} aria-label={repoUrl}
              className="shrink-0 p-1 rounded-md text-zinc-500 hover:text-ps-blue hover:bg-white/5">
              <GithubIcon className="w-4 h-4" />
            </a>
          )}
          {pkg.group && (
            <button type="button" onClick={() => onGroup(groupOf(pkg))}
              className="font-sans px-2 rounded-full border border-ps-blue/35 text-ps-blue hover:bg-ps-blue/10">
              {groupName(t, groupOf(pkg))}
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-col items-end justify-center gap-2 shrink-0">
        <PackageActions pkg={pkg} state={state} installing={installing} busy={busy} onInstall={onInstall} onRemove={onRemove} onOpenRepo={onOpenRepo} />
      </div>
    </div>
  );
};

/** The "Apps" tab of Get Payloads: homebrew apps from ZIP releases. */
const PackagesView = ({
  apps, loading, error, onRetry, installed, smpRunning, onStartSmp, job, onInstall, onRemove, onOpenRepo, onOpen,
  search = '', sortMode = 'name', isNew = () => false, newCount = 0, newOnly = false, onToggleNew, onMarkAllSeen,
}) => {
  const { t } = useTranslation();
  const [group, setGroup] = useState('');
  const groups = useMemo(() => groupCounts(apps), [apps]);
  const shown = useMemo(() => sortPackages(filterPackages(apps.filter((pkg) => (!group || groupOf(pkg) === group) && (!newOnly || isNew(pkg))), search), sortMode),
    [apps, group, search, sortMode, newOnly, isNew]);

  if (loading && apps.length === 0) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-4">
        <Loader2 className="w-12 h-12 text-ps-blue animate-spin" />
        <p className="label-caps">{t('packages.loading', 'Loading apps...')}</p>
      </div>
    );
  }
  if (error && apps.length === 0) {
    return (
      <div className="py-20 glass-card rounded-ps-3xl border-red-500/20 flex flex-col items-center justify-center space-y-6 bg-red-950/5">
        <AlertTriangle className="w-16 h-16 text-red-500 opacity-50" />
        <div className="text-center">
          <p className="text-xl font-bold text-white uppercase tracking-tight">{t('packages.unavailable', 'App list unavailable')}</p>
          <p className="text-zinc-500 mt-1">{t('storage_hub.repo_unavailable_desc', 'Check your internet connection and try again.')}</p>
        </div>
        <button type="button" onClick={onRetry} className="px-8 py-3 bg-white/5 border border-white/10 hover:bg-white/10 text-white rounded-xl font-bold uppercase text-xs transition-all">
          {t('storage_hub.retry_btn', 'Retry Connection')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-zinc-400">{t('packages.explain', 'Apps get their own tile on the PS5 home screen and open like a game; payloads run in the background without a tile and start from Payload Manager.')}</p>
      {(newCount > 0 || newOnly) && onToggleNew && (
        <div className="flex flex-wrap items-center gap-2">
          <NewFilter count={newCount} active={newOnly} onToggle={onToggleNew} onMarkAll={onMarkAllSeen} />
        </div>
      )}
      {groups.length > 1 && (
        <GroupChips groups={groups} value={group} onChange={setGroup}
          allLabel={t('storage_hub.category_all', 'All')} allCount={apps.length} />
      )}

      {/* smpRunning is null until the process list has answered. */}
      <div className={cn('flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 rounded-2xl border text-xs sm:text-sm text-zinc-400',
        smpRunning === false ? 'bg-amber-500/5 border-amber-500/40' : 'bg-white/[0.025] border-white/10')}>
        {smpRunning === null ? null : smpRunning ? (
          <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400"><CheckCircle2 className="w-4 h-4" />{t('packages.smp_running', 'ShadowMountPlus running')}</span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-400"><AlertTriangle className="w-4 h-4" />{t('packages.smp_missing', 'ShadowMountPlus is not running.')}</span>
            <span>{t('packages.smp_missing_hint', 'Apps install, but only show up on the home screen once it runs.')}</span>
          </>
        )}
        <span>{t('packages.target', 'Apps go to {{path}}', { path: '/data/homebrew' })}</span>
        {installed?.free_bytes > 0 && <span>{t('packages.free', 'Free: {{size}}', { size: formatBytes(installed.free_bytes) })}</span>}
        {smpRunning === false && onStartSmp && (
          <button type="button" onClick={onStartSmp} className={cn(btn, 'ml-auto bg-ps-blue hover:bg-ps-blue/80 text-white')}>
            <Play className="w-4 h-4" />{t('packages.smp_start', 'Start ShadowMountPlus')}
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="py-16 text-center text-zinc-500 font-bold uppercase tracking-widest text-sm italic">{t('packages.empty', 'No apps in the catalog yet')}</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3.5 sm:gap-4">
          {shown.map((pkg) => (
            <PackageCard
              key={pkg.id}
              pkg={pkg}
              state={packageState(pkg, installed)}
              isNew={isNew(pkg)}
              installing={job?.pkg.id === pkg.id}
              busy={Boolean(job)}
              onInstall={onInstall}
              onRemove={onRemove}
              onOpenRepo={onOpenRepo}
              onGroup={setGroup}
              onOpen={onOpen}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default PackagesView;
