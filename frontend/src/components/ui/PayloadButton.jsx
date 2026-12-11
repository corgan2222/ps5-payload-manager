import React from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Globe, Play, Square, Plug, Usb, Star, ChevronLeft, ChevronRight, Trash2, ArrowUpCircle, Info } from 'lucide-react'
import PayloadIcon from './PayloadIcon'
import GithubIcon from './GithubIcon'
import { cn, formatSourceTag, cleanDisplayName, parsePayloadName, middleClick, isPS5 } from '../../utils/helpers'
import { portHref } from '../../utils/processPayload'

// A one-word author reads as a handle ("@corgan2222"); a name with spaces stays as it is.
const authorTag = (author) => (/^[\w.-]+$/.test(author) ? `@${author}` : author)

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
  category,
  description,
  isRunning,
  port,
  installedVersion,
  installedNewer = false,
  updateHint,
  onShowUpdate,
  onInfo,
  infoLabel,
  note,
  hint,
  repoUrl,
  onOpenRepo,
  onStart,
  onStop,
  onMenu,
  displayName,
  isFavorite,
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
  // One line up to a usual length ("1.7BETA12"); only a long build name ("1.15-DR-TEST3-STABLE") may break.
  const versionClass = cn("max-w-full text-center text-[10px] text-zinc-400 font-bold bg-white/10 px-1.5 py-0.5 rounded-md uppercase border border-white/5",
    String(version || '').length > 12 ? "break-all" : "whitespace-nowrap")
  const action = "flex-1 min-w-0 flex items-center justify-center gap-1.5 px-2 py-2 cursor-pointer hover:bg-white/10 focus:outline-none focus:bg-ps-blue/20 transition-colors"
  const startStop = "flex-none w-16 rounded-bl-ps-xl"
  // Not while removing payloads or editing favorites: there the whole card is the action.
  const actions = Boolean(onStart || isRunning) && !isEditMode && !isManageMode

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
        isManageMode ? "border-red-500/20 hover:border-red-500 hover:bg-red-500/10"
          : isRunning ? "is-running"
          : "border-white/5 hover:border-ps-blue hover:bg-ps-blue/5",
        isManageMode && isUsb && "opacity-50 grayscale cursor-not-allowed"
      )}
    >
      <button
        onClick={handleClick}
        disabled={isLoading || (isManageMode && isUsb)}
        title={isManageMode && !isUsb ? t("app.dashboard.removePayload", "Remove Payload") : undefined}
        className="w-full flex-1 text-left relative z-10 rounded-t-ps-xl focus:outline-none focus:ring-2 focus:ring-ps-blue"
      >
        {/* As in Get Payloads: icon with the version centered below, title, file, author and category.
            Both columns stretch, so the version and the category end on the same line. */}
        <div className="flex items-stretch gap-3.5 w-full h-full p-4">
          {showIcon && (
            <div className="shrink-0 flex flex-col items-center justify-between gap-3 w-fit min-w-[3.5rem] max-w-[6.5rem]">
              <PayloadIcon icon={icon} name={iconName} className="w-12 h-12 text-xl" />
              {version && <span className={versionClass} title={version}>{version}</span>}
            </div>
          )}
          <div className="min-w-0 flex-1 flex flex-col">
            {/* Tight tracking and no status column beside it: "ShadowMountPlus" fits on one line of a PS5 card. */}
            <div className="text-white text-lg font-bold leading-tight tracking-tight break-words line-clamp-2">
              {cleanDisplayName(displayName, version) || parsePayloadName(safePath).displayName}
            </div>
            <div className="flex flex-wrap items-center gap-x-1 text-[11px] font-mono text-zinc-500 leading-tight" title={safePath}>
              {isUsb && <Usb className="w-3 h-3 text-ps-blue shrink-0" />}
              <span className="truncate max-w-full">{isUsb ? safePath : iconName}</span>
              {note && <span className="shrink-0">{note}</span>}
            </div>
            {/* Only where there is room: a wide window that is not the PS5 browser. */}
            {description && !isPS5 && (
              <p className="max-xl:hidden text-xs text-zinc-400 leading-relaxed line-clamp-2 mt-1.5 break-words">{description}</p>
            )}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-auto pt-2">
              {!showIcon && version && <span className={versionClass}>{version}</span>}
              {repoUrl ? (
                <span className="inline-flex items-center gap-1 min-w-0 max-w-full text-[11px] text-zinc-500 font-medium" title={repoUrl}>
                  <GithubIcon className="w-3 h-3 shrink-0" />
                  {/* The owner only: the repository name repeats the title. */}
                  <span className="truncate">{repoUrl.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').split('/')[0]}</span>
                </span>
              ) : author && (
                <span className="text-[11px] text-zinc-500 font-medium truncate max-w-full" title={author}>{authorTag(author)}</span>
              )}
              {category && (
                <span className="text-[10px] sm:text-[11px] font-bold px-2 rounded-full border border-ps-blue/35 text-ps-blue truncate max-w-full">{category}</span>
              )}
              {installedVersion && (
                <span className={cn(chip, "text-emerald-300 bg-emerald-500/10")}>
                  {installedNewer
                    ? t("app.dashboard.usb_older_than_installed", "Older than your installed copy ({{version}})", { version: installedVersion })
                    : t("app.dashboard.installed_version", "Installed: {{version}}", { version: installedVersion })}
                </span>
              )}
              {hint && <span className={cn(chip, "text-amber-300 bg-amber-500/10")}>{hint}</span>}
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
            </div>
          </div>
          {(isEditMode || (isManageMode && !isUsb) || isLoading) && (
            <div className="flex items-center gap-2 shrink-0 self-center">
              {isEditMode && (
                <Star className={cn("w-5 h-5", isFavorite ? "text-yellow-400 fill-yellow-400" : "text-zinc-600 opacity-50")} />
              )}
              {isManageMode && !isUsb && <Trash2 className="w-5 h-5 text-red-500 opacity-50 group-hover:opacity-100 transition-opacity" />}
              {isLoading && <Loader2 className="w-6 h-6 animate-spin text-ps-blue" />}
            </div>
          )}
        </div>
      </button>
      {/* Action row: start or stop, the payload's port, its repository */}
      {actions && (
        <div className="relative z-10 mt-auto flex border-t border-white/5 text-xs font-bold">
          {isRunning && (
            <span className="flex-none w-9 flex items-center justify-center border-r border-white/5" title={t("app.dashboard.running", "Running")}>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            </span>
          )}
          {isRunning ? (
            <button type="button" onClick={onStop || undefined} disabled={!onStop} className={cn(action, "flex-none w-12 text-red-400 disabled:opacity-40")}
              title={t("app.dashboard.stop", "Stop")} aria-label={t("app.dashboard.stop", "Stop")}>
              <Square className="w-4 h-4 shrink-0" />
            </button>
          ) : (
            <button type="button" onClick={onStart} disabled={isLoading} className={cn(action, startStop, "text-emerald-400")}
              title={t("app.dashboard.start", "Start")} aria-label={t("app.dashboard.start", "Start")}>
              <Play className="w-4 h-4 shrink-0" />
            </button>
          )}
          {updateHint && onShowUpdate && (
            <button type="button" onClick={onShowUpdate} className={cn(action, "text-amber-300 border-l border-white/5")}
              title={t("app.dashboard.newer_in_catalog", "Newer: {{version}}", { version: updateHint })}>
              <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{updateHint}</span>
            </button>
          )}
          {onInfo && (
            <button type="button" onClick={onInfo} className={cn(action, "flex-none w-11 text-zinc-300 border-l border-white/5")}
              title={infoLabel || t("local_info.button", "Details")} aria-label={infoLabel || t("local_info.button", "Details")}>
              <Info className="w-4 h-4 shrink-0" />
            </button>
          )}
          {port > 0 && (href && isRunning ? (
            <a href={href} target="_blank" rel="noopener noreferrer" title={href} className={cn(action, "text-ps-blue border-l border-white/5")}>
              <Plug className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{port}</span>
            </a>
          ) : (
            <span className={cn(action, "text-zinc-500 border-l border-white/5 hover:bg-transparent cursor-default")} title={t("active_processes.port", "Port")}>
              <Plug className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{port}</span>
            </span>
          ))}
          {repoUrl && onOpenRepo && (
            <button type="button" onClick={() => onOpenRepo(repoUrl)} {...middleClick(repoUrl)} title={repoUrl} className={cn(action, "text-zinc-300 border-l border-white/5 rounded-br-ps-xl hover:text-white")}>
              <GithubIcon className="w-3.5 h-3.5 shrink-0" />
              {/* The PS5 browser's narrow cards cut the name anyway: the icon alone there. */}
              {!isPS5 && <span className="truncate">{repoUrl.replace(/^https?:\/\/(www\.)?github\.com\/[^/]+\//i, '')}</span>}
            </button>
          )}
        </div>
      )}
      {isFavorite && !isEditMode && (
        <Star className="absolute -top-2 -left-2 z-20 w-5 h-5 text-yellow-400 fill-yellow-400 drop-shadow pointer-events-none" />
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
