import React, { useState, useEffect, useMemo, useLayoutEffect, useRef, useCallback } from 'react'
import { CloudDownload, CheckCircle2, ArrowUpCircle, Plus, Upload, Package, Database, RefreshCw, Loader2, AlertTriangle, HardDrive, Usb, ChevronDown, Globe, Search, ArrowUpDown, X, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { QRCodeSVG } from 'qrcode.react'
import { cn, isPS5, isIOS, parsePayloadName, getBaseName } from '../../utils/helpers'
import { getPayloadStatus, resolveSourceDisplayName, isRepositoryPayloadVisible, pinUpdatesFirst, normalizeUrl, SELF_UPDATE_REPOSITORY_URL } from '../../utils/payloadStatus'
import { slug, compareVersions } from '../../utils/versions'
import { formatSyncTime, formatClockTime } from '../../utils/syncTime'
import PayloadName from '../ui/PayloadName'
import Modal from '../ui/Modal'
import { useRepository } from '../../contexts/RepositoryContext'
import { parseGroups } from '../../utils/autoloadGroups'
import StarterPacks from '../ui/StarterPacks'
import { formatHash } from '../../hooks/useHistoryNavigation'
import PayloadCard from '../ui/PayloadCard'
import { NewFilter } from '../ui/NewFilter'
import PayloadIcon from '../ui/PayloadIcon'
import PayloadDetailPanel from '../ui/PayloadDetailPanel'
import ExternalLinkModal from '../ui/ExternalLinkModal'
import Section from '../ui/Section'
import GroupChips from '../ui/GroupChips'
import PackageInstallDialog from '../ui/PackageInstallDialog'
import PackagesView, { PackageActions, PackageFacts } from './PackagesView'
import usePackageInstall from '../../hooks/usePackageInstall'
import { PACKAGE_CATALOG_URL, packageCatalog, packagePayloads, categoryLabel, categoryCounts, groupCounts, groupOf, groupName, appDetail } from '../../utils/packages'
import { installedPackages, removePackage } from '../../utils/packageApi'
import { apiFetch } from '../../utils/mutationRequest'
import { isNew, countNew, newKey, nextSeen, loadSeen, saveSeen } from '../../utils/catalogNew'

// A list whose download failed: the saved copy is shown (stale) or nothing could be loaded,
// and Payload Manager tries again by itself at retry_at.
const SourceRetryNote =({ src, className }) => {
  const { t } = useTranslation()
  if (!src?.error) return null
  const time = src.retry_at > 0 ? formatClockTime(src.retry_at) : ''
  const text = src.stale
    ? (time ? t("storage_hub.stale_retry", "Saved list shown, could not be updated. Next attempt at {{time}}", { time })
      : t("storage_hub.stale", "Saved list shown, could not be updated"))
    : (time ? t("storage_hub.fetch_failed_retry", "Could not be loaded. Next attempt at {{time}}", { time })
      : t("storage_hub.fetch_failed", "Fetch failed"))
  return (
    <p className={cn("text-xs flex items-center gap-1 mt-0.5", src.stale ? "text-amber-300" : "text-red-400", className)} role="status">
      {time ? <RefreshCw className="w-3 h-3 shrink-0" /> : <AlertTriangle className="w-3 h-3 shrink-0" />}
      <span>{text}</span>
    </p>
  )
}

const StorageHub = ({
  items = [],
  self = null,
  payloads = [],
  onInstall,
  onInstallPack,
  dependencyInfo,
  sourceName,
  isRunning,
  pendingUpdates = 0,
  onShowUpdates,
  onRestartSelf,
  onDelete,
  onUpload,
  onImportFromUsb,
  config,
  ip,
  scrollTarget,
  onClearScrollTarget,
  selectedPayload: selectedPayloadProp,
  onSelectPayload,
  onClosePayload,
  conflictPrompt: externalConflictPrompt,
  setConflictPrompt: externalSetConflictPrompt,
  externalLinkUrl,
  setExternalLinkUrl,
  installingPayloadId = null,
  onLaunch,
  onToast,
  onConfirm,
  onRefreshPayloads,
}) => {
  const { t, i18n } = useTranslation()
  const multiSources = config?.MULTI_SOURCES_ENABLED === true

  const { sources, repoData, loading, error, fetchRemote, findRepoEntryByBaseName, findRepoEntryById } = useRepository()

  const [expandedSource, setExpandedSource] = useState(null) // id of expanded catalog
  const [collapsedSources, setCollapsedSources] = useState([]) // closed by hand while a search/filter opens all
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [updatesOnly, setUpdatesOnly] = useState(false)
  // "New" filter: catalog entries added since the PS5's "new since" time and not opened yet.
  const [newOnly, setNewOnly] = useState(false)
  const [seenState, setSeenState] = useState(null) // null until GET /catalog_seen answered
  const seenRef = useRef(null)
  const applySeen = useCallback((state) => { seenRef.current = state; setSeenState(state) }, [])
  useEffect(() => {
    let live = true
    loadSeen().then((state) => { if (live && state) applySeen(state) }).catch(() => { /* no marks */ })
    return () => { live = false }
  }, [applySeen])
  const [tab, setTab] = useState('payloads')
  const [packages, setPackages] = useState({ list: [], loading: true, error: false })
  const [installedApps, setInstalledApps] = useState(null)
  const [processes, setProcesses] = useState(null) // null until the first answer
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const searchInputRef = useRef(null)
  const [sortMode, setSortMode] = useState(() => {
    return localStorage.getItem('repoSortMode') || 'name'
  })

  const [localConflictPrompt, setLocalConflictPrompt] = useState(null)
  const conflictPrompt = externalConflictPrompt !== undefined ? externalConflictPrompt : localConflictPrompt
  const setConflictPrompt = externalSetConflictPrompt || setLocalConflictPrompt

  const [localSelectedPayload, setLocalSelectedPayload] = useState(null)
  const selectedPayload = selectedPayloadProp !== undefined ? selectedPayloadProp : localSelectedPayload
  const setSelectedPayload = onSelectPayload || setLocalSelectedPayload
  const [savedScroll, setSavedScroll] = useState(0)
  // An app of the Apps tab whose details are open (same details view as a payload).
  const [selectedApp, setSelectedApp] = useState(null)
  const openApp = (pkg) => {
    const mainEl = document.querySelector('main')
    if (mainEl) { setSavedScroll(mainEl.scrollTop); mainEl.scrollTop = 0 }
    setSelectedApp(pkg)
  }
  const closeApp = () => {
    setSelectedApp(null)
    setTimeout(() => { const mainEl = document.querySelector('main'); if (mainEl) mainEl.scrollTop = savedScroll }, 0)
  }

  const handlePayloadSelect = (payloadData) => {
    const mainEl = document.querySelector('main')
    if (mainEl) setSavedScroll(mainEl.scrollTop)
    if (onSelectPayload) {
      onSelectPayload(payloadData)
    } else {
      setSelectedPayload(payloadData)
    }
  }

  const handleCloseDetail = useCallback(() => {
    if (onClosePayload) {
      onClosePayload()
    } else {
      setSelectedPayload(null)
    }
  }, [onClosePayload, setSelectedPayload])

  const handleSortChange = (mode) => {
    setSortMode(mode)
    localStorage.setItem('repoSortMode', mode)
  }

  useEffect(() => {
    if (scrollTarget) {
      // "updates": opened from an update notice; show only the payloads with an update.
      const showUpdates = scrollTarget === 'updates'
      const filter = setTimeout(() => {
        if (!showUpdates) return
        setTab('payloads')
        setUpdatesOnly(true)
        setNewOnly(false)
        setSearch('')
        setCategoryFilter('')
        setGroupFilter('')
      }, 0)
      const timer = setTimeout(() => {
        const element = document.getElementById(showUpdates ? 'storage-updates' : scrollTarget)
        // Focus moves there too, so the PS5 controller continues from the update filter.
        if (showUpdates) element?.focus?.()
        if (element) element.scrollIntoView({ behavior: 'smooth' })
        if (onClearScrollTarget) onClearScrollTarget()
      }, 300)
      return () => { clearTimeout(filter); clearTimeout(timer) }
    }
  }, [scrollTarget, onClearScrollTarget])

  /* ---- Homebrew packages (ZIP releases) ---- */
  const loadPackages = useCallback((force = false) => {
    setPackages((previous) => ({ ...previous, loading: true, error: false }))
    packageCatalog(force)
      .then((list) => setPackages({ list, loading: false, error: false }))
      .catch(() => setPackages((previous) => ({ ...previous, loading: false, error: true })))
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadPackages() }, [loadPackages])

  const refreshInstalledApps = useCallback(async () => {
    const data = await installedPackages()
    if (data) setInstalledApps(data)
  }, [])
  // The Apps tab shows what is installed and whether ShadowMountPlus runs.
  useEffect(() => {
    if (tab !== 'apps') return undefined
    const refreshProcesses = async () => {
      try {
        const response = await apiFetch('/processes_list')
        const data = response.ok ? await response.json() : null
        if (Array.isArray(data?.processes)) setProcesses(data.processes)
      } catch { /* keep the last list */ }
    }
    const first = setTimeout(() => { refreshInstalledApps(); refreshProcesses() }, 0)
    const interval = setInterval(refreshProcesses, 10000)
    return () => { clearTimeout(first); clearInterval(interval) }
  }, [tab, refreshInstalledApps])

  const smpRunning = processes ? processes.some((p) => /shadowmount/i.test(p?.name || '')) : null
  const smpItem = items.find((item) => item?.slot && /shadowmount/i.test(`${item.id || ''} ${item.filename || ''} ${item.name || ''}`))

  const pkgInstall = usePackageInstall({
    onDone: useCallback((pkg) => {
      onToast?.(pkg.kind === 'app'
        ? t('packages.installed_toast', '{{name}} installed. ShadowMountPlus puts it on the home screen.', { name: pkg.name })
        : t('packages.installed_payload_toast', '{{name}} installed.', { name: pkg.name }))
      refreshInstalledApps()
      onRefreshPayloads?.()
    }, [onToast, onRefreshPayloads, refreshInstalledApps, t]),
    onError: useCallback((pkg, message) => {
      onToast?.(t('packages.install_failed', '{{name}}: install failed. {{message}}', { name: pkg.name, message }), 'error')
    }, [onToast, t]),
  })

  const handleRemovePackage = (pkg) => {
    const remove = async () => {
      const result = await removePackage(pkg.title_id)
      if (result.ok) onToast?.(t('packages.removed', '{{name}} removed', { name: pkg.name }))
      else onToast?.(t('packages.remove_failed', 'Remove failed: {{message}}', { message: result.message }), 'error')
      refreshInstalledApps()
    }
    if (!onConfirm) return remove()
    onConfirm(
      t('packages.remove_title', 'Remove app'),
      t('packages.remove_message', 'Remove {{name}} and its folder {{path}} from the PS5?', { name: pkg.name, path: `/data/homebrew/${pkg.title_id}` }),
      remove,
    )
  }

  const apps = useMemo(() => packages.list.filter((pkg) => pkg.kind === 'app'), [packages.list])

  /* ---- Source-grouped data with statusInfo ---- */
  const enrichedSources = useMemo(() => {
    // ELF payloads shipped in ZIP packages join the source of the catalog that lists them.
    const zipPayloads = packagePayloads(packages.list)
    const ngIndex = (sources || []).findIndex((src) => normalizeUrl(src.url) === normalizeUrl(SELF_UPDATE_REPOSITORY_URL))
    const zipIndex = ngIndex >= 0 ? ngIndex : 0
    return (sources || []).map((src, index) => {
      const rawPayloads = index === zipIndex ? [...(src.payloads || []), ...zipPayloads] : (src.payloads || [])
      const filteredPayloads = rawPayloads.filter((p) => isRepositoryPayloadVisible(p, src.url))
      const enrichedPayloads = filteredPayloads.map((p) => {
        const statusInfo = getPayloadStatus({
          payload: p,
          srcUrl: src.url,
          items,
          self,
          sources,
          multiSources,
        })
        return {
          ...p,
          statusInfo,
          isInstalled: statusInfo.isInstalled,
          isUpdate: statusInfo.isUpdate,
        }
      })

      return {
        ...src,
        payloads: enrichedPayloads,
      }
    })
  }, [sources, items, multiSources, self, packages.list])

  const allPayloads = useMemo(() => enrichedSources.flatMap((src) => src.payloads), [enrichedSources])
  const categoryTotals = useMemo(() => categoryCounts(allPayloads), [allPayloads])
  const allCategories = useMemo(() => Object.keys(categoryTotals).sort(), [categoryTotals])
  // Second chip row: the groups of the chosen category, when it has more than one.
  const categoryGroups = useMemo(
    () => (categoryFilter ? groupCounts(allPayloads.filter((p) => p.category === categoryFilter)) : []),
    [allPayloads, categoryFilter]
  )
  const selectCategory = (category, group = '') => {
    setCategoryFilter(category)
    setGroupFilter(group)
  }

  const updateCount = useMemo(() => allPayloads.filter((p) => p.isUpdate).length, [allPayloads])

  const payloadGroups = useMemo(() => enrichedSources.map((src) => [src.url, src.payloads]), [enrichedSources])
  const appGroups = useMemo(() => [[PACKAGE_CATALOG_URL, apps]], [apps])
  const newCount = useMemo(() => countNew(payloadGroups, seenState), [payloadGroups, seenState])
  const newAppCount = useMemo(() => countNew(appGroups, seenState), [appGroups, seenState])
  // Opening an entry's details marks it seen, on the PS5 so every browser agrees.
  const markSeen = useCallback((srcUrl, entry) => {
    const state = seenRef.current
    if (!entry || !isNew(entry, srcUrl, state)) return
    const seen = nextSeen(state, newKey(srcUrl, entry), [...payloadGroups, ...appGroups])
    applySeen({ ...state, seen })
    saveSeen({ seen })
      .then((saved) => { if (saved && seenRef.current?.seen === seen) applySeen(saved) })
      .catch(() => { /* stays seen in this window */ })
  }, [payloadGroups, appGroups, applySeen])
  const markAllSeen = () => {
    saveSeen({ all: true })
      .then((saved) => { if (saved) { applySeen(saved); setNewOnly(false) } })
      .catch(() => { /* the marks stay */ })
  }
  const toggleNewOnly = () => { setNewOnly(!newOnly); setUpdatesOnly(false) }

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const resolvedPayloadData = useMemo(() => {
    if (!selectedPayload) return null

    const targetPayload =
      selectedPayload.payload ||
      (typeof selectedPayload === 'object' && (selectedPayload.name || selectedPayload.id || selectedPayload.filename)
        ? selectedPayload
        : null)

    const targetIdentifier =
      selectedPayload.payload?.id ||
      selectedPayload.id ||
      selectedPayload.payload?.filename ||
      selectedPayload.filename ||
      (typeof selectedPayload === 'string' ? selectedPayload : null)

    const targetSrcId = selectedPayload.srcId || null
    const targetSrcUrl = selectedPayload.srcUrl || null

    // Check candidate sources from enrichedSources first so that fresh status is always picked up
    const candidateSources = targetSrcId
      ? [
          enrichedSources.find((s) => s.id === targetSrcId),
          ...enrichedSources.filter((s) => s.id !== targetSrcId),
        ].filter(Boolean)
      : (targetSrcUrl
          ? [
              enrichedSources.find((s) => s.url === targetSrcUrl),
              ...enrichedSources.filter((s) => s.url !== targetSrcUrl),
            ].filter(Boolean)
          : enrichedSources)

    for (const src of candidateSources) {
      const match = src.payloads?.find(
        (candidate) =>
          (targetIdentifier && candidate.id === targetIdentifier) ||
          (targetIdentifier && candidate.filename === targetIdentifier) ||
          (targetIdentifier && candidate.filename?.toLowerCase() === targetIdentifier.toLowerCase()) ||
          (targetPayload && (candidate.id === targetPayload.id || candidate.filename === targetPayload.filename))
      )
      if (match) {
        return {
          payload: match,
          srcId: src.id,
          srcUrl: src.url,
          statusInfo: match.statusInfo,
          isInstalled: match.isInstalled,
          isUpdate: match.isUpdate,
        }
      }
    }

    if (targetPayload && (targetPayload.name || targetPayload.id || targetPayload.filename)) {
      const srcUrl =
        targetSrcUrl ||
        (targetSrcId ? enrichedSources.find((s) => s.id === targetSrcId)?.url : enrichedSources[0]?.url) ||
        ''
      const statusInfo = getPayloadStatus({
        payload: targetPayload,
        srcUrl,
        items,
        self,
        sources,
        multiSources,
      })
      return {
        ...selectedPayload,
        payload: targetPayload,
        srcId: targetSrcId || enrichedSources[0]?.id || '',
        srcUrl,
        statusInfo,
        isInstalled: statusInfo.isInstalled,
        isUpdate: statusInfo.isUpdate,
      }
    }

    return null
  }, [selectedPayload, enrichedSources, items, sources, multiSources, self])

  const currentDetailId =
    resolvedPayloadData?.payload?.id ||
    (resolvedPayloadData?.payload
      ? slug(resolvedPayloadData.payload.name || resolvedPayloadData.payload.filename)
      : null)
  const isDetailInstalling = Boolean(installingPayloadId && currentDetailId === installingPayloadId)

  const seenLoaded = seenState !== null
  useEffect(() => {
    if (resolvedPayloadData) markSeen(resolvedPayloadData.srcUrl, resolvedPayloadData.payload)
  }, [resolvedPayloadData, markSeen, seenLoaded])
  useEffect(() => {
    if (selectedApp) markSeen(PACKAGE_CATALOG_URL, selectedApp)
  }, [selectedApp, markSeen, seenLoaded])

  useLayoutEffect(() => {
    const mainEl = document.querySelector('main')
    if (!mainEl) return

    if (resolvedPayloadData) {
      mainEl.scrollTop = 0
    } else {
      mainEl.scrollTop = savedScroll
    }
  }, [resolvedPayloadData, savedScroll])

  useEffect(() => {
    if (selectedPayload && !resolvedPayloadData && !loading && repoData) {
      handleCloseDetail()
    }
  }, [selectedPayload, resolvedPayloadData, loading, repoData, handleCloseDetail])

  const handleInstallClick = (payload, srcId, srcUrl, statusInfo) => {
    if (payload.package) {
      pkgInstall.start(payload.package, payload.elf)
      return
    }
    // If there is an install conflict across repositories
    if (statusInfo?.hasConflict && statusInfo?.conflictSlot) {
      const srcObj = enrichedSources.find((s) => s.id === srcId || s.url === srcUrl)
      setConflictPrompt({
        payload,
        srcId,
        srcUrl,
        conflictSlot: statusInfo.conflictSlot,
        thisSourceName: srcObj?.name || 'this repository',
      })
      return
    }

    onInstall(payload, srcId, srcUrl)
  }

  if (selectedApp && tab === 'apps') {
    // The entry as the list has it now, so an install or removal shows at once.
    const pkg = apps.find((a) => a.id === selectedApp.id) || selectedApp
    const detail = appDetail(pkg, installedApps)
    return (
      <div className="w-full min-w-0 max-w-full">
        <PackageInstallDialog job={pkgInstall.job} freeBytes={installedApps?.free_bytes} onHide={pkgInstall.hide} />
        <PayloadDetailPanel
          payload={detail.payload}
          isInstalled={detail.isInstalled}
          isUpdate={detail.isUpdate}
          externalLinkUrl={externalLinkUrl}
          setExternalLinkUrl={setExternalLinkUrl}
          onClose={closeApp}
          facts={<PackageFacts pkg={pkg} />}
          actions={<PackageActions pkg={pkg} state={detail.state} installing={pkgInstall.job?.pkg.id === pkg.id} busy={Boolean(pkgInstall.job)}
            onInstall={(p) => pkgInstall.start(p)} onRemove={handleRemovePackage} onOpenRepo={setExternalLinkUrl} />}
        />
      </div>
    )
  }

  if (selectedPayload && !resolvedPayloadData && (loading || !repoData)) {
    return (
      <div className="py-24 flex flex-col items-center justify-center space-y-4">
        <Loader2 className="w-10 h-10 text-ps-blue animate-spin" />
        <p className="text-zinc-400 font-medium">{t("storage_hub.loading", "Loading repository...")}</p>
      </div>
    )
  }

  if (resolvedPayloadData) {
    return (
      <div className="w-full min-w-0 max-w-full">
        <PackageInstallDialog job={pkgInstall.job} freeBytes={installedApps?.free_bytes} onHide={pkgInstall.hide} />
        <PayloadDetailPanel
          payload={resolvedPayloadData.payload}
          srcId={resolvedPayloadData.srcId}
          srcUrl={resolvedPayloadData.srcUrl}
          statusInfo={resolvedPayloadData.statusInfo}
          isInstalled={resolvedPayloadData.isInstalled}
          isUpdate={resolvedPayloadData.isUpdate}
          isInstalling={isDetailInstalling}
          onDelete={onDelete}
          dependencies={dependencyInfo ? dependencyInfo(resolvedPayloadData.payload, resolvedPayloadData.srcUrl) : null}
          sourceName={sourceName}
          externalLinkUrl={externalLinkUrl}
          setExternalLinkUrl={setExternalLinkUrl}
          onClose={handleCloseDetail}
          onRestartSelf={onRestartSelf}
          onInstall={(p, sid, surl, sInfo) => {
            handleInstallClick(p, sid, surl, sInfo || resolvedPayloadData.statusInfo)
          }}
        />

        {/* Conflict Modal */}
        <Modal
          show={Boolean(conflictPrompt)}
          title={t("storage_hub.conflict_title", "Payload Conflict")}
          onClose={() => setConflictPrompt(null)}
          footer={
            <div className="flex flex-col sm:flex-row w-full gap-3">
              <button
                type="button"
                onClick={() => setConflictPrompt(null)}
                className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold uppercase text-sm transition-all"
              >
                {t("common.cancel", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  const cp = conflictPrompt
                  setConflictPrompt(null)
                  onInstall(cp.payload, cp.srcId, cp.srcUrl, {
                    mode: 'replace',
                    replaceSlot: cp.conflictSlot.slot,
                  })
                }}
                className="flex-1 py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black uppercase text-sm transition-all shadow-lg"
              >
                {t("storage_hub.conflict_replace", "Replace")}
              </button>
              <button
                type="button"
                onClick={() => {
                  const cp = conflictPrompt
                  setConflictPrompt(null)
                  onInstall(cp.payload, cp.srcId, cp.srcUrl, {
                    mode: 'keep_both',
                  })
                }}
                className="flex-1 py-3 px-4 rounded-xl bg-ps-blue hover:bg-ps-blue/80 text-white font-black uppercase text-sm transition-all shadow-lg"
              >
                {t("storage_hub.conflict_keep_both", "Keep both")}
              </button>
            </div>
          }
        >
          <p>
            {conflictPrompt &&
              t(
                "storage_hub.conflict_message",
                "\"{{name}}\" is already installed from {{otherSource}} ({{version}}). Install from {{thisSource}} too?",
                {
                  name: conflictPrompt.payload.name || conflictPrompt.payload.id,
                  otherSource: resolveSourceDisplayName(conflictPrompt.conflictSlot, sources),
                  version: conflictPrompt.conflictSlot.version || "",
                  thisSource: conflictPrompt.thisSourceName,
                }
              )}
          </p>
        </Modal>
      </div>
    )
  }

  return (
    <div className="space-y-12 animate-in fade-in duration-300">
      {setExternalLinkUrl && (
        <ExternalLinkModal url={externalLinkUrl} onClose={() => setExternalLinkUrl(null)} />
      )}
      <PackageInstallDialog job={pkgInstall.job} freeBytes={installedApps?.free_bytes} onHide={pkgInstall.hide} />
      {/* Conflict Modal */}
      <Modal
        show={Boolean(conflictPrompt)}
        title={t("storage_hub.conflict_title", "Payload Conflict")}
        onClose={() => setConflictPrompt(null)}
        footer={
          <div className="flex flex-col sm:flex-row w-full gap-3">
            <button
              type="button"
              onClick={() => setConflictPrompt(null)}
              className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold uppercase text-sm transition-all"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="button"
              onClick={() => {
                const cp = conflictPrompt
                setConflictPrompt(null)
                onInstall(cp.payload, cp.srcId, cp.srcUrl, {
                  mode: 'replace',
                  replaceSlot: cp.conflictSlot.slot,
                })
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black uppercase text-sm transition-all shadow-lg"
            >
              {t("storage_hub.conflict_replace", "Replace")}
            </button>
            <button
              type="button"
              onClick={() => {
                const cp = conflictPrompt
                setConflictPrompt(null)
                onInstall(cp.payload, cp.srcId, cp.srcUrl, {
                  mode: 'keep_both',
                })
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-ps-blue hover:bg-ps-blue/80 text-white font-black uppercase text-sm transition-all shadow-lg"
            >
              {t("storage_hub.conflict_keep_both", "Keep both")}
            </button>
          </div>
        }
      >
        <p>
          {conflictPrompt &&
            t(
              "storage_hub.conflict_message",
              "\"{{name}}\" is already installed from {{otherSource}} ({{version}}). Install from {{thisSource}} too?",
              {
                name: conflictPrompt.payload.name || conflictPrompt.payload.id,
                otherSource: resolveSourceDisplayName(conflictPrompt.conflictSlot, sources),
                version: conflictPrompt.conflictSlot.version || "",
                thisSource: conflictPrompt.thisSourceName,
              }
            )}
        </p>
      </Modal>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight min-w-0">
          {t("storage_hub.title_1", "Get")} <span className="text-ps-blue">{t("storage_hub.title_2", "Payloads")}</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto min-w-0 max-w-full">
          {isSearchOpen ? (
            <div className="flex items-center bg-black/40 border border-white/10 rounded-full px-3 py-1.5 sm:px-4 sm:py-2 focus-within:border-ps-blue/50 transition-all w-full sm:w-64 md:w-80 max-w-full">
              <Search className="w-4 h-4 sm:w-5 sm:h-5 text-ps-blue mr-2 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={t("storage_hub.search_placeholder", "Search payloads by name or description...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-transparent border-none outline-none text-white w-full text-xs sm:text-sm font-medium placeholder:text-zinc-600 min-w-0"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsSearchOpen(false)
                    setSearch('')
                  }
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="p-1 hover:text-white text-zinc-500 shrink-0"
                  title={t("app.buttons.clear", "Clear")}
                >
                  <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false)
                  setSearch('')
                }}
                className="p-1 hover:text-white text-zinc-500 ml-1 shrink-0"
                title={t("app.buttons.close", "Close")}
              >
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              className={cn(
                "p-3 rounded-full transition-colors flex items-center justify-center",
                search ? "bg-ps-blue/20 text-ps-blue" : "bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10"
              )}
              title={t("storage_hub.search_placeholder", "Search payloads by name or description...")}
            >
              <Search className="w-6 h-6" />
            </button>
          )}

          <div className="relative">
            <button
              type="button"
              className={cn(
                "p-3 rounded-full transition-colors flex items-center justify-center",
                sortMode !== 'name' ? "bg-ps-blue/20 text-ps-blue" : "bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10"
              )}
              title={`${t("storage_hub.sort_by", "Sort by:")} ${
                sortMode === 'category'
                  ? t("storage_hub.sort_category", "Category")
                  : sortMode === 'update_time'
                  ? t("storage_hub.sort_time", "Update Time")
                  : sortMode === 'stars'
                  ? t("storage_hub.sort_stars", "GitHub Stars")
                  : t("storage_hub.sort_name", "Name")
              }`}
            >
              <ArrowUpDown className="w-6 h-6" />
            </button>
            <select
              value={sortMode}
              onChange={(e) => handleSortChange(e.target.value)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              title={t("storage_hub.sort_by", "Sort by:")}
            >
              <option value="name" className="bg-[#121214] text-white">{t("storage_hub.sort_name", "Name")}</option>
              <option value="category" className="bg-[#121214] text-white">{t("storage_hub.sort_category", "Category")}</option>
              <option value="update_time" className="bg-[#121214] text-white">{t("storage_hub.sort_time", "Update Time")}</option>
              <option value="stars" className="bg-[#121214] text-white">{t("storage_hub.sort_stars", "GitHub Stars")}</option>
            </select>
          </div>

          <a
            href="#/sources"
            className="p-3 rounded-full transition-colors flex items-center justify-center bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10"
            title={t("storage_hub.manage_sources", "Manage sources")}
            aria-label={t("storage_hub.manage_sources", "Manage sources")}
          >
            <Plus className="w-6 h-6" />
          </a>

          <button
            type="button"
            onClick={() => { fetchRemote(true); if (tab === 'apps') loadPackages(true) }}
            disabled={loading}
            className="p-3 rounded-full transition-colors flex items-center justify-center bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-50"
            title={t("storage_hub.refresh", "Refresh Repository")}
          >
            <RefreshCw className={cn("w-6 h-6", loading && "animate-spin text-ps-blue")} />
          </button>

          {!isPS5 && (
            <label
              className="p-3 rounded-full transition-colors flex items-center justify-center bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              title={t("storage_hub.upload_btn", "Upload ELF Payload")}
            >
              <Upload className="w-6 h-6" />
              <input type="file" className="hidden" onChange={onUpload} accept={isIOS ? undefined : ".elf,.bin"} />
            </label>
          )}
        </div>
      </div>

      {/* Payloads | Apps */}
      <div className="inline-flex p-1 -mt-6 rounded-2xl bg-white/[0.03] border border-white/10" role="tablist">
        {[['payloads', t("storage_hub.tab_payloads", "Payloads"), allPayloads.length], ['apps', t("storage_hub.tab_apps", "Apps"), apps.length]].map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "px-5 py-2.5 rounded-xl font-extrabold transition-colors",
              isPS5 ? "text-base" : "text-sm",
              tab === key ? "bg-ps-blue text-white" : "text-zinc-400 hover:text-white"
            )}
          >
            {label}
            {count > 0 && <span className="ml-1.5 text-xs font-semibold opacity-70">{count}</span>}
          </button>
        ))}
      </div>

      {tab === 'apps' && (
        <PackagesView
          apps={apps}
          loading={packages.loading}
          error={packages.error}
          onRetry={() => loadPackages(true)}
          installed={installedApps}
          smpRunning={smpRunning}
          onStartSmp={smpItem && onLaunch ? () => onLaunch(smpItem.slot, { name: smpItem.name || 'ShadowMountPlus' }) : null}
          job={pkgInstall.job}
          onInstall={(pkg) => pkgInstall.start(pkg)}
          onRemove={handleRemovePackage}
          onOpenRepo={setExternalLinkUrl}
          onOpen={openApp}
          search={search}
          sortMode={sortMode}
          isNew={(pkg) => isNew(pkg, PACKAGE_CATALOG_URL, seenState)}
          newCount={newAppCount}
          newOnly={newOnly}
          onToggleNew={toggleNewOnly}
          onMarkAllSeen={markAllSeen}
        />
      )}

      {tab === 'payloads' && (<>

      {(allCategories.length > 1 || pendingUpdates > 0 || updateCount > 0 || updatesOnly || newCount > 0 || newOnly) && (
        <div className="space-y-3 -mt-6">
          <div className="flex flex-wrap items-center gap-2">
            {(updateCount > 0 || updatesOnly) && (
              <button
                id="storage-updates"
                type="button"
                onClick={() => { setUpdatesOnly(!updatesOnly); setNewOnly(false) }}
                aria-pressed={updatesOnly}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold transition-colors border focus:outline-none focus:ring-2 focus:ring-ps-blue",
                  isPS5 ? "text-sm" : "text-xs",
                  updatesOnly
                    ? "bg-amber-500/20 text-amber-300 border-amber-400/60"
                    : "bg-white/5 text-amber-300/80 border-white/10 hover:text-amber-200 hover:bg-white/10"
                )}
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                {t("storage_hub.updates_filter", "Updates")}
                <span className="font-semibold opacity-80">{updateCount}</span>
              </button>
            )}
            {(newCount > 0 || newOnly) && (
              <NewFilter count={newCount} active={newOnly} onToggle={toggleNewOnly} onMarkAll={markAllSeen} />
            )}
            {/* Leads to the dashboard's updates section, where "Update all" lists and runs them. Same count as the menu badge. */}
            {pendingUpdates > 0 && onShowUpdates && (
              <button
                type="button"
                onClick={onShowUpdates}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-ps-blue hover:bg-ps-blue/80 text-white font-bold text-xs sm:text-sm transition-all focus:outline-none focus:ring-2 focus:ring-white mr-2"
              >
                <ArrowRight className="w-4 h-4" />
                <span>{t("storage_hub.show_updates", "Show updates ({{count}})", { count: pendingUpdates })}</span>
              </button>
            )}
            {allCategories.length > 1 && ['', ...allCategories].map((cat) => (
              <button
                key={cat || 'all'}
                type="button"
                onClick={() => selectCategory(cat)}
                aria-pressed={categoryFilter === cat}
                className={cn(
                  "px-3 py-1.5 rounded-full font-bold transition-colors border",
                  isPS5 ? "text-sm" : "text-xs",
                  categoryFilter === cat
                    ? "bg-ps-blue/20 text-ps-blue border-ps-blue/50"
                    : "bg-white/5 text-zinc-400 border-white/10 hover:text-white hover:bg-white/10"
                )}
              >
                {cat ? t(`category.${cat}`, categoryLabel(cat)) : t("storage_hub.category_all", "All")}
                <span className={cn("ml-1.5 font-semibold", categoryFilter === cat ? "text-ps-blue/80" : "text-zinc-500")}>
                  {cat ? categoryTotals[cat] : allPayloads.length}
                </span>
              </button>
            ))}
          </div>
          {/* Second row: the groups of the chosen category. The PS5 browser moves focus here with D-pad down. */}
          {categoryGroups.length > 1 && (
            <GroupChips
              className="pt-3 pl-3 border-t border-white/10 border-l-[3px] border-l-ps-blue/60"
              groups={categoryGroups}
              value={groupFilter}
              onChange={setGroupFilter}
              allLabel={t("storage_hub.group_all", "All {{category}}", { category: t(`category.${categoryFilter}`, categoryLabel(categoryFilter)) })}
              allCount={categoryTotals[categoryFilter] || 0}
            />
          )}
        </div>
      )}

      {/* Cloud Repository Section */}
      <section id="cloud-repository" className="space-y-6 -mx-3 sm:-mx-6 md:-mx-10 lg:-mx-11">
        {loading && !repoData ? (
          <div className="py-24 glass-panel rounded-ps-3xl border-white/5 flex flex-col items-center justify-center space-y-6">
            <Loader2 className="w-16 h-16 text-ps-blue animate-spin" />
            <p className="label-caps">{t("storage_hub.syncing", "Syncing with Repository...")}</p>
          </div>
        ) : error ? (
          <div className="py-20 glass-card rounded-ps-3xl border-red-500/20 flex flex-col items-center justify-center space-y-6 bg-red-950/5">
            <AlertTriangle className="w-16 h-16 text-red-500 opacity-50" />
            <div className="text-center">
              <p className="text-xl font-bold text-white uppercase tracking-tight">{t("storage_hub.repo_unavailable", "Repository Unavailable")}</p>
              <p className="text-zinc-500 mt-1">{t("storage_hub.repo_unavailable_desc", "Check your internet connection and try again.")}</p>
            </div>
            <button onClick={() => fetchRemote(true)} className="px-8 py-3 bg-white/5 border border-white/10 hover:bg-white/10 text-white rounded-xl font-bold uppercase text-xs transition-all">{t("storage_hub.retry_btn", "Retry Connection")}</button>
          </div>
        ) : enrichedSources.length > 0 ? (
          /* ===== REPOSITORY CATALOGS ===== */
          <div className="space-y-4">
            {search.trim() === '' && categoryFilter === '' && !updatesOnly && !newOnly && (
              <StarterPacks
                findEntry={findRepoEntryById}
                items={items}
                firmware={self?.firmware}
                groupNames={parseGroups(config?.AUTOLOAD_GROUPS).map((g) => g.name)}
                onInstallPack={onInstallPack}
                isRunning={isRunning}
                onOpenRepo={setExternalLinkUrl}
                onSelect={(entry) => {
                  // Open the details of the catalog card this entry belongs to.
                  const src = enrichedSources.find((x) => x.id === entry.source_id)
                  const p = src?.payloads.find((x) => x.id === entry.id)
                  if (p) handlePayloadSelect({ payload: p, srcId: src.id, srcUrl: src.url, statusInfo: p.statusInfo, isInstalled: p.isInstalled, isUpdate: p.isUpdate })
                }}
              />
            )}
            {enrichedSources.map((src) => {
              let availablePayloads = src.payloads.filter((p) =>
                (!categoryFilter || p.category === categoryFilter) && (!groupFilter || groupOf(p) === groupFilter) &&
                (!updatesOnly || p.isUpdate) && (!newOnly || isNew(p, src.url, seenState)))

              if (search.trim() !== '') {
                const q = search.toLowerCase()
                availablePayloads = availablePayloads.filter(
                  (p) =>
                    (p.name && p.name.toLowerCase().includes(q)) ||
                    (p.id && p.id.toLowerCase().includes(q)) ||
                    (p.filename && p.filename.toLowerCase().includes(q)) ||
                    (p.description && p.description.toLowerCase().includes(q))
                )
              }

              // Auto-expand if there's only 1 source, otherwise respect state or active search
              // A search or category filter opens every catalog, but each can still be closed by hand.
              const filtering = search.trim() !== '' || categoryFilter !== '' || updatesOnly || newOnly
              // Sources without a match are hidden while searching or filtering.
              if (filtering && availablePayloads.length === 0) return null
              const isExpanded = enrichedSources.length === 1 ||
                (filtering ? !collapsedSources.includes(src.id) : expandedSource === src.id)

              let hasMultipleCategories = false
              let groupedPayloads = {}
              let categories = []

              if (sortMode === 'category' && search.trim() === '') {
                groupedPayloads = availablePayloads.reduce((acc, p) => {
                  const catName = p.category ? t(`category.${p.category}`, categoryLabel(p.category)) : t("storage_hub.uncategorized", "Uncategorized")
                  if (!acc[catName]) acc[catName] = []
                  acc[catName].push(p)
                  return acc
                }, {})
                categories = Object.keys(groupedPayloads).sort()
                for (const cat of categories) groupedPayloads[cat] = pinUpdatesFirst(groupedPayloads[cat])
                hasMultipleCategories = categories.length > 1
              } else {
                availablePayloads.sort((a, b) => {
                  if (sortMode === 'update_time') {
                    const dateA = a.last_update || ''
                    const dateB = b.last_update || ''
                    return dateB.localeCompare(dateA)
                  } else if (sortMode === 'stars') {
                    // Most stars first; payloads without a known count go last, by name.
                    return (b.stars ?? -1) - (a.stars ?? -1) || (a.name || '').localeCompare(b.name || '')
                  } else if (sortMode === 'name') {
                    const nameA = a.name || a.filename || ''
                    const nameB = b.name || b.filename || ''
                    return nameA.localeCompare(nameB)
                  }
                  return 0
                })
              }
              availablePayloads = pinUpdatesFirst(availablePayloads)

              return (
                <div
                  key={src.id}
                  className={cn(
                    multiSources
                      ? "bg-ps-card border border-ps-border rounded-ps-3xl overflow-hidden"
                      : "flex flex-col space-y-4"
                  )}
                >
                  {!multiSources && src.last_update > 0 && (
                    <p className="px-3 sm:px-4 text-xs uppercase tracking-widest text-zinc-500">
                      {t("storage_hub.last_sync", "Last Sync: {{date}}", {
                        date: formatSyncTime(src.last_update, i18n.resolvedLanguage, isPS5),
                      })}
                    </p>
                  )}
                  {!multiSources && <SourceRetryNote src={src} className="px-3 sm:px-4" />}

                  {multiSources && (
                    <button
                      onClick={() => filtering
                        ? setCollapsedSources((ids) => (isExpanded ? [...ids, src.id] : ids.filter((id) => id !== src.id)))
                        : setExpandedSource(isExpanded ? null : src.id)}
                      className="w-full flex items-center justify-between px-4 py-3.5 sm:px-6 sm:py-4 md:px-6 md:py-5 hover:bg-white/5 transition-colors"
                    >
                      <div className="flex items-center space-x-4">
                        <div className="p-2.5 bg-ps-blue/10 rounded-xl">
                          <Globe className="w-5 h-5 text-ps-blue" />
                        </div>
                        <div className="text-left">
                          <p className="font-bold text-white text-lg">{src.name}</p>
                          <SourceRetryNote src={src} />
                          {src.last_update > 0 && (
                            <p className="text-xs text-zinc-500 uppercase tracking-widest mt-1">
                              {t("storage_hub.updated_at", "Updated {{date}}", {
                                date: formatSyncTime(src.last_update, i18n.resolvedLanguage, isPS5),
                              })}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center space-x-3">
                        <span className="px-3 py-1 rounded-full bg-white/5 text-zinc-500 text-xs font-bold">
                          {t("storage_hub.payload_count", "{{count}} payloads", { count: availablePayloads.length })}
                        </span>
                        {enrichedSources.length > 1 && (
                          <ChevronDown
                            className={cn(
                              "w-5 h-5 text-zinc-500 transition-transform",
                              isExpanded && "rotate-180"
                            )}
                          />
                        )}
                      </div>
                    </button>
                  )}

                  {isExpanded && (
                    <div className={cn(multiSources ? "border-t border-white/5 p-3 sm:p-4 md:p-4.5" : "")}>
                      {src.payloads.length === 0 ? (
                        <div className="py-12 flex flex-col items-center justify-center space-y-3 text-zinc-600">
                          <p className="text-sm font-bold uppercase tracking-widest italic">
                            {t("storage_hub.source_empty", "Source is empty")}
                          </p>
                        </div>
                      ) : hasMultipleCategories ? (
                        categories.map((cat) => (
                          <div key={cat} className="space-y-4 mb-8 last:mb-0">
                            <h4 className="text-white/80 font-bold uppercase tracking-widest text-sm px-2">{cat}</h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4 md:gap-5">
                              {groupedPayloads[cat].map((p) => (
                                <PayloadCard
                                  key={p.id || p.filename}
                                  payload={p}
                                  statusInfo={p.statusInfo}
                                  isUpdate={p.isUpdate}
                                  isInstalled={p.isInstalled}
                                  isNew={isNew(p, src.url, seenState)}
                                  onOpenRepo={setExternalLinkUrl} firmware={self?.firmware}
                                  groupLabel={p.group ? groupName(t, groupOf(p)) : null}
                                  onGroupClick={() => selectCategory(p.category || '', groupOf(p))}
                                  href={formatHash({ type: 'payload', filename: p.filename, srcId: src.id })}
                                  onClick={() =>
                                    handlePayloadSelect({
                                      payload: p,
                                      srcId: src.id,
                                      srcUrl: src.url,
                                      statusInfo: p.statusInfo,
                                      isInstalled: p.isInstalled,
                                      isUpdate: p.isUpdate,
                                    })
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4 md:gap-5">
                          {availablePayloads.map((p) => (
                            <PayloadCard
                              key={p.id || p.filename}
                              payload={p}
                              statusInfo={p.statusInfo}
                              isUpdate={p.isUpdate}
                              isInstalled={p.isInstalled}
                              isNew={isNew(p, src.url, seenState)}
                              onOpenRepo={setExternalLinkUrl} firmware={self?.firmware}
                                  groupLabel={p.group ? groupName(t, groupOf(p)) : null}
                                  onGroupClick={() => selectCategory(p.category || '', groupOf(p))}
                                  href={formatHash({ type: 'payload', filename: p.filename, srcId: src.id })}
                              onClick={() =>
                                handlePayloadSelect({
                                  payload: p,
                                  srcId: src.id,
                                  srcUrl: src.url,
                                  statusInfo: p.statusInfo,
                                  isInstalled: p.isInstalled,
                                  isUpdate: p.isUpdate,
                                })
                              }
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div className="py-20 border-2 border-dashed border-white/5 rounded-ps-3xl flex flex-col items-center justify-center space-y-4 bg-white/[0.01]">
            <CloudDownload className="w-16 h-16 text-white/5" />
            <p className="text-zinc-500 font-bold uppercase tracking-widest text-sm italic">
              {t("storage_hub.repo_empty", "Repository is empty")}
            </p>
          </div>
        )}
      </section>

      {/* USB Storage Section */}
      <Section id="usb-storage" title={t("storage_hub.usb_storage_title", "USB Storage")}
        count={payloads.filter((p) => p.includes('/mnt/usb')).length}
        className="-mx-3 sm:-mx-6 md:-mx-10 lg:-mx-11" headerClassName="px-3 sm:px-4 md:px-6">
        <div className={cn("grid gap-4", isPS5 ? "grid-cols-2" : "grid-cols-1 lg:grid-cols-2")}>
          {payloads.filter((p) => p.includes('/mnt/usb')).length === 0 ? (
            <div className="col-span-full py-20 border-2 border-dashed border-white/5 rounded-ps-3xl flex flex-col items-center justify-center space-y-6 bg-white/[0.01]">
              <div className="relative">
                <HardDrive className="w-16 h-16 text-white/5" />
                {!config?.SCAN_USB_PAYLOADS && (
                  <div className="absolute -top-1 -right-1 bg-amber-500/20 rounded-full p-1 border border-amber-500/50">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                  </div>
                )}
              </div>
              <div className="text-center space-y-2">
                <p className="text-zinc-500 font-bold uppercase tracking-widest text-sm italic">
                  {t("storage_hub.no_usb_payloads", "No USB Payloads Found")}
                </p>
                {!config?.SCAN_USB_PAYLOADS && (
                  <p className="text-xs text-zinc-600 max-w-xs mx-auto leading-relaxed">
                    {t("storage_hub.usb_scan_disabled_1", "Extended USB scanning is currently disabled.")} <br />
                    <span
                      dangerouslySetInnerHTML={{
                        __html: t(
                          "storage_hub.usb_scan_disabled_2",
                          "Enable <strong>\"Scan USB Payloads\"</strong> in settings to search for payloads on connected drives."
                        ),
                      }}
                    />
                  </p>
                )}
              </div>
            </div>
          ) : (
            payloads
              .filter((p) => p.includes('/mnt/usb'))
              .map((path) => {
                const match = findRepoEntryByBaseName(path)
                // Offer the repository copy when it is the same version or newer and not installed yet.
                const fileVersion = parsePayloadName(path).version
                // Already installed (from any source)? Then show that instead of offering it again.
                const base = getBaseName(path)
                const installed = items.find((item) => item.kind === 'repo' && getBaseName(item.filename) === base)
                const offerRepo = match && !installed &&
                  (!fileVersion || !match.version || compareVersions(match.version, fileVersion) >= 0)
                return (
                  <div
                    key={path}
                    className="group flex flex-row items-center justify-between p-4 md:p-6 glass-card rounded-ps-2xl border-white/10 hover:border-ps-blue/30 gap-4"
                  >
                    <div className="flex items-center space-x-4 md:space-x-6 min-w-0 flex-1">
                      {match?.icon ? (
                        <PayloadIcon icon={match.icon} name={path.split('/').pop()} className="w-14 h-14 md:w-16 md:h-16 text-xl shrink-0" />
                      ) : (
                        <div className="p-3 md:p-4 bg-white/5 rounded-2xl group-hover:bg-ps-blue/10 transition-colors shrink-0">
                          <Usb className="w-6 h-6 md:w-8 md:h-8 text-zinc-400 group-hover:text-ps-blue transition-colors" />
                        </div>
                      )}
                      <div className="space-y-1 min-w-0 flex-1">
                        <PayloadName path={path} displayName={match?.name || null} className="text-xl md:text-2xl text-white [&_.truncate]:whitespace-normal [&_.truncate]:break-words" stacked hideIcon={true} />
                        <p className="text-[10px] text-zinc-600 font-medium font-mono uppercase tracking-tighter opacity-60 truncate">
                          {path}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-stretch gap-2 shrink-0">
                      {installed && (
                        <div className="flex items-center gap-2 text-xs md:text-sm text-emerald-400 font-bold max-w-[16rem]">
                          <CheckCircle2 className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
                          <span className="break-words">
                            {t("storage_hub.usb_already_installed", "Installed: {{version}} ({{source}})", {
                              version: installed.version || '?',
                              source: installed.source_name || resolveSourceDisplayName(installed, sources),
                            })}
                          </span>
                        </div>
                      )}
                      {offerRepo && (
                        <button
                          onClick={() => onInstall(match, match.source_id, match.source_url)}
                          title={t("storage_hub.install_from_repo_hint", "The repository copy is checked for integrity and gets updates through Payload Manager; a USB file never updates.")}
                          className="flex items-center space-x-2 px-3 py-2 bg-ps-blue hover:bg-ps-blue/80 text-white rounded-lg font-bold text-xs transition-all"
                        >
                          <CloudDownload className="w-4 h-4" />
                          <span>{t("storage_hub.install_from_repo", "Install from repo")}{match.version ? ` (${match.version})` : ''}</span>
                        </button>
                      )}
                      <button
                        onClick={() => onImportFromUsb(path)}
                        className="flex items-center space-x-2 px-3 py-2 bg-white/5 hover:bg-ps-blue text-white rounded-lg font-bold text-xs transition-all border border-white/10 hover:border-ps-blue group/btn"
                      >
                        <Database className="w-4 h-4 text-ps-blue group-hover/btn:text-white transition-colors" />
                        <span>{t("storage_hub.move_internal_btn", "Move to Internal")}</span>
                      </button>
                    </div>
                  </div>
                )
              })
          )}
        </div>
      </Section>
      </>)}

      {/* Footer Info for PS5 */}
      {isPS5 && (
        <div
          className={cn(
            "glass-card p-6 md:p-10 rounded-ps-3xl flex items-center gap-8 md:gap-12 border-white/10 bg-black/40 mt-12 md:mt-16",
            isPS5 ? "flex-row" : "flex-col md:flex-row"
          )}
        >
          <div className="flex flex-col items-center space-y-4 md:space-y-6 shrink-0">
            <div className="bg-white p-4 md:p-6 rounded-3xl">
              <QRCodeSVG value={`http://${ip}:8084`} size={isPS5 ? 160 : 120} level="M" />
            </div>
            <code className="text-white font-mono text-base md:text-lg font-black opacity-90 italic tracking-tight uppercase">
              {ip}:8084
            </code>
          </div>
          <div className="flex-1 space-y-3 md:space-y-4 text-center md:text-left">
            <h4 className="label-caps !text-white !opacity-100 text-xl md:text-2xl tracking-widest flex items-center justify-center md:justify-start space-x-3 md:space-x-4">
              <div className="w-1.5 h-6 md:w-2 md:h-8 bg-ps-blue rounded-full" />
              <span>{t("storage_hub.remote_management_title", "Remote Management")}</span>
            </h4>
            <p className="text-lg md:text-xl text-zinc-400 leading-relaxed italic font-medium max-w-3xl">
              {t(
                "storage_hub.remote_management_desc",
                "Access this dashboard from your computer or phone to manage and upload payloads directly from your local network."
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

export default StorageHub
