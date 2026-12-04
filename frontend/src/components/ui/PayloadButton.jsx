import React from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Globe, EllipsisVertical, ExternalLink, Usb, HardDrive, Star, ChevronLeft, ChevronRight, CheckCircle2, Trash2 } from 'lucide-react'
import PayloadIcon from './PayloadIcon'
import GithubIcon from './GithubIcon'
import { cn, formatSourceTag, cleanDisplayName, parsePayloadName } from '../../utils/helpers'
import { portHref } from '../../utils/processPayload'

const PayloadButton = ({
  path = '',
  itemKey,
  onClick,
  onDelete,
  isLoading,
  sourceName,
  version,
  icon,
  showIcon = true,
  author,
  isRunning,
  port,
  installedVersion,
  updateHint,
  repoUrl,
  onOpenRepo,
  onMenu,
  displayName,
  isFavorite,
  isLaunched,
  isEditMode,
  isManageMode,
  onMoveFavorite,
  canMoveLeft,
  canMoveRight,
}) => {
  const { t } = useTranslation()
  const safePath = typeof path === 'string' ? path : ''
  const isUsb = Boolean(safePath && safePath.startsWith('/mnt/usb'))
  const iconName = safePath ? safePath.split('/').pop() : (displayName || 'Payload')

  const href = portHref(port, window.location.hostname)
  const chip = "inline-flex items-center gap-1 px-1.5 py-1 rounded text-[10px] font-bold leading-none"

  const handleClick = (e) => {
    if (isManageMode) {
      if (!isUsb) {
        if (onDelete) onDelete()
        else if (onClick) onClick(e)
      }
    } else if (onClick) {
      onClick(e)
    }
  }

  const handleMove = (e, direction) => {
    e.stopPropagation()
    if (!onMoveFavorite) return
    if (onMoveFavorite.length === 1) {
      onMoveFavorite(direction)
    } else {
      onMoveFavorite(itemKey || safePath, direction)
    }
  }

  return (
    <div
      onContextMenu={onMenu ? (e) => { e.preventDefault(); onMenu(e.clientX, e.clientY) } : undefined}
      className={cn(
        "group glass-card rounded-ps-xl flex flex-col h-full border transition-all text-left relative",
        isRunning && !isManageMode && "border-emerald-500/30",
        isManageMode ? "border-red-500/20 hover:border-red-500 hover:bg-red-500/10" : "border-white/5 hover:border-ps-blue hover:bg-ps-blue/5",
        isManageMode && isUsb && "opacity-50 grayscale cursor-not-allowed"
      )}
    >
      <button
        onClick={handleClick}
        disabled={isLoading || (isManageMode && isUsb)}
        title={isManageMode && !isUsb ? t("app.dashboard.removePayload", "Remove Payload") : undefined}
        className="w-full flex-1 flex flex-col text-left relative z-10 rounded-ps-xl focus:outline-none focus:ring-2 focus:ring-ps-blue"
      >
        {/* Icon, then title with one row of chips below it */}
        <div className="flex items-start gap-3.5 w-full p-4 pb-3">
          {showIcon && <PayloadIcon icon={icon} name={iconName} className="w-12 h-12 text-xl shrink-0" />}
          <div className="min-w-0 flex-1">
            <div className="text-white text-lg font-bold leading-tight break-words line-clamp-2 min-h-[1.5rem]">
              {cleanDisplayName(displayName, version) || parsePayloadName(safePath).displayName}
            </div>
            <div className={cn("flex flex-wrap items-center gap-1.5 mt-2", onMenu && "pr-6")}>
              {version && <span className={cn(chip, "text-zinc-300 bg-white/10 uppercase break-all")}>{version}</span>}
              {isRunning && (
                <span className={cn(chip, "text-emerald-300 bg-emerald-500/15 uppercase")}>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {t("app.dashboard.running", "Running")}
                </span>
              )}
              {isRunning && port > 0 && (href ? (
                // A span, not <a>: links cannot be nested in the card's <button>.
                <span
                  role="link"
                  tabIndex={0}
                  onClick={(e) => { e.stopPropagation(); window.open(href, '_blank', 'noopener') }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); window.open(href, '_blank', 'noopener') } }}
                  title={href}
                  className={cn(chip, "text-ps-blue bg-ps-blue/15 hover:bg-ps-blue/25 cursor-pointer underline underline-offset-2")}
                >
                  {t("active_processes.port", "Port")} {port}
                  <ExternalLink className="w-3 h-3" />
                </span>
              ) : (
                <span className={cn(chip, "text-zinc-300 bg-white/10")}>{t("active_processes.port", "Port")} {port}</span>
              ))}
              {installedVersion && (
                <span className={cn(chip, "text-emerald-300 bg-emerald-500/10")}>
                  {t("app.dashboard.installed_version", "Installed: {{version}}", { version: installedVersion })}
                </span>
              )}
              {updateHint && (
                <span className={cn(chip, "text-amber-300 bg-amber-500/15")}>
                  {t("app.dashboard.newer_in_catalog", "Newer: {{version}}", { version: updateHint })}
                </span>
              )}
              {sourceName && !isUsb && (
                <span className={cn(chip, "text-zinc-400 bg-white/10 uppercase max-w-full")} title={sourceName}>
                  <Globe className="w-3 h-3 shrink-0" />
                  <span className="truncate">{formatSourceTag(sourceName)}</span>
                </span>
              )}
              {repoUrl && onOpenRepo ? (
                // A span, not <a>: links cannot be nested in the card's <button>.
                <span
                  role="link"
                  tabIndex={0}
                  title={repoUrl}
                  onClick={(e) => { e.stopPropagation(); onOpenRepo(repoUrl) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onOpenRepo(repoUrl) } }}
                  className="inline-flex items-center gap-1 min-w-0 text-[11px] text-zinc-400 font-medium hover:text-ps-blue hover:underline underline-offset-2 cursor-pointer"
                >
                  <GithubIcon className="w-3 h-3 shrink-0" />
                  <span className="truncate">{repoUrl.replace(/^https?:\/\/(www\.)?github\.com\//i, '')}</span>
                </span>
              ) : author && <span className="text-[11px] text-zinc-500 font-medium truncate">{author}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-center">
            {isEditMode && (
              <Star className={cn("w-5 h-5", isFavorite ? "text-yellow-400 fill-yellow-400" : "text-zinc-600 opacity-50")} />
            )}
            {isManageMode && !isUsb && <Trash2 className="w-5 h-5 text-red-500 opacity-50 group-hover:opacity-100 transition-opacity" />}
            {isLaunched && !isEditMode && !isManageMode && !isLoading && (
              <div className="group/tooltip relative text-green-400">
                <CheckCircle2 className="w-5 h-5" />
                <div className="absolute bottom-full right-0 mb-2 px-2 py-1 bg-ps-black border border-white/10 shadow-lg text-xs font-bold text-white rounded opacity-0 group-hover/tooltip:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">
                  {t("app.dashboard.launched_tooltip", "Launched recently")}
                </div>
              </div>
            )}
            {isLoading && <Loader2 className="w-6 h-6 animate-spin text-ps-blue" />}
          </div>
        </div>
        {/* Footer: where the file lives (USB drive or internal storage) */}
        <div className="mt-auto w-full flex items-center gap-2 px-4 py-2 border-t border-white/5 text-[11px] font-mono text-zinc-400" title={safePath}>
          {isUsb ? <Usb className="w-3.5 h-3.5 text-ps-blue shrink-0" /> : <HardDrive className="w-3.5 h-3.5 text-zinc-500 shrink-0" />}
          <span className="truncate">{isUsb ? safePath : iconName}</span>
        </div>
      </button>
      {isFavorite && !isEditMode && (
        <Star className="absolute -top-2 -left-2 z-20 w-5 h-5 text-yellow-400 fill-yellow-400 drop-shadow pointer-events-none" />
      )}
      {onMenu && (
        <button
          type="button"
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom + 4) }}
          aria-label={t("app.dashboard.menu", "Actions")}
          title={t("app.dashboard.menu", "Actions")}
          className="absolute bottom-10 right-2 z-20 w-7 h-7 flex items-center justify-center rounded-md border border-white/10 bg-ps-black/60 text-zinc-400 hover:text-white hover:border-ps-blue focus:outline-none focus:border-ps-blue"
        >
          <EllipsisVertical className="w-4 h-4" />
        </button>
      )}
      {(isEditMode && isFavorite) && (
        <div className="absolute top-3 right-3 flex items-center gap-2 z-20">
          <button
            onClick={(e) => { if (canMoveLeft) handleMove(e, -1); }}
            aria-label={t("app.dashboard.move_left", "Move Left")}
            disabled={!canMoveLeft}
            className="p-1.5 bg-ps-black border border-white/10 rounded-lg hover:bg-ps-blue/20 hover:border-ps-blue hover:text-ps-blue transition-colors disabled:opacity-30 disabled:pointer-events-none text-zinc-400"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={(e) => { if (canMoveRight) handleMove(e, 1); }}
            aria-label={t("app.dashboard.move_right", "Move Right")}
            disabled={!canMoveRight}
            className="p-1.5 bg-ps-black border border-white/10 rounded-lg hover:bg-ps-blue/20 hover:border-ps-blue hover:text-ps-blue transition-colors disabled:opacity-30 disabled:pointer-events-none text-zinc-400"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
      <div className="absolute inset-0 rounded-ps-xl bg-ps-blue/0 group-hover:bg-ps-blue/5 transition-colors z-0 pointer-events-none" />
    </div>
  )
}

export default PayloadButton
