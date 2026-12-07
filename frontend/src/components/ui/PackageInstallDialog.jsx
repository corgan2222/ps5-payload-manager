import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '../../utils/helpers';
import { formatBytes } from '../../utils/externalInstall';
import { installStep } from '../../utils/packages';

const HOMEBREW = '/data/homebrew';

/** Progress of a running package install (job from usePackageInstall). */
const PackageInstallDialog = ({ job, freeBytes, onHide }) => {
  const { t } = useTranslation();
  if (!job?.open) return null;
  const { pkg, elf, status, progress } = job;
  const isApp = pkg.kind === 'app';
  const current = installStep(status?.state);
  const steps = [
    {
      label: t('packages.step_space', 'Space checked'),
      detail: pkg.size > 0 && freeBytes > 0
        ? t('packages.space_of', '{{size}} of {{free}}', { size: formatBytes((pkg.size || 0) + (pkg.installed_size || 0)), free: formatBytes(freeBytes) })
        : '',
    },
    {
      label: t('packages.step_download', 'Download'),
      detail: progress?.total > 0
        ? `${formatBytes(progress.bytes)} / ${formatBytes(progress.total)}${progress.rate > 0 ? ` · ${formatBytes(progress.rate)}/s` : ''}`
        : pkg.size > 0 ? formatBytes(pkg.size) : '',
      bar: current === 1 ? progress?.percent || 0 : null,
    },
    {
      label: t('packages.step_check', 'Check contents'),
      hint: isApp
        ? t('packages.step_check_hint', 'One folder {{titleId}} with eboot.bin and sce_sys/param.json', { titleId: pkg.title_id })
        : '',
    },
    {
      label: isApp
        ? t('packages.step_unpack', 'Unpack to {{path}}', { path: `${HOMEBREW}/${pkg.title_id}` })
        : t('packages.step_unpack_elf', 'Unpack {{file}}', { file: elf }),
      detail: isApp && pkg.installed_size > 0 ? formatBytes(pkg.installed_size) : '',
    },
    ...(isApp ? [{
      label: t('packages.step_home', 'Home screen'),
      hint: t('packages.step_home_hint', 'ShadowMountPlus finds the new folder and adds the tile'),
    }] : []),
  ];
  const source = (pkg.source || '').replace(/^https?:\/\/(www\.)?/i, '');

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-200">
      <div className="absolute inset-0 bg-black/80" onClick={onHide} />
      <div role="dialog" aria-modal="true" className="relative glass-panel w-full max-w-xl p-6 md:p-8 rounded-ps-3xl border-white/10 shadow-[0_0_100px_rgba(0,0,0,0.5)]">
        <h3 className="text-2xl md:text-3xl font-black text-white uppercase italic tracking-tighter">
          {t('packages.installing_title', 'Installing {{name}}', { name: pkg.name })}
        </h3>
        <p className="text-sm text-zinc-400 mb-6">
          {[pkg.version, pkg.title_id, source && t('packages.install_from', 'from {{source}}', { source })].filter(Boolean).join(' · ')}
        </p>
        {steps.map((step, index) => {
          const done = index < current;
          const running = index === current;
          return (
            <div key={index} className="grid grid-cols-[28px_1fr_auto] gap-x-3 gap-y-1 items-center py-2.5 border-t border-white/5">
              <span className={cn('w-6 h-6 rounded-full grid place-items-center text-xs font-black border-2',
                done ? 'bg-emerald-400 border-emerald-400 text-emerald-950' : running ? 'border-ps-blue text-ps-blue' : 'border-zinc-600 text-zinc-500')}>
                {done ? <Check className="w-3.5 h-3.5" /> : running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : index + 1}
              </span>
              <span className={cn('font-bold break-all', done || running ? 'text-white' : 'text-zinc-500')}>{step.label}</span>
              <span className="text-xs font-mono text-zinc-400 text-right">{step.detail}</span>
              {step.bar != null && (
                <div className="col-start-2 col-span-2 h-2 rounded bg-white/10 overflow-hidden">
                  <div className="h-full bg-ps-blue transition-all" style={{ width: `${step.bar}%` }} />
                </div>
              )}
              {step.hint && <span className="col-start-2 col-span-2 text-xs text-zinc-500">{step.hint}</span>}
            </div>
          );
        })}
        <div className="flex gap-3 mt-6">
          <button type="button" onClick={onHide}
            className="py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold uppercase text-sm transition-all">
            {t('packages.run_background', 'Run in background')}
          </button>
          {/* The backend has no cancel route: Cancel closes the dialog and the install finishes in the background. */}
          <button type="button" onClick={onHide}
            className="ml-auto py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 font-bold uppercase text-sm transition-all">
            {t('common.cancel', 'Cancel')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PackageInstallDialog;
