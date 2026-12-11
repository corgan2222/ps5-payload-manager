import { createRequestScope } from './utils/requestScope'
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import {
  Settings,
  Cpu,
  LayoutDashboard,
  Database,
  RefreshCw,
  Globe,
  Package,
  Heart,
  Menu,
  Terminal,
  X,
  Star,
  Trash2,
  Eraser,
  RotateCw
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import './App.css'
import { apiFetch, mutationFetch, saveConfigOnExit } from './utils/mutationRequest'

// Contexts
import { useRepository } from './contexts/RepositoryContext'

// Utilities
import { cn, isPS5, isSystemPayload, parsePayloadName, formatSourceTag } from './utils/helpers'
import { slug, compareVersions } from './utils/versions'
import { resolveSourceDisplayName, isOfficialSource, isGitHubUrl, normalizeUrl } from './utils/payloadStatus'
import { resolvePlan, planToAsk, orphanedDependencies, placeInGroup, groupDependencies, neededBy } from './utils/dependencies'
import DependencyDialog, { RemoveDependencies } from './components/ui/DependencyDialog'

// UI Components
import Toast from './components/ui/Toast'
import Modal from './components/ui/Modal'
import CardMenu from './components/ui/CardMenu'
import ExternalLinkModal from './components/ui/ExternalLinkModal'
import CleanupModal from './components/ui/CleanupModal'
import UpdatesSection from './components/ui/UpdatesSection'
import UpdateAllDialog from './components/ui/UpdateAllDialog'
import SelfRestartDialog from './components/ui/SelfRestartDialog'
import { runSelfRestart, pendingRestartVersion, reloadIntoNewBuild } from './utils/selfRestart'
import Section from './components/ui/Section'
import { listUpdates, listUsbUpdates, updatesSectionState, loadIgnored, IGNORED_KEY, updateKey } from './utils/updates'
import { setCollapsed } from './utils/sections'
import { catalogFooter, footerFormats } from './utils/catalogFooter'
import { cleanupCandidates } from './utils/cleanup'
import { resolvePack, withPackGroup } from './utils/starterPacks'
import { parseGroups, serializeGroups, cleanGroupName } from './utils/autoloadGroups'
import { runningPayloads, runningCards, norm, assignPorts, declaredProcessOwner, ambiguousFiles, processIdentities } from './utils/processPayload'
import { conflictPartners } from './utils/conflicts'
import { killProcess, killErrorText } from './utils/processKill'
import { catalogByChecksum, recognisedEntry, localCardFacts } from './utils/localPayload'
import { formatClockTime } from './utils/syncTime'
import LocalPayloadDialog from './components/ui/LocalPayloadDialog'
import useWebPorts from './hooks/useWebPorts'
import { getRepoUrl } from './utils/payloadStatus'
import { categoryLabel, groupName } from './utils/packages'
import NavButton from './components/ui/NavButton'
import PayloadButton from './components/ui/PayloadButton'
import PayloadIcon from './components/ui/PayloadIcon'
import PayloadName from './components/ui/PayloadName'
import LogoIcon from './components/ui/LogoIcon'
import ExternalInstallBar from './components/ui/ExternalInstallBar'
import ErrorBoundary from './components/ui/ErrorBoundary'

// Views
import StorageHub from './components/views/StorageHub'
import AutoloadView from './components/views/AutoloadView'
import SettingsView from './components/views/SettingsView'
import DonateView from './components/views/DonateView'
import AutoloadOverlay from './components/views/AutoloadOverlay'
import MoveFromUsbView from './components/views/MoveFromUsbView'
import LogViewer from './components/views/LogViewer'
import ManageSourcesView from './components/views/ManageSourcesView'
import ActiveProcessesView from './components/views/ActiveProcessesView'
import AutoloadGroups from './components/views/AutoloadGroups'
import { useHistoryNavigation, getRouteFromHash } from './hooks/useHistoryNavigation'

let toastSeq = 0

function App() {
  const { t, i18n } = useTranslation();
  const { getRepoEntry, findRepoEntryById, findRepoEntryByBaseName, fetchRemote, clearCache, sources } = useRepository()
  const [items, setItems] = useState([])
  const [selfUpdate, setSelfUpdate] = useState(null)
  const [cleanupOpen, setCleanupOpen] = useState(false)
  const [ignoredUpdates, setIgnoredUpdates] = useState(loadIgnored)
  const saveIgnored = (next) => {
    setIgnoredUpdates(next)
    try { localStorage.setItem(IGNORED_KEY, JSON.stringify(next)) } catch { /* private mode: only for this visit */ }
  }
  const [usbPayloads, setUsbPayloads] = useState([])
  const [uploadConflictModal, setUploadConflictModal] = useState({ show: false, file: null, folderName: '' })
  const [conflictPrompt, setConflictPrompt] = useState(null)
  const [externalLinkUrl, setExternalLinkUrlState] = useState(null)
  // In a desktop or phone browser GitHub links open right away; the PS5 browser
  // leaves the dashboard for them, so it keeps the confirmation.
  const setExternalLinkUrl = useCallback((url) => {
    if (url && !isPS5 && isGitHubUrl(url)) window.open(url, '_blank', 'noopener,noreferrer')
    else setExternalLinkUrlState(url)
  }, [])
  const [installingPayloadId, setInstallingPayloadId] = useState(null)
  const [view, setView] = useState(() => {
    if (typeof window !== 'undefined' && window.location?.hash) {
      const route = getRouteFromHash(window.location.hash)
      if (route.type === 'payload') return 'storage'
      if (route.type === 'move_from_usb' && !route.path) return 'storage'
      return route.type || 'dashboard'
    }
    return 'dashboard'
  })
  const [isFavoriteEditMode, setIsFavoriteEditMode] = useState(false)
  const [isManageMode, setIsManageMode] = useState(false)
  const [selectedPayload, setSelectedPayload] = useState(() => {
    if (typeof window !== 'undefined' && window.location?.hash) {
      const route = getRouteFromHash(window.location.hash)
      if (route.type === 'payload' && route.filename) {
        return { filename: route.filename, srcId: route.srcId }
      }
    }
    return null
  })
  const [autoloadDelayModal, setAutoloadDelayModal] = useState(false)
  const mainRef = useRef(null)

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0
    }
    window.scrollTo(0, 0)
  }, [view])

  const [sidebarExpanded, setSidebarExpanded] = useState(() => {
    const saved = localStorage.getItem('sidebarExpanded')
    return saved !== null ? JSON.parse(saved) : true
  })

  useEffect(() => {
    localStorage.setItem('sidebarExpanded', JSON.stringify(sidebarExpanded))
  }, [sidebarExpanded])
  const [autoloadStatus, setAutoloadStatus] = useState(null)
  const [logs, setLogs] = useState([])
  const [payloads, setPayloads] = useState([])
  const [config, setConfig] = useState({})
  // USB blacklist setting: hide USB files whose name contains an entry (case-insensitive).
  const isBlockedUsb = useMemo(() => {
    const blocked = String(config.USB_BLACKLIST || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)
    return (path) => path.startsWith('/mnt/usb') && blocked.some((entry) => path.split('/').pop().toLowerCase().includes(entry))
  }, [config.USB_BLACKLIST])
  const [ip, setIp] = useState('0.0.0.0')
  const [loading, setLoading] = useState(false)
  const [activeLoadingPayload, setActiveLoadingPayload] = useState(null)
  const [launchHistory, setLaunchHistory] = useState([])
  // Dashboard: which payloads are running, category filter, card menu.
  const [dashProcesses, setDashProcesses] = useState([])
  const [dashCategory, setDashCategory] = useState('')
  const [cardMenu, setCardMenu] = useState(null)
  const [appVersion, setAppVersion] = useState('')
  const [runningPrompt, setRunningPrompt] = useState(null)
  const [toasts, setToasts] = useState([])
  const [loadingPayloads, setLoadingPayloads] = useState(true)
  const [downloadModal, setDownloadModal] = useState({ show: false, name: '', progress: 0 })
  const [confirmModal, setConfirmModal] = useState({ show: false, title: '', message: '', onConfirm: null })
  const [moveFromUsbPath, setMoveFromUsbPath] = useState(() => {
    if (typeof window !== 'undefined' && window.location?.hash) {
      const route = getRouteFromHash(window.location.hash)
      if (route.type === 'move_from_usb') {
        return route.path || null
      }
    }
    return null
  })
  const [storageScrollTarget, setStorageScrollTarget] = useState(null)
  const [dashScrollTarget, setDashScrollTarget] = useState(null)
  const [updateRun, setUpdateRun] = useState(null)
  // Payload Manager restarting into a downloaded update (SelfRestartDialog), null when idle.
  const [selfRestart, setSelfRestart] = useState(null)
  const selfRestartActiveRef = useRef(false)
  // During "Update all" a Payload Manager update restarts only after the whole list.
  const updateAllActiveRef = useRef(false)
  const selfRestartDueRef = useRef(false)
  const [showLogs, setShowLogs] = useState(false)
  const payloadMeta = useMemo(() => ({}), [])

  const { navigate, handleSelectPayload, handleClosePayload } = useHistoryNavigation({
    view,
    setView,
    confirmModal,
    setConfirmModal,
    downloadModal,
    setDownloadModal,
    showLogs,
    setShowLogs,
    isManageMode,
    setIsManageMode,
    isFavoriteEditMode,
    setIsFavoriteEditMode,
    selectedPayload,
    setSelectedPayload,
    moveFromUsbPath,
    setMoveFromUsbPath,
    delayModal: autoloadDelayModal,
    setDelayModal: setAutoloadDelayModal,
    uploadConflictModal,
    setUploadConflictModal,
    conflictPrompt,
    setConflictPrompt,
    externalLinkUrl,
    setExternalLinkUrl,
  })
  const [favoritePayloads, setFavoritePayloads] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('favoritePayloads') || '[]')
      return Array.isArray(parsed) ? parsed.filter(p => typeof p === 'string') : []
    } catch { return [] }
  })
  const favoritesRef = useRef(favoritePayloads)
  const favoritesRevisionRef = useRef(0)
  const replaceFavorites = useCallback(next => {
    favoritesRef.current = next
    setFavoritePayloads(next)
  }, [])
  const favoritesTimerRef = useRef(null)
  const pendingFavoritesRef = useRef(null)

  const favoritesInFlightRef = useRef(false)
  const favoritesExitKeyRef = useRef(null)
  const savePendingFavorites = useCallback(async () => {
    if (favoritesInFlightRef.current) return
    favoritesInFlightRef.current = true
    try {
      while (pendingFavoritesRef.current !== null) {
        const submitted = pendingFavoritesRef.current
        let success = false
        try {
          const response = await mutationFetch('/set_config', {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ FAVORITES: submitted.join(',') }), keepalive: true,
          })
          success = response.ok
        } catch (err) { console.warn('Failed to save favorites to backend:', err) }
        if (pendingFavoritesRef.current === submitted) {
          if (success) pendingFavoritesRef.current = null
          break
        }
      }
    } finally { favoritesInFlightRef.current = false }
  }, [])
  const persistFavorites = useCallback((newFavs) => {
    pendingFavoritesRef.current = newFavs
    favoritesExitKeyRef.current = null
    try { localStorage.setItem('favoritePayloads', JSON.stringify(newFavs)) } catch { /* storage may be unavailable */ }
    clearTimeout(favoritesTimerRef.current)
    favoritesTimerRef.current = setTimeout(savePendingFavorites, 250)
  }, [savePendingFavorites])

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pendingFavoritesRef.current !== null) {
        clearTimeout(favoritesTimerRef.current)
        const body = JSON.stringify({ FAVORITES: pendingFavoritesRef.current.join(',') })
        favoritesTimerRef.current = null
        if (body !== favoritesExitKeyRef.current) {
          saveConfigOnExit(body)
          favoritesExitKeyRef.current = body
        }
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    window.addEventListener('pagehide', handleBeforeUnload)
    return () => {
      handleBeforeUnload()
      window.removeEventListener('beforeunload', handleBeforeUnload)
      window.removeEventListener('pagehide', handleBeforeUnload)
    }
  }, [])

  const toggleFavorite = (path) => {
    const prev = favoritesRef.current
    const next = prev.includes(path) ? prev.filter(p => p !== path) : [...prev, path]
    favoritesRevisionRef.current++
    replaceFavorites(next)
    persistFavorites(next)
  }
  const moveFavorite = (path, direction) => {
    const prev = favoritesRef.current, idx = prev.indexOf(path), target = idx + direction
    if (idx < 0 || target < 0 || target >= prev.length) return
    const next = [...prev]
    ;[next[idx], next[target]] = [next[target], next[idx]]
    favoritesRevisionRef.current++
    replaceFavorites(next)
    persistFavorites(next)
  }

  useEffect(() => {
    if (!showLogs) return
    const eventSource = new EventSource('/events')
    eventSource.onmessage = (e) => {
      setLogs(prev => [...prev, e.data].slice(-200))
    }
    eventSource.addEventListener('gap', eventSource.onmessage)
    return () => eventSource.close()
  }, [showLogs])
  const [isOffline, setIsOffline] = useState(false)

  const api = useCallback(async (endpoint, options = {}) => {
    try {
      const response = await (options.method === 'POST' ? mutationFetch(endpoint, options) : apiFetch(endpoint, options))
      if (!response.ok) return null
      if (options.method === 'POST') return response.text()
      try {
        const text = await response.text()
        if (text.toLowerCase().includes('<!doctype')) return null
        return JSON.parse(text)
      } catch { return null }
    } catch { return null }
  }, [])

  const refreshProcesses = useCallback(async () => {
    const data = await api('/processes_list')
    if (Array.isArray(data?.processes)) setDashProcesses(data.processes)
  }, [api])
  useEffect(() => {
    // The dashboard shows running payloads; Get Payloads marks starter pack items that run without being installed.
    if (view !== 'dashboard' && view !== 'storage') return undefined
    const first = setTimeout(refreshProcesses, 0)
    const interval = setInterval(refreshProcesses, 10000)
    return () => { clearTimeout(first); clearInterval(interval) }
  }, [view, refreshProcesses])
  const catalog = useMemo(() => sources.flatMap((src) => src.payloads), [sources])
  // Uploaded files a running process can be matched to by name, besides the catalog.
  const processEntries = useMemo(() => [...catalog, ...items.filter((it) => it?.kind === 'local' && it.filename).map((it) => ({
    filename: it.filename, name: it.display_name || parsePayloadName(it.filename).displayName, port: it.port || 0,
  }))], [catalog, items])
  const byChecksum = useMemo(() => catalogByChecksum(catalog), [catalog])
  const [localInfo, setLocalInfo] = useState(null)
  // A running payload with no known port takes the web port whose page title matches its name.
  const webPorts = useWebPorts(view === 'dashboard')
  // Catalog entries that declare their process names are matched by them too.
  // What the autoload sequence starts: the base list and the groups loaded at startup.
  const autoloadKeys = useMemo(() => [...String(config.AUTOLOAD_LIST || '').split(','),
    ...parseGroups(config.AUTOLOAD_GROUPS).filter((g) => g.autostart).flatMap((g) => g.entries)]
    .map((k) => k.trim()).filter(Boolean), [config.AUTOLOAD_LIST, config.AUTOLOAD_GROUPS])
  // Catalog ids in it: a repository slot by its id, a USB file by its base name.
  const autoloadIds = useMemo(() => new Set(autoloadKeys.map((key) => {
    const it = items.find((i) => i.slot === key)
    return it ? (it.kind === 'repo' ? it.id : null) : key.startsWith('/mnt/usb') ? findRepoEntryByBaseName(key.split('/').pop())?.id : null
  }).filter(Boolean)), [autoloadKeys, items, findRepoEntryByBaseName])
  // Of several entries declaring a process name, the one the autoload sequence holds started it.
  const declaredOwner = useMemo(() => declaredProcessOwner(catalog, (e) => autoloadIds.has(e.id)), [catalog, autoloadIds])
  const running = useMemo(() => {
    const map = runningPayloads(dashProcesses, processEntries, launchHistory, declaredOwner)
    // Payload Manager's own port (its page title starts with "Payload Manager") never goes to another process.
    return assignPorts(map, webPorts, Number(window.location.port) || 8084)
  }, [dashProcesses, processEntries, launchHistory, webPorts, declaredOwner])
  // Files that may run: a process several entries declare runs (neutral hint, never "running").
  const maybeRunning = useMemo(() => ambiguousFiles(running), [running])
  const runState = useCallback((entry) => (!entry?.filename ? false
    : running.has(norm(entry.filename)) ? 'yes' : maybeRunning.has(norm(entry.filename)) ? 'maybe' : false), [running, maybeRunning])
  const catalogByNorm = useMemo(() => {
    const map = new Map()
    for (const entry of catalog) if (!map.has(norm(entry.filename))) map.set(norm(entry.filename), entry)
    return map
  }, [catalog])

  // The catalog entry of an installed or USB item: its repository entry, else the entry an
  // uploaded file is a copy of, else the entry with the same file name.
  const catalogEntryOf = useCallback((d) => (d.kind === 'repo' && (getRepoEntry(d.source_url, d.id) || findRepoEntryById(d.id))) ||
    (d.kind === 'local' && recognisedEntry(d, byChecksum)) || catalogByNorm.get(norm(d.filename)) || null,
  [getRepoEntry, findRepoEntryById, byChecksum, catalogByNorm])
  const sourceName = useCallback((x) => resolveSourceDisplayName({ source_url: x.source_url, source_name: x.source_name }, sources), [sources])
  // A dashboard card's category: the catalog's group ("Utilities"), else its category, as in Get Payloads.
  const cardCategory = (entry) => entry?.group ? groupName(t, entry.group)
    : entry?.category ? t(`category.${entry.category}`, categoryLabel(entry.category)) : null

  // Questions answered by a dialog: the promise settles when the dialog closes, however it closes.
  const [depRequest, setDepRequest] = useState(null)
  const askDependencies = (entry, plan) => new Promise((resolve) => setDepRequest({ entry, plan, resolve }))
  const closeDependencies = (choice) => { depRequest?.resolve(choice); setDepRequest(null) }
  const confirmResolveRef = useRef(null)
  // options: confirmLabel replaces "Confirm"; defaultCancel puts the focus on Cancel.
  const askConfirm = (title, message, options = {}) => new Promise((resolve) => {
    confirmResolveRef.current = resolve
    setConfirmModal({ show: true, title, message, ...options, onConfirm: () => { confirmResolveRef.current = null; setConfirmModal({ show: false }); resolve(true) } })
  })
  // The catalog entry of an autoload key: an installed slot, or a USB path by its file name.
  const entryOfKey = useCallback((key) => {
    const it = items.find((i) => i.slot === key)
    if (it) return catalogEntryOf(it)
    return String(key || '').startsWith('/mnt/usb') ? findRepoEntryByBaseName(String(key).split('/').pop()) : null
  }, [items, catalogEntryOf, findRepoEntryByBaseName])
  const keyLabel = useCallback((key) => {
    const it = items.find((i) => i.slot === key)
    return entryOfKey(key)?.name || it?.display_name || it?.name || parsePayloadName(String(key || '').split('/').pop()).displayName || key
  }, [items, entryOfKey])
  // "A and B must not run together": Replace (the caller swaps B for A) or Cancel, Cancel focused.
  const askReplaceConflict = (key, partners) => askConfirm(
    t("conflicts.title", "Payloads that exclude each other"),
    <>
      {t("conflicts.message", "{{name}} and {{other}} must not run together, so they cannot be in the same autoload sequence.",
        { name: keyLabel(key), other: partners.map((p) => keyLabel(p.key)).join(', ') })}
      {partners.filter((p) => p.note).map((p) => <span key={p.key} className="block mt-2 text-base text-zinc-400 italic">{p.note}</span>)}
    </>,
    { defaultCancel: true, confirmLabel: t("conflicts.replace", "Replace {{other}}", { other: partners.map((p) => keyLabel(p.key)).join(', ') }) })
  useEffect(() => {
    if (!confirmModal.show && confirmResolveRef.current) { confirmResolveRef.current(false); confirmResolveRef.current = null }
  }, [confirmModal.show])

  const showConfirm = (title, message, onConfirm) => {
    setConfirmModal({
      show: true,
      title,
      message,
      onConfirm: () => {
        setConfirmModal({ show: false })
        onConfirm()
      }
    })
  }

  const addToast = useCallback((message, type = 'success') => {
    toastSeq += 1
    const id = `${Date.now()}-${toastSeq}`
    setToasts(prev => [...prev, { id, message, type }])
  }, [])

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }

  const visiblePayloads = useMemo(() => payloads.filter((path) => !isBlockedUsb(path)), [payloads, isBlockedUsb])

  const dashboardItems = useMemo(() => {
    const list = items
      .filter((it) => it && it.slot && !isSystemPayload(it.filename) && !isSystemPayload(it.name) && it.id !== 'pldmgr')
      .map((it) => ({
        key: it.slot,
        slot: it.slot,
        path: it.path,
        kind: it.kind,
        filename: it.filename,
        id: it.id,
        source_url: it.source_url,
        source_name: it.source_name,
        name: it.name,
        version: it.version,
        isUsb: false,
        // Local slots: checksum, what the user gave the file and where it came from.
        checksum: it.checksum,
        display_name: it.display_name,
        description: it.description,
        icon: it.icon,
        port: it.port,
        url: it.url,
        origin: it.origin,
        origin_detail: it.origin_detail,
      }))

    const idCounts = {}
    for (const it of list) {
      if (it.kind === 'repo' && it.id) {
        idCounts[it.id] = (idCounts[it.id] || 0) + 1
      }
    }
    for (const it of list) {
      it.hasDuplicateId = Boolean(it.id && idCounts[it.id] > 1)
    }

    for (const usbPath of usbPayloads) {
      if (isBlockedUsb(usbPath)) continue
      const fn = typeof usbPath === 'string' ? usbPath.split('/').pop() : ''
      list.push({
        key: usbPath,
        slot: null,
        path: usbPath,
        kind: 'usb',
        filename: fn,
        name: fn,
        id: null,
        isUsb: true,
      })
    }

    return list
  }, [items, usbPayloads, isBlockedUsb])

  // The footer line with the state of the app's own payload list.
  const catalogLine = useMemo(() => catalogFooter(sources, t, footerFormats(i18n.language)), [sources, t, i18n.language])

  // Who each running process is, decided once for the dashboard and Active Processes alike.
  const identify = useCallback((processes) => processIdentities(processes, {
    entries: processEntries, history: launchHistory, declared: declaredOwner,
    items: dashboardItems, autoload: autoloadKeys, entryOf: catalogEntryOf,
  }), [processEntries, launchHistory, declaredOwner, dashboardItems, autoloadKeys, catalogEntryOf])

  const payloadRetryRef = useRef(null)
  const appAliveRef = useRef(false)
  const refreshPayloads = useCallback(async function retryPayloads(retryCount = 0) {
    setLoadingPayloads(true)
    const data = await api('/list_payloads')
    if (!appAliveRef.current) return
    if (data?.items || data?.payloads) {
      const rawItems = data.items || []
      setItems(rawItems)
      setSelfUpdate(data.self || null)

      const rawUsb = data.usb || (data.payloads ? data.payloads.filter(p => p.startsWith('/mnt/usb')) : [])
      setUsbPayloads(rawUsb)

      const sorted = [...(data.payloads || [])].sort((a, b) => {
        const aIsUsb = a.startsWith('/mnt/usb')
        const bIsUsb = b.startsWith('/mnt/usb')
        if (aIsUsb && !bIsUsb) return 1
        if (!aIsUsb && bIsUsb) return -1
        return a.localeCompare(b)
      })
      setPayloads(sorted)

      // Handle legacy_paths migration for favorites
      if (data.legacy_paths && typeof data.legacy_paths === 'object') {
        const lMap = data.legacy_paths
        const prev = favoritesRef.current
        const mapped = prev.map(fav => typeof lMap[fav] === 'string' ? lMap[fav] :
          typeof lMap[fav.split('/').pop()] === 'string' ? lMap[fav.split('/').pop()] : fav)
        if (mapped.some((fav, i) => fav !== prev[i])) {
          favoritesRevisionRef.current++
          replaceFavorites(mapped)
          persistFavorites(mapped)
        }
      }

      setLoadingPayloads(false)
    } else if (retryCount < 5) {
      clearTimeout(payloadRetryRef.current)
      payloadRetryRef.current = setTimeout(() => retryPayloads(retryCount + 1), 1000)
    } else {
      setItems([])
      setUsbPayloads([])
      setPayloads([])
      setLoadingPayloads(false)
    }
  }, [api, persistFavorites, replaceFavorites])

  const refreshHistory = useCallback(async () => {
    const data = await api('/history_list')
    if (appAliveRef.current && data?.history) {
      setLaunchHistory(data.history)
    }
  }, [api])

  const refreshConfig = useCallback(async () => {
    const revision = favoritesRevisionRef.current
    const data = await api('/get_config')
    if (!appAliveRef.current) return
    if (data) {
      setConfig(data)
      if (revision !== favoritesRevisionRef.current || pendingFavoritesRef.current !== null) return
      if (data.FAVORITES_INITIALIZED === true && typeof data.FAVORITES === 'string') {
        const backendFavs = data.FAVORITES ? data.FAVORITES.split(',').filter(Boolean) : []
        replaceFavorites(backendFavs)
        try {
          localStorage.setItem('favoritePayloads', JSON.stringify(backendFavs))
        } catch {
          /* ignore storage errors */
        }
      } else if (data.FAVORITES_INITIALIZED === false) {
        try {
          const local = JSON.parse(localStorage.getItem('favoritePayloads') || '[]')
          if (Array.isArray(local) && local.length > 0) {
            persistFavorites(local)
          }
        } catch {
          /* ignore storage errors */
        }
      }
    }
  }, [api, persistFavorites, replaceFavorites])

  const handleAbort = async () => {
    await mutationFetch('/abort').catch(() => { })
    setAutoloadStatus(prev => prev ? { ...prev, remaining: -1 } : null)
    addToast(t("app.toasts.sequence_aborted", "Sequence Aborted"), "error")
  }

  const handleFinish = useCallback(async () => {
    await mutationFetch('/autoload_clear').catch(() => { })
    setAutoloadStatus(null)
    navigate('dashboard')
  }, [navigate])

  const loadPayload = async (slotOrPath, presentation = {}) => {
    if (!slotOrPath) return
    const name = presentation.name || slotOrPath.split('/').pop().replace(/\.(elf|bin)$/i, '').replace(/_/g, ' ')
    // A payload that must not run together with one that runs now: ask first, Cancel focused.
    const entry = entryOfKey(slotOrPath)
    const busy = entry ? conflictPartners(entry, catalog).filter((p) => runState(p.entry)) : []
    if (busy.length && !await askConfirm(t("conflicts.start_title", "Start anyway?"),
      t("conflicts.start_message", "{{other}} is running, and {{name}} must not run together with it. Stop {{other}} first.",
        { name, other: busy.map((p) => p.entry.name).join(', ') }),
      { defaultCancel: true, confirmLabel: t("conflicts.start_anyway", "Start anyway") })) return
    setLoading(true)
    setActiveLoadingPayload({ ...presentation, key: slotOrPath, name, path: presentation.path || slotOrPath })
    try {
      const safeParam = encodeURI(slotOrPath)
      const res = await mutationFetch(`/loadpayload:${safeParam}`)
      if (!res.ok) throw new Error(`${t("app.toasts.launch_failed", "Launch failed")} (${res.status})`)
      addToast(t("app.toasts.payload_launched", "{{name}} launched", { name }))
      refreshHistory()
    } catch (e) {
      addToast(e.message || t("app.toasts.launch_failed", "Launch failed"), "error")
    }
    setTimeout(() => {
      setLoading(false)
      setActiveLoadingPayload(null)
    }, 1500)
  }

  const handleDelete = (slotOrFilename, customName) => {
    if (!slotOrFilename) return
    const name = customName || slotOrFilename
    // Dependencies stay installed; the ones nothing else needs are offered, unticked.
    const orphans = orphanedDependencies(slotOrFilename, items, catalogEntryOf, sources)
    const alsoRemove = { current: new Set() }
    showConfirm(
      t("app.modals.delete_payload.title", "Delete Payload"),
      <>
        {t("app.modals.delete_payload.message", "Are you sure you want to remove {{fileName}}?", { fileName: name })}
        <RemoveDependencies candidates={orphans} chosenRef={alsoRemove} />
      </>,
      async () => {
        for (const slot of [slotOrFilename, ...alsoRemove.current]) {
          const res = await mutationFetch(`/manage:delete?slot=${encodeURIComponent(slot)}`)
          if (!res.ok) {
            addToast(`Delete failed (${res.status})`, 'error')
            break
          }
          const removed = slot === slotOrFilename ? name : (items.find((it) => it.slot === slot)?.name || slot)
          addToast(t("app.toasts.payload_removed", "{{fileName}} removed", { fileName: removed }))
        }
        refreshPayloads()
      }
    )
  }

  const handleUpload = async (e) => {
    const input = e.target
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    const ext = file.name.split('.').pop().toLowerCase()
    if (ext !== 'elf' && ext !== 'bin') {
      addToast(
        t("app.toasts.unsupported_file", "Unsupported file type. Only .elf and .bin files are allowed."),
        "error"
      )
      return
    }

    try {
      const res = await apiFetch(`/manage:check?filename=${encodeURIComponent(file.name)}`)
      const data = await res.json()
      if (data?.existing || data?.file_exists || data?.folder_exists) {
        setUploadConflictModal({
          show: true,
          file,
          folderName: data.key || data.folder_name || file.name,
        })
      } else {
        performUpload(file, 'new')
      }
    } catch {
      performUpload(file, 'new')
    }
  }

  const performUpload = async (file, mode = 'new') => {
    setUploadConflictModal({ show: false, file: null, folderName: '' })
    setDownloadModal({ show: true, name: file.name, progress: 20 })
    try {
      const res = await mutationFetch(
        `/manage:upload?filename=${encodeURIComponent(file.name)}&mode=${encodeURIComponent(mode)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        }
      )
      if (!res.ok) throw new Error(`${t("app.toasts.upload_failed", "Upload failed")} (${res.status})`)
      setDownloadModal((prev) => ({ ...prev, progress: 100 }))
      addToast(t("app.toasts.payload_uploaded", "{{fileName}} uploaded", { fileName: file.name }))
      refreshPayloads()
    } catch (e) {
      addToast(e.message || t("app.toasts.upload_failed", "Upload failed"), "error")
    }
    setTimeout(() => setDownloadModal({ show: false }), 800)
  }

  const handleInstall = (p, sourceId, repoUrl, options = {}) => installWithDeps(p, sourceId, repoUrl, options)

  const performInstall = async (p, sourceId, repoUrl, options = {}) => {
    setConfirmModal({ show: false })
    let installed = false
    const displayName = p.name || p.filename
    const payloadId = p.id || slug(p.name || p.filename)
    setInstallingPayloadId(payloadId)
    setDownloadModal({ show: true, name: displayName, progress: 10 })
    try {
      setDownloadModal((prev) => ({ ...prev, progress: 30 }))
      let url = `/repository_install?id=${encodeURIComponent(payloadId)}`
      if (repoUrl) url += `&source_url=${encodeURIComponent(repoUrl)}`
      if (options.mode) url += `&mode=${encodeURIComponent(options.mode)}`
      if (options.replaceSlot) url += `&replace_slot=${encodeURIComponent(options.replaceSlot)}`

      const res = await mutationFetch(url)
      setDownloadModal((prev) => ({ ...prev, progress: 80 }))

      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        setDownloadModal((prev) => ({ ...prev, progress: 100 }))
        if (!data.self_update) {
          addToast(t("app.toasts.payload_installed", "{{fileName}} installed", { fileName: displayName }))
        } else if (updateAllActiveRef.current) {
          addToast(t("app.toasts.self_update_downloaded", "Update downloaded — applies on next start"))
          selfRestartDueRef.current = true
        } else {
          restartSelf(p.version)
        }
        await refreshPayloads()
        if (data.refreshed) {
          fetchRemote(true)
        }
        installed = true
      } else if (data?.conflict) {
        setDownloadModal({ show: false, name: '', progress: 0 })
        const conflict = data.conflict
        const thisRepoName = resolveSourceDisplayName({ source_url: repoUrl }, sources)
        setConfirmModal({
          show: true,
          title: t("storage_hub.conflict_title", "Payload Conflict"),
          message: t(
            "storage_hub.conflict_message",
            "\"{{name}}\" is already installed from {{otherSource}} ({{version}}). Install from {{thisSource}} too?",
            {
              name: displayName,
              otherSource: resolveSourceDisplayName(conflict, sources),
              version: conflict.version || "",
              thisSource: thisRepoName,
            }
          ),
          onConfirm: () =>
            performInstall(p, sourceId, repoUrl, {
              mode: 'replace',
              replaceSlot: conflict.slot,
            }),
        })
        return false
      } else {
        throw new Error(data?.message || t("app.toasts.install_failed", "Installation failed"))
      }
    } catch (e) {
      addToast(e.message || t("app.toasts.install_failed", "Installation failed"), 'error')
    } finally {
      setInstallingPayloadId(null)
    }
    setTimeout(() => setDownloadModal({ show: false }), 800)
    return installed
  }

  // Install with what the entry requires or recommends: asks first, installs the chosen
  // dependencies in order, and stops when a required one fails. An update asks only when
  // its new version needs more than what is installed.
  const installWithDeps = async (p, sourceId, repoUrl, options = {}) => {
    const entry = { ...p, source_url: p.source_url || repoUrl, source_id: p.source_id || sourceId }
    const isUpdate = items.some((it) => it.kind === 'repo' && it.id === p.id && normalizeUrl(it.source_url) === normalizeUrl(entry.source_url))
    const plan = planToAsk(resolvePlan(entry, { sources, items, firmware: selfUpdate?.firmware }), isUpdate)
    if (plan.length) {
      const choice = await askDependencies(entry, plan)
      if (!choice) return false
      const name = p.name || p.filename
      for (const it of plan) {
        const action = choice[it.key]
        if (!it.target || (action !== 'install' && action !== 'replace')) continue
        const sameSlot = it.copy?.kind === 'repo' && normalizeUrl(it.copy.source_url) === normalizeUrl(it.target.source_url)
        const ok = await performInstall(it.target, it.target.source_id, it.target.source_url,
          action === 'replace' && it.copy && !sameSlot ? { mode: 'replace', replaceSlot: it.copy.slot } : {})
        if (ok) continue
        if (it.level === 'requires') {
          addToast(t("deps.required_failed", "{{name}} was not installed: {{dep}} is required and could not be installed.", { name, dep: it.target.name }), 'error')
          return false
        }
        addToast(t("deps.recommended_failed", "{{dep}} could not be installed; {{name}} is installed without it.", { name, dep: it.target.name }), 'error')
      }
    }
    return performInstall(p, sourceId, repoUrl, options)
  }

  // Details view: an entry's direct dependencies with their state, and what needs it.
  const dependencyInfo = (payload, srcUrl) => {
    const entry = { ...payload, source_url: payload.source_url || srcUrl }
    return {
      plan: resolvePlan(entry, { sources, items, firmware: selfUpdate?.firmware }).filter((it) => it.depth === 1),
      neededBy: entry.id ? neededBy(entry, sources) : [],
      // Either way round; with each partner's state on this PS5.
      conflicts: conflictPartners(entry, catalog).map(({ entry: other, note }) => ({
        entry: other, note, running: runState(other),
        installed: items.some((it) => it?.slot && ((it.kind === 'repo' && it.id === other.id) || norm(it.filename) === norm(other.filename))),
      })),
    }
  }

  // Payloads with an update (dashboard section above "Installed"); skipped versions left out.
  // Test mode (?demo-updates in the address): payloads installed from the PS5-Repository-List catalog count
  // as outdated, so the section can be tried without a real update. Only the display changes.
  const demoUpdates = /[?&]demo-updates\b/.test(window.location.search)
  const updates = useMemo(() => {
    const view = demoUpdates
      ? items.map((i) => (i.kind === 'repo' && /PS5-Repository-List/i.test(i.source_url || '') ? { ...i, version: 'v0.0.1', checksum: '' } : i))
      : items
    return listUpdates(sources, view, selfUpdate, ignoredUpdates)
  }, [sources, items, selfUpdate, ignoredUpdates, demoUpdates])
  // USB files with a newer catalog version; the USB cards' "Newer" hint comes from this list too.
  const usbUpdates = useMemo(
    () => listUsbUpdates(usbPayloads.filter((p) => !isBlockedUsb(p)), findRepoEntryByBaseName, items, catalogEntryOf),
    [usbPayloads, isBlockedUsb, findRepoEntryByBaseName, items, catalogEntryOf])
  const usbUpdateByPath = useMemo(() => new Map(usbUpdates.map((u) => [u.path, u])), [usbUpdates])

  // "Update all": the dialog lists what changes, then runs the installed updates one after another
  // (the daemon installs one payload at a time). A failure is noted and the rest goes on.
  const updateAllListed = () => setUpdateRun({ list: updates, status: {}, phase: 'confirm' })
  const startUpdateAll = async () => {
    const list = updateRun?.list || []
    const mark = (key, state) => setUpdateRun((run) => run && { ...run, status: { ...run.status, [key]: state } })
    setUpdateRun((run) => run && { ...run, phase: 'running', status: Object.fromEntries(list.map((u) => [u.key, 'waiting'])) })
    updateAllActiveRef.current = true
    for (const { payload, src, key } of list) {
      mark(key, 'running')
      let ok = false
      try { ok = Boolean(await installWithDeps(payload, src.id, src.url)) } catch { ok = false }
      mark(key, ok ? 'ok' : 'failed')
    }
    updateAllActiveRef.current = false
    setUpdateRun((run) => run && { ...run, phase: 'done' })
    if (selfRestartDueRef.current) {
      selfRestartDueRef.current = false
      restartSelf('')
    }
  }

  // Restart into a downloaded Payload Manager update and reload the page once the new version answers.
  // An empty version is filled in from the route's answer.
  async function restartSelf(version) {
    if (selfRestartActiveRef.current) return
    selfRestartActiveRef.current = true
    const result = await runSelfRestart({
      version,
      request: async () => {
        const res = await mutationFetch('/self_update_restart')
        return { status: res.status, data: await res.json().catch(() => null) }
      },
      getVersion: async () => {
        const res = await apiFetch('/version', { cache: 'no-store' })
        return res.ok ? res.text() : null
      },
      getSelf: async () => (await api('/list_payloads'))?.self || null,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      onState: setSelfRestart,
    })
    selfRestartActiveRef.current = false
    if (result.phase === 'done') reloadIntoNewBuild()
    else refreshPayloads()
  }
  const restartPending = pendingRestartVersion(selfUpdate)
  // Dashboard "Show in Get Payloads": the catalog entries with an update, for their details.
  const showUpdatesInStorage = () => { setStorageScrollTarget('updates'); navigate('storage') }
  // Get Payloads "Show updates": the dashboard's updates section, opened, with focus on its first button.
  const showUpdatesOnDashboard = () => { setCollapsed('dash-updates', false); setDashScrollTarget('dash-updates'); navigate('dashboard') }
  useEffect(() => {
    if (view !== 'dashboard' || !dashScrollTarget) return undefined
    // The section appears once the payload list has loaded: look for it for a few seconds.
    let tries = 0
    const timer = setInterval(() => {
      const section = document.getElementById(dashScrollTarget)
      if (!section && ++tries < 20) return
      clearInterval(timer)
      setDashScrollTarget(null)
      if (!section) return
      section.scrollIntoView({ behavior: 'smooth', block: 'start' })
      // The PS5 controller continues from here.
      const first = section.querySelector('[data-focus-first]') || section.querySelector('button')
      first?.focus?.({ preventScroll: true })
    }, 250)
    return () => clearInterval(timer)
  }, [view, dashScrollTarget])
  // A USB file with a newer catalog version: open that catalog entry's details.
  const showCatalogEntry = (entry) => {
    navigate('storage')
    setTimeout(() => handleSelectPayload({ payload: entry, srcId: entry.source_id, srcUrl: entry.source_url }), 0)
  }

  // Local copies a repository offers too (dashboard "Clean up").
  const cleanups = useMemo(() => cleanupCandidates(items, findRepoEntryByBaseName, getRepoEntry), [items, findRepoEntryByBaseName, getRepoEntry])
  const runCleanup = async (chosen) => {
    setCleanupOpen(false)
    // One after another: the backend installs the repository copy, moves autoload and favorites over, then drops the local slot.
    for (const c of chosen) await performInstall(c.entry, c.entry.source_id, c.entry.source_url, { mode: 'replace', replaceSlot: c.local.slot })
  }

  // Starter pack: install what is missing, then collect the pack in an autoload group
  // of its name. A new group is never loaded at startup; that stays the user's choice.
  const installPack = async (pack, name) => {
    // A pack payload that conflicts with an installed one outside the pack: say so first. The
    // installed one stays installed (nothing is removed) but does not go into the pack's group.
    const packIds = new Set(pack.list.map((x) => x.entry.id))
    const installedEntries = items.map((it) => it?.slot && catalogEntryOf(it)).filter((e) => e && !packIds.has(e.id))
    const clashes = pack.list.flatMap((x) => conflictPartners(x.entry, installedEntries).map((p) => ({ member: x.entry, other: p.entry })))
    if (clashes.length && !await askConfirm(t("conflicts.pack_title", "Conflicts in this pack"),
      <>{clashes.map((c) => (
        <span key={`${c.member.id}|${c.other.id}`} className="block mb-2">
          {t("conflicts.pack_message", "{{other}} is installed and must not run together with {{member}}. It stays installed but is not put into the autoload group.", { other: c.other.name, member: c.member.name })}
        </span>
      ))}</>,
      { confirmLabel: t("conflicts.pack_continue", "Continue") })) return
    for (const entry of pack.missing) await installWithDeps(entry, entry.source_id, entry.source_url)
    const [list, current] = await Promise.all([api('/list_payloads'), api('/get_config')])
    const installedNow = list?.items || []
    const entryNow = (key) => { const it = installedNow.find((i) => i.slot === key); return it ? catalogEntryOf(it) : entryOfKey(key) }
    const resolved = resolvePack(pack, findRepoEntryById, installedNow, selfUpdate?.firmware).list.filter((x) => x.slot)
    let slots = resolved.map((x) => x.slot)
    if (!slots.length || !current) return
    // Installed dependencies of the pack's payloads that the pack itself does not list.
    const extra = resolved.flatMap((x) => groupDependencies(x.entry, { sources, items: installedNow })
      .filter((d) => !slots.includes(d.slot)).map((d) => ({ ...d, of: x.slot })))
    if (extra.length && await askConfirm(t("deps.pack_title", "Add dependencies to the group?"),
      t("deps.pack_offer", "The pack's payloads work with {{deps}}. Add them to the group \"{{group}}\" too?",
        { deps: [...new Set(extra.map((d) => d.name))].join(', '), group: name }))) {
      for (const d of extra) slots = placeInGroup(slots, d.of, [d])
    }
    await handleSaveConfig({ AUTOLOAD_GROUPS: serializeGroups(withPackGroup(parseGroups(current.AUTOLOAD_GROUPS), cleanGroupName(name), slots, entryNow)) })
    addToast(t("starter.group_ready", "Autoload group \"{{name}}\" is ready", { name }))
  }

  // Load a group by hand: its entries one after another, honouring "!<ms>" delays.
  const [runningGroup, setRunningGroup] = useState(null)
  const runGroup = async (group) => {
    setRunningGroup(group.name)
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    try {
      for (const entry of group.entries) {
        if (entry.startsWith('!')) await pause(Number(entry.slice(1)) || 0)
        else { await loadPayload(entry); await pause(1600) } // loadPayload shows its own progress for 1.5 s
      }
    } finally {
      setRunningGroup(null)
    }
  }

  const handleImportFromUsb = (path) => {
    setMoveFromUsbPath(path)
    navigate('move_from_usb', { path })
  }

  const handleSaveConfig = async (newConfig) => {
    let response = null
    try {
      response = await mutationFetch('/set_config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newConfig),
        keepalive: true,
      })
    } catch { response = null }
    if (response?.ok) {
      refreshConfig()
      return true
    }
    // 409: the daemon refuses a new pair of conflicting payloads in the autoload sequence.
    const refused = response?.status === 409 ? await response.json().catch(() => null) : null
    addToast(refused?.conflict
      ? t("conflicts.save_refused", "Not saved: {{a}} and {{b}} must not run together.", { a: findRepoEntryById(refused.conflict[0])?.name || refused.conflict[0], b: findRepoEntryById(refused.conflict[1])?.name || refused.conflict[1] })
      : t("app.toasts.save_failed", "Save failed"), "error")
    return false
  }

  useEffect(() => {
    appAliveRef.current = true
    const controller = createRequestScope()
    const init = async () => {
      let offline = false
      try {
        const ipRes = await apiFetch('/getip', { signal: controller.signal }).then(r => r.text())
        if (controller.aborted) return
        if (ipRes.toLowerCase().includes('<!doctype')) offline = true
        else setIp(ipRes)
      } catch {
        offline = true
      }

      try {
        const verRes = await apiFetch('/version', { signal: controller.signal }).then(r => r.text())
        if (verRes.toLowerCase().includes('<!doctype')) offline = true
        else if (!controller.aborted) setAppVersion(verRes.replace(/\s+/g, ' ').trim())
      } catch {
        offline = true
      }

      if (controller.aborted) return
      if (offline) {
        setIsOffline(true)
      } else {
        refreshPayloads()
        refreshConfig()
        refreshHistory()
      }
    }
    void init()
    return () => {
      appAliveRef.current = false
      controller.abort()
      clearTimeout(payloadRetryRef.current)
    }
  }, [refreshConfig, refreshHistory, refreshPayloads])




  useEffect(() => {
    if (view === 'autoload' || view === 'storage') {
      const timer = setTimeout(() => {
        refreshConfig()
        refreshPayloads()
      }, 0)
      return () => clearTimeout(timer)
    }
  }, [view, refreshConfig, refreshPayloads])

  useEffect(() => {
    let statusTimeout
    const controller = createRequestScope()
    async function poll() {
      try {
        const res = await apiFetch('/autoload_status', { signal: controller.signal, cache: 'no-store' })
        if (res.ok) {
          const data = await res.json()
          if (controller.aborted) return
          setAutoloadStatus(data)

          // Poll as long as autoload is active (remaining >= 0), including DONE state
          // Only stop when remaining goes negative (after /autoload_clear is called)
          const isActive = data && Number.isFinite(data.remaining) && data.remaining >= 0
          if (isActive) {
            const delay = data.remaining > 0 ? 600 : 500
            statusTimeout = setTimeout(poll, delay)
          }
          return
        }
      } catch {
        // network or server transient error
      }
      if (!controller.aborted) statusTimeout = setTimeout(poll, 5000)
    }
    poll()
    return () => { controller.abort(); clearTimeout(statusTimeout) }
  }, [])



  if (isOffline) {
    return (
      <div className="min-h-screen ps5-bg text-zinc-100 font-ps5 flex flex-col items-center justify-center p-4 text-center">
        <div className="max-w-lg p-12 bg-black/40 rounded-3xl border border-white/5">
          <div className="text-7xl font-light text-zinc-400 mb-12 font-mono">:(</div>
          <h1 className="text-2xl font-bold mb-4 text-zinc-300">{t("app.offline.title", "Payload Manager is not running...")}</h1>
          <p className="text-lg text-zinc-400 leading-relaxed">{t("app.offline.message_1", "Please ensure you have loaded")} <strong>pldmgr.elf</strong> {t("app.offline.message_2", "on your PS5 before launching this application.")}</p>
        </div>
      </div>
    )
  }

  // Keep overlay active while remaining >= 0, including DONE state.
  // The overlay is only dismissed when handleFinish() calls /autoload_clear,
  // which resets remaining to -1 on the backend.
  const isAutoloadActive = autoloadStatus && Number.isFinite(autoloadStatus.remaining) && autoloadStatus.remaining >= 0;

  if (isAutoloadActive) {
    return <AutoloadOverlay autoReturn={config.AUTOLOAD_RETURN_TO_DASHBOARD === true && !(isPS5 && config.AUTOLOAD_RETURN_HOME === true)} status={autoloadStatus} items={items} itemsLoading={loadingPayloads} onCancel={handleAbort} onFinish={handleFinish} isPS5={isPS5} />;
  }

  return (
    <div className={cn(
      "min-h-screen min-h-[100dvh] ps5-bg text-zinc-100 font-ps5 flex",
      isPS5 ? "flex-row overflow-hidden" : "flex-col md:flex-row md:overflow-hidden"
    )}>
      {/* Toast Container */}
      <div data-toast-container className="fixed top-4 right-4 left-4 md:top-8 md:right-8 md:left-auto md:w-[420px] z-[2000] flex flex-col space-y-3 pointer-events-none max-h-[calc(100vh-2rem)] md:max-h-[calc(100vh-4rem)] overflow-y-auto custom-scrollbar">
        {toasts.map(t => (
          <Toast key={t.id} message={t.message} type={t.type} onClose={() => removeToast(t.id)} />
        ))}
      </div>

      {/* Modals. "Update all" comes first, so the install progress and the dependency dialog it opens lie on top. */}
      <UpdateAllDialog run={updateRun} onStart={startUpdateAll} onClose={() => setUpdateRun(null)} />
      <SelfRestartDialog state={selfRestart} onRetry={() => restartSelf(selfRestart?.version || '')} onClose={() => setSelfRestart(null)} />
      {/* During "Update all" its own list shows the progress; this one would cover it. */}
      <Modal show={downloadModal.show && updateRun?.phase !== 'running'} title={t("app.modals.installing.title", "Installing Payload")} onClose={() => { }}>
        <div className="space-y-6">
          <div className="flex justify-between items-end">
            <span className="text-ps-blue font-black uppercase italic tracking-tighter text-2xl">{downloadModal.name}</span>
            <span className="text-white font-bold text-xl">{downloadModal.progress}%</span>
          </div>
          <div className="h-4 bg-white/5 rounded-full overflow-hidden border border-white/10 p-0.5">
            <div className="h-full bg-ps-blue rounded-full transition-all duration-500" style={{ width: `${downloadModal.progress}%` }} />
          </div>
        </div>
      </Modal>

      <DependencyDialog
        key={depRequest ? depRequest.entry.id || depRequest.entry.filename : 'none'}
        request={depRequest}
        sourceName={sourceName}
        firmware={selfUpdate?.firmware || ''}
        onClose={closeDependencies}
      />
      <CleanupModal
        key={cleanupOpen ? 'open' : 'closed'}
        candidates={cleanupOpen ? cleanups : null}
        sourceName={(entry) => resolveSourceDisplayName({ source_url: entry.source_url, source_name: entry.source_name }, sources)}
        onClose={() => setCleanupOpen(false)}
        onReplace={runCleanup}
        onDelete={(c) => handleDelete(c.local.slot, c.local.filename)}
      />
      <Modal
        show={confirmModal.show}
        title={confirmModal.title}
        onClose={() => setConfirmModal({ show: false })}
        footer={
          <>
            <button autoFocus={Boolean(confirmModal.defaultCancel)} onClick={() => setConfirmModal({ show: false })} className="flex-1 px-8 py-5 rounded-2xl bg-white/5 hover:bg-white/10 text-white font-bold transition-all uppercase tracking-tight focus:outline-none focus:ring-2 focus:ring-ps-blue">{t("app.buttons.cancel", "Cancel")}</button>
            <button onClick={confirmModal.onConfirm} className="flex-1 px-8 py-5 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold transition-all uppercase tracking-tight focus:outline-none focus:ring-2 focus:ring-white">{confirmModal.confirmLabel || t("app.buttons.confirm", "Confirm")}</button>
          </>
        }
      >
        {confirmModal.message}
      </Modal>

      <Modal
        show={Boolean(runningPrompt)}
        title={t("app.dashboard.running_prompt_title", "Already running")}
        onClose={() => setRunningPrompt(null)}
        footer={
          <div className="flex flex-col sm:flex-row w-full gap-3">
            <button type="button" onClick={() => setRunningPrompt(null)} className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold uppercase text-sm transition-all">
              {t("app.buttons.cancel", "Cancel")}
            </button>
            <button type="button" onClick={() => { const prompt = runningPrompt; setRunningPrompt(null); prompt.onStart() }} className="flex-1 py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black uppercase text-sm transition-all">
              {t("app.dashboard.start_again", "Start again")}
            </button>
            {runningPrompt?.onStop && (
              <button type="button" onClick={() => { const prompt = runningPrompt; setRunningPrompt(null); prompt.onStop() }} className="flex-1 py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black uppercase text-sm transition-all">
                {t("app.dashboard.stop", "Stop")}
              </button>
            )}
          </div>
        }
      >
        {runningPrompt && t("app.dashboard.running_prompt_message", "{{name}} is already running ({{processes}}). Starting it a second time can cause problems, up to a console crash.", { name: runningPrompt.name, processes: runningPrompt.processes })}
      </Modal>

      <Modal
        show={uploadConflictModal.show}
        title={t("app.modals.overwrite.title", "Upload Payload")}
        onClose={() => setUploadConflictModal({ show: false, file: null, folderName: '' })}
        footer={
          <div className="flex flex-col sm:flex-row w-full gap-3">
            <button
              type="button"
              onClick={() => setUploadConflictModal({ show: false, file: null, folderName: '' })}
              className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold uppercase text-sm transition-all"
            >
              {t("app.buttons.cancel", "Cancel")}
            </button>
            <button
              type="button"
              onClick={() => performUpload(uploadConflictModal.file, 'replace')}
              className="flex-1 py-3 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black uppercase text-sm transition-all shadow-lg"
            >
              {t("storage_hub.conflict_replace", "Replace")}
            </button>
            <button
              type="button"
              onClick={() => performUpload(uploadConflictModal.file, 'keep_both')}
              className="flex-1 py-3 px-4 rounded-xl bg-ps-blue hover:bg-ps-blue/80 text-white font-black uppercase text-sm transition-all shadow-lg"
            >
              {t("storage_hub.conflict_keep_both", "Keep both")}
            </button>
          </div>
        }
      >
        <p>
          {t(
            "app.modals.overwrite.folder_exists",
            "A version of this payload exists in internal storage ({{folderName}}). Replace the existing version or keep both?",
            { folderName: uploadConflictModal.folderName }
          )}
        </p>
      </Modal>

      <aside className={cn(
        "flex-col bg-black/40 border-r border-white/5 transition-all duration-500 z-[100] h-screen",
        isPS5 ? "flex" : "hidden md:flex",
        sidebarExpanded ? "w-80" : "w-24"
      )}>
        <div className="p-6 flex flex-col h-full">
          <div className="flex items-center mb-12 h-10">
            <button
              onClick={() => setSidebarExpanded(!sidebarExpanded)}
              className="p-3 bg-white/5 hover:bg-ps-blue hover:text-white rounded-xl transition-all mr-4 shrink-0"
            >
              <Menu className="w-6 h-6" />
            </button>
            <div className={cn("flex items-center space-x-3 transition-all duration-500", sidebarExpanded ? "opacity-100 scale-100" : "opacity-0 scale-90 absolute pointer-events-none")}>
              <LogoIcon className="w-10 h-10 shrink-0 drop-shadow-[0_0_6px_rgba(184,80,106,0.35)]" />
              <span className="text-lg leading-tight font-bold tracking-tight text-white">Payload Manager <span className="text-[#e2876a]">NG</span></span>
            </div>
          </div>

          <nav className="flex-1 space-y-2">
            <NavButton sidebar sidebarExpanded={sidebarExpanded} active={view === 'dashboard'} onClick={() => navigate('dashboard')} href="#/" icon={LayoutDashboard} label={t("app.nav.dashboard", "Dashboard")} />
            <NavButton sidebar sidebarExpanded={sidebarExpanded} active={view === 'storage'} onClick={() => navigate('storage')} href="#/storage" icon={Database} label={t("app.nav.storage", "Get Payloads")} badge={updates.length} badgeLabel={t("app.nav.updates_badge", "Updates: {{n}}", { n: updates.length })} />
            <NavButton sidebar sidebarExpanded={sidebarExpanded} active={view === 'autoload'} onClick={() => navigate('autoload')} href="#/autoload" icon={RefreshCw} label={t("app.nav.autoload", "Autoload")} />
            <NavButton sidebar sidebarExpanded={sidebarExpanded} active={view === 'processes'} onClick={() => navigate('processes')} href="#/processes" icon={Cpu} label={t("app.nav.processes", "Active Processes")} />
            <NavButton sidebar sidebarExpanded={sidebarExpanded} active={view === 'settings'} onClick={() => navigate('settings')} href="#/settings" icon={Settings} label={t("app.nav.settings", "Settings")} />
          </nav>

          <div className="pt-6 border-t border-white/5">
            {appVersion && (
              <a
                href="https://github.com/corgan2222/ps5-payload-manager/releases"
                target="_blank"
                rel="noopener noreferrer"
                className={cn("block pb-3 text-xs font-mono text-zinc-500 hover:text-ps-blue hover:underline underline-offset-2", sidebarExpanded ? "px-4" : "text-center text-[10px]")}
                title={`Payload Manager NG v${appVersion}`}
              >
                {/* A local build answers "0.7.6 DEV 2026-12-11 11:52 UTC": the label gets its own line. */}
                v{appVersion.split(' ')[0]}
                {appVersion.includes(' ') && (
                  <span className="block text-amber-400/80">{appVersion.slice(appVersion.indexOf(' ') + 1)}</span>
                )}
              </a>
            )}
            {/* The state of the app's own payload list; opens the lists in Get Payloads. */}
            {catalogLine && (
              <button type="button" onClick={() => { setStorageScrollTarget('cloud-repository'); navigate('storage') }} title={catalogLine.title}
                className={cn("block w-full -mt-2 pb-3 text-left text-xs font-mono hover:text-ps-blue hover:underline underline-offset-2 focus:outline-none focus:text-ps-blue",
                  catalogLine.stale ? "text-amber-400/80" : "text-zinc-500", sidebarExpanded ? "px-4" : "text-center text-[10px]")}>
                {sidebarExpanded ? catalogLine.text : catalogLine.compact}
              </button>
            )}
            {(selfUpdate?.firmware && selfUpdate.firmware !== '0.00') || (ip && ip !== '0.0.0.0') ? (
              <div className={cn("-mt-2 pb-3 text-xs font-mono", sidebarExpanded ? "px-4" : "text-center text-[10px]")}>
                {selfUpdate?.firmware && selfUpdate.firmware !== '0.00' && (
                  <span className="block text-zinc-600" title={t("app.firmware", "PS5 system firmware")}>FW {selfUpdate.firmware}</span>
                )}
                {ip && ip !== '0.0.0.0' && (
                  <span className="block text-zinc-600 select-all break-all" title={t("app.address", "Address of this page in the network")}>{ip}:{window.location.port || 8084}</span>
                )}
              </div>
            ) : null}
            <NavButton
              sidebar
              sidebarExpanded={sidebarExpanded}
              active={view === 'donate'}
              onClick={() => navigate('donate')} href="#/donate"
              icon={Heart}
              label={t("app.nav.donate", "Donate")}
              className={view === 'donate' ? "bg-red-600" : "text-red-500 hover:bg-red-600/10"}
              isDonate
            />
          </div>
        </div>
      </aside>

      {/* MOBILE BOTTOM NAV */}
      <nav className={cn(
        "fixed bottom-0 inset-x-0 z-[100] bg-black/80 border-t border-white/5 h-[calc(5rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] flex items-center overflow-x-auto hide-scrollbar",
        isPS5 ? "hidden" : "md:hidden"
      )}>
        <NavButton active={view === 'dashboard'} onClick={() => navigate('dashboard')} href="#/" icon={LayoutDashboard} label={t("app.nav.dashboard", "Dashboard")} mobileLabel={t("app.nav.home_mobile", "Home")} />
        <NavButton showSeparator active={view === 'storage'} onClick={() => navigate('storage')} href="#/storage" icon={Database} label={t("app.nav.storage", "Get Payloads")} badge={updates.length} badgeLabel={t("app.nav.updates_badge", "Updates: {{n}}", { n: updates.length })} mobileLabel={t("app.nav.manage_mobile", "Get")} />
        <NavButton showSeparator active={view === 'autoload'} onClick={() => navigate('autoload')} href="#/autoload" icon={RefreshCw} label={t("app.nav.autoload", "Autoload")} mobileLabel={t("app.nav.auto_mobile", "Auto")} />
        <NavButton showSeparator active={view === 'processes'} onClick={() => navigate('processes')} href="#/processes" icon={Cpu} label={t("app.nav.processes", "Active Processes")} mobileLabel={t("app.nav.processes_mobile", "Processes")} />
        <NavButton showSeparator active={view === 'settings'} onClick={() => navigate('settings')} href="#/settings" icon={Settings} label={t("app.nav.settings", "Settings")} mobileLabel={t("app.nav.settings", "Settings")} />
        <NavButton
          showSeparator
          active={view === 'donate'}
          onClick={() => navigate('donate')} href="#/donate"
          icon={Heart}
          label={t("app.nav.donate", "Donate")}
          mobileLabel={t("app.nav.donate", "Donate")}
          isDonate
        />
      </nav>

      {/* MAIN CONTENT AREA */}
      <div className={cn(
        "flex flex-col relative min-w-0",
        isPS5 ? "h-screen flex-1 min-h-0" : "md:h-screen md:flex-1 md:min-h-0"
      )}>
        <main ref={mainRef} className={cn(
          "custom-scrollbar max-w-[1800px] mx-auto w-full min-w-0 flex flex-col",
          view === 'autoload'
            ? (isPS5
                ? "pt-8 px-12 pb-6 flex-1 min-h-0 overflow-y-auto"
                : "pt-6 px-6 pb-24 md:pt-8 md:px-12 md:pb-6 md:flex-1 md:min-h-0 md:overflow-y-auto")
            : (isPS5
                ? "pt-8 px-16 pb-12 flex-1 overflow-y-auto"
                : "pt-6 px-6 pb-36 md:pt-8 md:px-16 md:pb-12 md:flex-1 md:overflow-y-auto")
        )}>
          <ExternalInstallBar />
          <ErrorBoundary title={t("app.error.view_error", "View Render Error")} canDismiss>
          {view === 'dashboard' && (() => {
            const itemMap = new Map()
            for (const d of dashboardItems) {
              if (d && d.key) itemMap.set(d.key, d)
            }
            const activeFavoriteItems = favoritePayloads
              .map(k => itemMap.get(k))
              .filter(Boolean)
            const activeFavoriteKeys = new Set(activeFavoriteItems.map(d => d.key))
            const unfavorited = dashboardItems.filter(d => !activeFavoriteKeys.has(d.key))

            // Catalog entry and running processes of a dashboard item (repo, local or USB).
            const entryOf = (d) => (d.kind === 'repo' && (getRepoEntry(d.source_url, d.id) || findRepoEntryById(d.id))) ||
              (d.kind === 'local' && recognisedEntry(d, byChecksum)) || catalogByNorm.get(norm(d.filename)) || null
            // A copy in the autoload sequence (base list and groups loaded at startup) is the one that runs.
            const runCards = runningCards(dashboardItems, running, launchHistory, autoloadKeys, catalogEntryOf)
            const runOf = (d) => runCards.get(d.key) || null
            const dashCategories = [...new Set(dashboardItems.map((d) => entryOf(d)?.category).filter(Boolean))].sort()
            const all = [...activeFavoriteItems, ...unfavorited]
            const ordered = dashCategory ? all.filter((d) => entryOf(d)?.category === dashCategory) : all
            // Three sections: running payloads first, then the installed and the USB ones that are not.
            // Favorites (marked with a star) come first within each, in their saved order.
            const runningItems = ordered.filter(runOf)
            const installedItems = ordered.filter((d) => !d.isUsb && !runOf(d))
            const usbItems = ordered.filter((d) => d.isUsb && !runOf(d))
            // Each process of the payload; "stopped" only when all of them are gone.
            const killPayload = async (name, run) => {
              const failed = []
              for (const pid of run.pids) {
                const result = await killProcess(pid, mutationFetch).catch(() => ({ ok: false, state: '' }))
                if (!result.ok) failed.push(result)
              }
              if (failed.length) addToast(killErrorText(t, name, failed.find((f) => f.state) || failed[0]), 'error')
              else addToast(t("app.dashboard.stopped", "{{name}} stopped", { name }))
              setTimeout(refreshProcesses, 1000)
            }
            // Running payloads Payload Manager did not install (another store, a loader of its own):
            // no card of their own, so they get a plain one in "Running". The manager itself is left out.
            const cardRuns = new Set(runCards.values())
            const otherRunning = dashCategory ? [] : [...running.entries()]
              .filter(([, run]) => !cardRuns.has(run) && !run.names.some((n) => /^pldmgr/.test(n)))
            const makeOtherCard = ([key, run]) => {
              const entry = catalogByNorm.get(key) || processEntries.find((e) => norm(e.filename) === key) || null
              const name = entry?.name || parsePayloadName(run.names[0]).displayName || run.names[0]
              const stoppable = !run.names.some((n) => /^elfldr/.test(n))
              // Unknown to the catalog and to the uploaded files: say what the PS5 does know.
              const start = run.starts.find((s) => s > 0)
              const note = [`PID ${run.pids.join(', ')}`, start ? t("app.dashboard.running_since", "since {{time}}", { time: formatClockTime(start) }) : '']
                .filter(Boolean).join(' · ')
              return (
                <PayloadButton key={`run:${key}`} path={run.names[0]} displayName={name} icon={entry?.icon || null}
                  showIcon={config.SHOW_DASHBOARD_ICONS !== false} isRunning port={run.port} note={entry ? '' : note}
                  version={entry?.version || null}
                  hint={run.candidates?.length > 1 ? t("running.may_be", "May be: {{list}}",
                    { list: `${run.candidates.slice(0, -1).join(', ')} ${t("running.or", "or")} ${run.candidates[run.candidates.length - 1]}` })
                    : run.states?.length && run.states.every((s) => s === 'stop') ? t("process.stopped", "stopped") : undefined}
                  onStop={stoppable ? () => stopPayload(name, run) : null} />
              )
            }
            const stopPayload = (name, run) => showConfirm(
              t("app.dashboard.stop", "Stop"),
              t("app.dashboard.stop_confirm", "Stop {{name}}? These processes will be ended: {{processes}}", { name, processes: run.names.join(', ') }),
              () => killPayload(name, run))
            
            // Extract translations to variables for i18next-parser compatibility
            const txtRunning = t("app.dashboard.running", "Running")
            const txtInstalled = t("app.dashboard.installed", "Installed")
            const txtUsb = t("app.dashboard.usb", "USB")

            const gridCols = cn(
              "grid gap-4 md:gap-6 transition-all",
              isPS5 ? "grid-cols-3 xl:grid-cols-4" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            )
            const makeCard = (item) => {
              if (!item) return null
              const itemObj = (typeof item === 'string')
                ? (itemMap.get(item) || {
                    key: item,
                    slot: item,
                    path: item,
                    filename: item.split('/').pop(),
                    name: item.split('/').pop(),
                    kind: 'local',
                    isUsb: item.startsWith('/mnt/usb'),
                  })
                : item

              const isUsb = Boolean(itemObj.isUsb)
              let displayName = itemObj.name || itemObj.filename || ''
              let version = itemObj.version || null
              let author = null
              let icon = null
              let sourceName = null
              let category = null
              let description = null
              let repositoryName = null
              let updateHint = null
              let updateEntry = null
              let localPort = 0
              let showInfo = null

              if (isUsb) {
                const parsed = parsePayloadName(itemObj.filename)
                // Known payload? Use the catalog's name, icon and author; flag a newer catalog version.
                // The updates section's USB group knows which entry is meant when several share the file name.
                const offer = usbUpdateByPath.get(itemObj.path)
                const match = offer?.entry || findRepoEntryByBaseName(itemObj.filename)
                updateEntry = match
                displayName = match?.name || parsed.displayName
                version = parsed.version
                icon = match?.icon || null
                author = match?.author || null
                category = cardCategory(match)
                description = match?.description || null
                // Same rule as the updates section's USB group: an installed copy makes it information only.
                if (offer && !offer.installed) updateHint = offer.entry.version
              } else if (itemObj.kind === 'local') {
                // Uploaded by hand: the user's name and icon, else the catalog entry with the same checksum.
                const recognised = recognisedEntry(itemObj, byChecksum)
                const facts = localCardFacts(itemObj, recognised, parsePayloadName(itemObj.filename))
                displayName = facts.name
                version = itemObj.version || facts.version
                icon = facts.icon || facts.catalogIcon
                localPort = facts.port
                author = recognised?.author || null
                category = cardCategory(recognised)
                description = itemObj.description || recognised?.description || null
                sourceName = recognised
                  ? t("local_info.recognised_chip", "Recognised: {{name}}", { name: facts.recognised })
                  : t("app.dashboard.other_source_badge", "Other Source")
                showInfo = () => setLocalInfo({ item: itemObj, recognised })
              } else {
                const repoMeta = getRepoEntry(itemObj.source_url, itemObj.id) || findRepoEntryById(itemObj.id)
                displayName = repoMeta?.name || itemObj.name || itemObj.id || itemObj.filename
                version = itemObj.version || repoMeta?.version || null
                author = repoMeta?.author || itemObj.author || null
                icon = repoMeta?.icon || null
                category = cardCategory(repoMeta)
                description = repoMeta?.description || null
                repositoryName = itemObj.source_name || repoMeta?.source_name || null
                const isOfficial = isOfficialSource(repositoryName, itemObj.source_url || repoMeta?.source_url)
                // The list only tells two installed copies of one payload apart; author and category say the rest.
                if (!isOfficial && itemObj.hasDuplicateId) {
                  sourceName = repositoryName
                }
              }

              const run = runOf(itemObj)
              const entry = entryOf(itemObj)
              // A USB file whose payload is also installed from a repository: show that version.
              const installedCopy = isUsb ? (usbUpdateByPath.get(itemObj.path)?.installed ||
                items.find((it) => it.kind === 'repo' && norm(it.filename) === norm(itemObj.filename))) : null
              const start = () => loadPayload(itemObj.isUsb ? itemObj.path : (itemObj.slot || itemObj.key || itemObj.path || ''), {
                name: displayName, path: itemObj.path || itemObj.filename || '', version, icon, sourceName,
              })
              // Never offer to stop the manager itself or the loader it depends on.
              const stoppable = run && !run.names.some((n) => /^(pldmgr|elfldr)/.test(n))
              const openMenu = (x, y) => setCardMenu({
                x, y, name: displayName, isRunning: Boolean(run), port: run?.port || 0, repoUrl: getRepoUrl(entry),
                onStart: start, onStop: stoppable ? () => stopPayload(displayName, run) : null, onOpenRepo: setExternalLinkUrl,
              })
              const pathProp = itemObj.isUsb ? itemObj.path : (itemObj.path || itemObj.filename || itemObj.slot || '')
              const slotOrKey = itemObj.slot || itemObj.key || itemObj.path || ''
              const favIndex = favoritePayloads.indexOf(itemObj.key)
              const isFavorite = favIndex !== -1

              return (
                <PayloadButton
                  key={itemObj.key || slotOrKey}
                  path={pathProp}
                  itemKey={itemObj.key}
                  onClick={() => {
                    if (isManageMode) {
                      if (!isUsb) handleDelete(itemObj.slot || slotOrKey, displayName)
                      return
                    }
                    if (isFavoriteEditMode) toggleFavorite(itemObj.key)
                    // Already running: starting it again can crash the console, so ask what to do.
                    else if (run) setRunningPrompt({
                      name: displayName, processes: run.names.join(', '), onStart: start,
                      onStop: stoppable ? () => killPayload(displayName, run) : null,
                    })
                    else loadPayload(itemObj.isUsb ? itemObj.path : (itemObj.slot || slotOrKey), {
                      name: displayName, path: pathProp, version, icon,
                      sourceName,
                    })
                  }}
                  onDelete={() => handleDelete(itemObj.slot || slotOrKey, displayName)}
                  isLoading={loading && activeLoadingPayload?.key === (itemObj.isUsb ? itemObj.path : (itemObj.slot || slotOrKey))}
                  sourceName={sourceName}
                  version={version}
                  icon={icon}
                  showIcon={config.SHOW_DASHBOARD_ICONS !== false}
                  author={author}
                  category={category}
                  description={description}
                  updateHint={updateHint}
                  onShowUpdate={updateHint && updateEntry ? () => showCatalogEntry(updateEntry) : undefined}
                  isRunning={Boolean(run)}
                  port={run?.port || localPort || 0}
                  onInfo={showInfo && !isFavoriteEditMode && !isManageMode ? showInfo : undefined}
                  infoLabel={t("local_info.button", "Details")}
                  hint={run?.states?.length && run.states.every((s) => s === 'stop') ? t("process.stopped", "stopped")
                    : !run && maybeRunning.has(norm(itemObj.filename)) ? t("running.maybe", "A payload with this process name is running") : undefined}
                  installedVersion={installedCopy?.version || null}
                  installedNewer={Boolean(isUsb && installedCopy?.version && version && compareVersions(installedCopy.version, version) > 0)}
                  repoUrl={/^https?:\/\/(www\.)?github\.com\//i.test(getRepoUrl(entry) || '') ? getRepoUrl(entry) : null}
                  onOpenRepo={setExternalLinkUrl}
                  onStart={start}
                  onStop={stoppable ? () => stopPayload(displayName, run) : null}
                  onMenu={isFavoriteEditMode || isManageMode ? undefined : openMenu}
                  displayName={displayName}
                  isFavorite={isFavorite}
                  isEditMode={isFavoriteEditMode}
                  isManageMode={isManageMode}
                  onMoveFavorite={(dir) => moveFavorite(itemObj.key, dir)}
                  canMoveLeft={isFavorite && favIndex > 0}
                  canMoveRight={isFavorite && favIndex < favoritePayloads.length - 1}
                />
              )
            }
            return (
              <div className={cn(
                "space-y-8 md:space-y-12 transition-all",
                isFavoriteEditMode ? "-m-4 md:-m-6 p-4 md:p-6 border-2 border-yellow-400/50 bg-yellow-400/5 rounded-ps-2xl" :
                isManageMode ? "-m-4 md:-m-6 p-4 md:p-6 border-2 border-red-500/50 bg-red-500/5 rounded-ps-2xl" : ""
              )}>
                <div className="flex items-center justify-between">
                  <h2 className={cn(
                    "text-4xl font-extrabold tracking-tight",
                    isFavoriteEditMode ? "text-yellow-400" : isManageMode ? "text-red-500" : "text-white"
                  )}>
                    {isFavoriteEditMode ? (
                      t("app.dashboard.editFavorites", "Edit Favorites")
                    ) : isManageMode ? (
                      t("app.dashboard.removePayload", "Remove Payload")
                    ) : (
                      <>{t("app.dashboard.title_1", "Launch")} <span className="text-ps-blue">{t("app.dashboard.title_2", "Payload")}</span></>
                    )}
                  </h2>
                  <div className="flex items-center space-x-3">
                    {cleanups.length > 0 && !isManageMode && !isFavoriteEditMode && (
                      <button
                        onClick={() => setCleanupOpen(true)}
                        className="relative p-3 rounded-full transition-colors flex items-center justify-center bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10"
                        title={t("cleanup.title", "Clean up local copies")}
                      >
                        <Eraser className="w-6 h-6" />
                        <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-ps-blue text-white text-[11px] font-bold flex items-center justify-center">{cleanups.length}</span>
                      </button>
                    )}
                    <button
                      onClick={() => { setIsManageMode(!isManageMode); setIsFavoriteEditMode(false); }}
                      className={cn(
                        "p-3 rounded-full transition-colors flex items-center justify-center",
                        isManageMode ? "bg-red-600/20 text-red-500" : "bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10"
                      )}
                      title={t("app.dashboard.removePayload", "Remove Payload")}
                    >
                      <Trash2 className={cn("w-6 h-6", isManageMode && "text-red-500")} />
                    </button>
                    <button
                      onClick={() => { setIsFavoriteEditMode(!isFavoriteEditMode); setIsManageMode(false); }}
                      className={cn(
                        "p-3 rounded-full transition-colors flex items-center justify-center",
                        isFavoriteEditMode ? "bg-yellow-400/20 text-yellow-400" : "bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10"
                      )}
                      title={t("app.dashboard.editFavorites", "Edit Favorites")}
                    >
                      <Star className={cn("w-6 h-6", isFavoriteEditMode && "fill-yellow-400")} />
                    </button>
                  </div>
                </div>
                {dashCategories.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 -mt-4">
                    {['', ...dashCategories].map((cat) => (
                      <button
                        key={cat || 'all'}
                        type="button"
                        onClick={() => setDashCategory(cat)}
                        className={cn(
                          "px-3 py-1.5 rounded-full font-bold transition-colors border",
                          isPS5 ? "text-sm" : "text-xs",
                          dashCategory === cat
                            ? "bg-ps-blue/20 text-ps-blue border-ps-blue/50"
                            : "bg-white/5 text-zinc-400 border-white/10 hover:text-white hover:bg-white/10"
                        )}
                      >
                        {cat ? t(`category.${cat}`, categoryLabel(cat)) : t("storage_hub.category_all", "All")}
                      </button>
                    ))}
                  </div>
                )}
                <CardMenu menu={cardMenu} onClose={() => setCardMenu(null)} />
                {localInfo && (
                  <LocalPayloadDialog item={localInfo.item} recognised={localInfo.recognised} isPS5={isPS5}
                    onClose={() => setLocalInfo(null)} onSaved={() => refreshPayloads()} />
                )}
                <ExternalLinkModal url={externalLinkUrl} onClose={() => setExternalLinkUrl(null)} />
                {loadingPayloads ? (
                  <div className={gridCols}>
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="glass-card p-6 rounded-ps-xl flex flex-col space-y-2 border-white/5">
                        <div className="h-7 w-40 bg-white/5 rounded-lg" />
                        <div className="h-3 w-20 bg-white/5 rounded-md opacity-50" />
                      </div>
                    ))}
                  </div>
                ) : dashboardItems.length === 0 ? (
                  <div className={gridCols}>
                    <div className="col-span-full py-20 border-2 border-dashed border-white/5 rounded-ps-xl flex flex-col items-center justify-center space-y-6 bg-white/[0.01]">
                      <Package className="w-16 h-16 text-white/10" />
                      <div className="text-center">
                        <p className="text-white font-extrabold tracking-tight text-2xl">{t("app.dashboard.empty.title", "Empty Library")}</p>
                        <p className="text-zinc-500 font-medium">{t("app.dashboard.empty.message", "Add payloads from the Cloud Hub to get started.")}</p>
                      </div>
                      <button onClick={() => { setStorageScrollTarget('cloud-repository'); navigate('storage'); }} className="px-8 py-3 bg-ps-blue text-white rounded-xl font-bold tracking-tight">{t("app.dashboard.empty.button", "Open Repository")}</button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-8 md:space-y-12">
                    {!isFavoriteEditMode && !isManageMode && restartPending && (
                      // Downloaded but not running yet, for example by a version before 0.7.8.
                      <div className="glass-card rounded-ps-xl border-ps-blue/25 p-4 flex flex-wrap items-center gap-x-4 gap-y-3">
                        <p className="flex-1 min-w-[12rem] text-sm text-zinc-200">
                          {t("self_restart.pending", "Payload Manager NG v{{version}} is downloaded but not running yet.", { version: restartPending })}
                        </p>
                        <button type="button" onClick={() => restartSelf(restartPending)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-ps-blue text-white hover:bg-ps-blue/80 focus:outline-none focus:ring-2 focus:ring-ps-blue">
                          <RotateCw className="w-4 h-4" />{t("self_restart.restart_now", "Restart now to apply v{{version}}", { version: restartPending })}
                        </button>
                      </div>
                    )}
                    {!isFavoriteEditMode && !isManageMode && (
                      <UpdatesSection
                        updates={updates}
                        usbUpdates={usbUpdates}
                        installingId={installingPayloadId}
                        ignoredCount={Object.keys(ignoredUpdates).length}
                        onUpdate={(p, src) => handleInstall(p, src.id, src.url)}
                        onUpdateAll={updateAllListed}
                        onInstallUsb={(entry) => handleInstall(entry, entry.source_id, entry.source_url)}
                        onIgnore={(src, p) => saveIgnored({ ...ignoredUpdates, [updateKey(src, p)]: p.version })}
                        onResetIgnored={() => saveIgnored({})}
                        onOpenRepo={setExternalLinkUrl}
                        onShowDetails={showUpdatesInStorage}
                      />
                    )}
                    {[['dash-running', txtRunning, [...runningItems.map(makeCard), ...otherRunning.map(makeOtherCard)]],
                      ['dash-installed', txtInstalled, installedItems.map(makeCard)], ['dash-usb', txtUsb, usbItems.map(makeCard)]]
                      .filter(([, , cards]) => cards.length > 0)
                      .map(([id, title, cards], index) => (
                        <Section key={id} id={id} title={title} count={cards.length}
                          className={(index > 0 || updatesSectionState(updates, usbUpdates, Object.keys(ignoredUpdates).length).show) && "border-t border-white/10 pt-8 md:pt-12"}>
                          <div className={gridCols}>
                            {cards}
                          </div>
                        </Section>
                      ))}
                  </div>
                )}
              </div>
            )
          })()}

          {view === 'storage' && (
            <StorageHub
              items={items}
              self={selfUpdate}
              payloads={visiblePayloads}
              payloadMeta={payloadMeta}
              onInstall={handleInstall}
              onInstallPack={installPack}
              dependencyInfo={dependencyInfo}
              sourceName={sourceName}
              isRunning={runState}
              pendingUpdates={updates.length}
              onShowUpdates={showUpdatesOnDashboard}
              onRestartSelf={restartSelf}
              onDelete={handleDelete}
              onUpload={handleUpload}
              onImportFromUsb={handleImportFromUsb}
              config={config}
              ip={ip}
              scrollTarget={storageScrollTarget}
              onClearScrollTarget={() => setStorageScrollTarget(null)}
              selectedPayload={selectedPayload}
              onSelectPayload={handleSelectPayload}
              onClosePayload={handleClosePayload}
              conflictPrompt={conflictPrompt}
              setConflictPrompt={setConflictPrompt}
              externalLinkUrl={externalLinkUrl}
              setExternalLinkUrl={setExternalLinkUrl}
              installingPayloadId={installingPayloadId}
              onLaunch={loadPayload}
              onToast={addToast}
              onConfirm={showConfirm}
              onRefreshPayloads={refreshPayloads}
            />
          )}

          {view === 'move_from_usb' && moveFromUsbPath && (
            <MoveFromUsbView
              path={moveFromUsbPath}
              onBack={() => navigate('storage')}
              onComplete={() => {
                refreshPayloads()
                navigate('storage')
                setMoveFromUsbPath(null)
              }}
              addToast={addToast}
            />
          )}

          {view === 'autoload' && (
            // Slightly less than a window high, so the groups heading below peeks in.
            <div className="h-[calc(100%-5.5rem)] min-h-[24rem] shrink-0 flex flex-col">
            <AutoloadView
              entryOf={entryOfKey}
              keyLabel={keyLabel}
              askReplaceConflict={askReplaceConflict}
              items={items}
              payloads={visiblePayloads}
              config={config}
              onSaveConfig={handleSaveConfig}
              onToast={addToast}
              onRedirect={(v, target) => {
                if (target) setStorageScrollTarget(target)
                navigate(v)
              }}
              delayModal={autoloadDelayModal}
              setDelayModal={setAutoloadDelayModal}
            />
            </div>
          )}
          {view === 'autoload' && (
            <AutoloadGroups
              entryOf={entryOfKey}
              keyLabel={keyLabel}
              askReplaceConflict={askReplaceConflict}
              config={config}
              onSaveConfig={handleSaveConfig}
              options={dashboardItems.map((d) => {
                // A USB file follows the updates section's USB group, so both name the same newer version.
                const offer = d.isUsb ? usbUpdateByPath.get(d.path) : null
                const entry = offer?.entry || catalogEntryOf(d)
                const installed = d.isUsb ? parsePayloadName(d.filename).version : d.version
                return { key: d.isUsb ? d.path : d.slot, label: d.name || d.filename, version: installed || '', catalogVersion: entry?.version || '',
                  newer: d.isUsb ? Boolean(offer && !offer.installed) : Boolean(installed && entry?.version && compareVersions(entry.version, installed) > 0) }
              })}
              dependenciesOf={(slot) => {
                const it = items.find((i) => i.slot === slot)
                const entry = it && catalogEntryOf(it)
                return entry ? groupDependencies(entry, { sources, items }) : []
              }}
              onRun={runGroup}
              runningGroup={runningGroup}
            />
          )}

          {view === 'settings' && (
            <SettingsView
              config={config}
              onSaveConfig={handleSaveConfig}
              isPS5={isPS5}
              logs={logs}
              setLogs={setLogs}
              showLogs={showLogs}
              setShowLogs={setShowLogs}
              onNavigate={(v) => navigate(v)}
              onClearCache={clearCache}
            />
          )}

          {view === 'sources' && (
            <ManageSourcesView
              onBack={() => navigate('settings')}
              ip={ip}
              addToast={addToast}
              showConfirm={showConfirm}
            />
          )}

          {view === 'processes' && (
            <ActiveProcessesView
              ip={ip}
              items={items}
              launchHistory={launchHistory}
              identify={identify}
              addToast={addToast}
              showConfirm={showConfirm}
            />
          )}

          {view === 'donate' && <DonateView />}
          </ErrorBoundary>
        </main>
      </div>

      {loading && (
        <div className="fixed inset-0 bg-ps-black/95 z-[9999] flex flex-col items-center justify-center px-6 py-10" role="status" aria-live="polite">
          <div className="w-full max-w-xl flex flex-col items-center text-center space-y-6">
            <PayloadIcon
              icon={activeLoadingPayload?.icon}
              name={activeLoadingPayload?.path?.split('/').pop() || activeLoadingPayload?.name}
              className="w-24 h-24 md:w-28 md:h-28 text-4xl shadow-lg"
            />
            <div className="w-full space-y-4">
              <PayloadName
                path={activeLoadingPayload?.path}
                displayName={activeLoadingPayload?.name || t("app.loading.title", "Launching...")}
                version={activeLoadingPayload?.version}
                hideVersion hideIcon centered
                className="text-white text-2xl md:text-4xl leading-snug"
              />
              <div className="flex flex-wrap items-center justify-center gap-2">
                {activeLoadingPayload?.version && (
                  <span className="text-sm text-zinc-400 font-bold bg-white/10 px-3 py-1 rounded-lg">
                    {activeLoadingPayload.version}
                  </span>
                )}
                {activeLoadingPayload?.sourceName && (
                  <span className="inline-flex items-center gap-2 text-sm text-zinc-400 font-medium bg-white/10 px-3 py-1 rounded-lg max-w-full" title={activeLoadingPayload.sourceName}>
                    <Globe className="w-4 h-4 shrink-0" />
                    <span className="truncate">{formatSourceTag(activeLoadingPayload.sourceName)}</span>
                  </span>
                )}
              </div>
            </div>
            <div className="ps5-robust-spinner !w-10 !h-10 !border-4" />
            <p className="text-sm text-ps-blue font-medium tracking-wide">{t("app.loading.subtitle", "LAUNCHING PAYLOAD...")}</p>
          </div>
        </div>
      )}
      {showLogs && (
        <div className="fixed inset-0 z-[9999] bg-[#08080a] flex flex-col animate-in fade-in duration-300">
          <div className="p-6 md:p-8 border-b border-white/10 flex items-center justify-between bg-[#08080a]/95 backdrop-blur-xl sticky top-0 z-10">
            <div className="flex items-center space-x-4">
              <Terminal className="w-8 h-8 text-ps-blue" />
              <h3 className="text-3xl font-black text-white uppercase italic tracking-tighter">{t("app.logs.title", "Logs")}</h3>
            </div>
            <button
              onClick={() => setShowLogs(false)}
              className="p-4 rounded-2xl bg-white/5 hover:bg-red-600 hover:text-white transition-all border border-white/10 group"
            >
              <X className="w-8 h-8 transition-transform group-hover:rotate-90" />
            </button>
          </div>
          <div className="flex-1 overflow-hidden bg-black/20">
            <LogViewer logs={logs} />
          </div>
        </div>
      )}
    </div>
  )
}

export default App
