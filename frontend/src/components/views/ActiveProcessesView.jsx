import { createRequestScope } from '../../utils/requestScope'
import { apiFetch, mutationFetch } from '../../utils/mutationRequest'
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Cpu, RefreshCw, XCircle, Search, AlertTriangle, Activity, Loader2, Info, Trash2, Globe, ExternalLink } from 'lucide-react'
import { useTranslation, Trans } from 'react-i18next'
import { cn, getBaseName, formatDuration } from '../../utils/helpers'
import { compareVersions } from '../../utils/versions'
import { resolveProcessPayload, payloadPort, portHref, webCandidates, webInterfaces, processOwners } from '../../utils/processPayload'
import { useRepository } from '../../contexts/RepositoryContext'
import { killProcess, killErrorText } from '../../utils/processKill'
import { checkReach, reachHost, usableReach } from '../../utils/webReach'
import PayloadIcon from '../ui/PayloadIcon'
import Section from '../ui/Section'
import useWebPorts from '../../hooks/useWebPorts'

// Well-known PS5 system processes; anything else shows its raw name only.
const SYSTEM_PROCESSES = {
  'SceShellUI': 'PS5 home screen / system UI',
  'SceShellCore': 'System core service',
  'SceSysCore.elf': 'System core',
  'SceSysAvControl.elf': 'Audio/video output control',
  'SceRedisServer': 'System database server',
  'SceVideoCoreServer': 'Video core service',
  'ScePartyDaemon': 'Party / voice chat',
  'SceVdecProxy.elf': 'Video decoder proxy',
  'mini-syscore.elf': 'Minimal system core',
  'eboot.bin': 'Running game or app',
}

const Switch = ({ checked, onChange, label }) => (
  <label className="flex items-center space-x-3 cursor-pointer group">
    <div className="relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-ps-blue focus:ring-offset-2 focus:ring-offset-black bg-white/10 group-hover:bg-white/20">
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={cn(
        "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
        checked ? "translate-x-6 bg-ps-blue" : "translate-x-1"
      )} />
    </div>
    <span className="text-sm font-bold text-zinc-300 select-none cursor-pointer">{label}</span>
  </label>
)

const ActiveProcessesView = ({ addToast, showConfirm, ip = '', items = [], launchHistory = [], identify = null }) => {
  const { t } = useTranslation()
  const [processes, setProcesses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [search, setSearch] = useState('')
  const [showDetails, setShowDetails] = useState(() => localStorage.getItem('processDetails') === '1')
  const { sources } = useRepository()

  const toggleDetails = (on) => {
    setShowDetails(on)
    localStorage.setItem('processDetails', on ? '1' : '0')
  }

  const installedByBase = useMemo(() => {
    const map = new Map()
    for (const item of items) {
      const base = getBaseName(item?.filename)
      if (base && !map.has(base)) map.set(base, item)
    }
    return map
  }, [items])

  const namesByPid = useMemo(() => new Map(processes.map(p => [p.pid, p.name])), [processes])

  const catalog = useMemo(
    () => sources.flatMap((src) => src.payloads.map((p) => ({ ...p, srcId: src.id }))),
    [sources]
  )

  // Payload processes: the dashboard's own attribution (identify), so both pages name them alike.
  // Other processes, and the page without it: the name heuristics alone.
  const identities = useMemo(() => (identify ? identify(processes) : new Map()), [identify, processes])
  const describe = useCallback((proc) => {
    const system = SYSTEM_PROCESSES[proc.name]
    const known = identities.get(proc.pid)
    if (known) {
      const label = proc.title_name || known.name || (system ? t(`active_processes.system.${proc.name}`, system) : null)
      return { label, payload: known.entry, version: known.item?.version || known.entry?.version || '', candidates: known.candidates }
    }
    const match = resolveProcessPayload(proc.name, catalog, launchHistory)
    const label = proc.title_name || match?.name ||
      (system ? t(`active_processes.system.${proc.name}`, system) : null)
    return { label, payload: match?.payload || null, version: match?.payload?.version || '', candidates: null }
  }, [identities, catalog, launchHistory, t])

  // Web interfaces: every port that serves a page, with the page's title. A payload from the catalog
  // with that port lends its name and icon.
  // Opening the page and its refresh ask the PS5 to look for web interfaces again.
  const [rescanKey, setRescanKey] = useState(1)
  const webPorts = useWebPorts(true, rescanKey)
  const candidates = useMemo(() => webCandidates(processes, describe, window.location.hostname), [processes, describe])
  // Each port is asked once more over the network, from this browser: a page on the PS5's loopback
  // is not one a PC gets. Nothing is shown before the first check; a new one keeps the old list.
  const host = reachHost(ip, window.location.hostname)
  const checkKey = useMemo(() => [...new Set([...webPorts.map((p) => p.port), ...candidates.filter((c) => !c.further).map((c) => c.port)])]
    .sort((a, b) => a - b).join(','), [webPorts, candidates])
  const [reach, setReach] = useState(null)
  useEffect(() => {
    if (!host || !checkKey) return undefined
    let alive = true
    checkReach(checkKey.split(',').map(Number), host).then((result) => { if (alive) setReach(result) })
    return () => { alive = false }
  }, [host, checkKey, rescanKey])
  const webOpen = useMemo(() => (host && !reach ? [] : webInterfaces(webPorts, candidates, window.location.hostname,
    processOwners(processes, describe), host ? usableReach(reach, Number(window.location.port) || 8084) : null)), [webPorts, candidates, processes, describe, host, reach])

  const requestRef = useRef(null)
  const killRef = useRef(null)
  const aliveRef = useRef(false)
  const refreshTimerRef = useRef(null)
  const fetchProcesses = useCallback(async () => {
    requestRef.current?.abort()
    const controller = createRequestScope()
    requestRef.current = controller
    try {
      const res = await apiFetch(showDetails ? '/processes_list?details=1' : '/processes_list', { signal: controller.signal, cache: 'no-store' })
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (controller.aborted) return
      if (!Array.isArray(data?.processes)) throw new Error()
      const entries = data.processes.filter(p => Number.isInteger(p.pid) && p.pid >= 0 &&
        typeof p.name === 'string' && Number.isFinite(p.memory) && p.memory >= 0)
      setProcesses(entries)
      setError(false)
    } catch {
      if (!controller.aborted) setError(true)
    } finally {
      if (!controller.aborted) setLoading(false)
    }
  }, [showDetails])
  const refresh = () => { setLoading(true); setError(false); setRescanKey((k) => k + 1); void fetchProcesses() }
  useEffect(() => {
    aliveRef.current = true
    // StrictMode's setup/cleanup probe cancels this startup task before it can
    // issue a duplicate request; initial loading is already visible.
    const initialId = setTimeout(fetchProcesses, 0)
    const intervalId = setInterval(fetchProcesses, 15000)
    return () => {
      aliveRef.current = false
      clearTimeout(initialId)
      clearInterval(intervalId)
      clearTimeout(refreshTimerRef.current)
      requestRef.current?.abort()
      killRef.current?.abort()
    }
  }, [fetchProcesses])

  const filteredProcesses = useMemo(() => {
    let result = processes
    if (!showAll) {
      result = result.filter(p => p.is_daemon)
    }
    if (search.trim() !== '') {
      const q = search.toLowerCase()
      result = result.filter(p => [p.name, p.title_id, describe(p).label]
        .some(v => v && v.toLowerCase().includes(q)))
    }
    return result
  }, [processes, showAll, search, describe])

  const handleKill = (proc) => {
    const isCritical = proc.name === 'pldmgr.elf' || proc.name === 'elfldr.elf';
    if (isCritical) {
      addToast(t("active_processes.cannot_kill", "Cannot kill {{name}}", { name: proc.name }), "error")
      return
    }

    showConfirm(
      t("active_processes.kill_modal_title", "Kill Process"),
      t("active_processes.kill_modal_message", "Are you sure you want to kill {{name}} (PID: {{pid}})?", { name: proc.name, pid: proc.pid }),
      async () => {
        if (!aliveRef.current) return
        const controller = createRequestScope()
        killRef.current = controller
        try {
          const result = await killProcess(proc.pid, mutationFetch, { signal: controller.signal })
          if (controller.aborted) return
          if (result.ok) {
            setProcesses(prev => prev.filter(p => p.pid !== proc.pid));
            addToast(t("active_processes.kill_success", "Successfully killed {{name}}", { name: proc.name }))
          } else {
            // The row stays: the process is still there (its state shows in the list).
            addToast(killErrorText(t, proc.name, result), "error")
          }
          clearTimeout(refreshTimerRef.current);
          refreshTimerRef.current = setTimeout(fetchProcesses, 1000);
        } catch {
          if (controller.aborted) return
          addToast(t("active_processes.kill_error", "Error killing {{name}}", { name: proc.name }), "error")
        }
      }
    )
  }

  return (
    <div className="space-y-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-8">
        <h2 className="text-4xl font-extrabold text-white tracking-tight">
          {t("active_processes.title_active", "Active")} <span className="text-ps-blue">{t("active_processes.title_processes", "Processes")}</span>
        </h2>
        <div className="flex flex-col items-start gap-3">
          <Switch checked={showAll} onChange={setShowAll} label={t("active_processes.show_all", "Show All System Processes")} />
          <Switch checked={showDetails} onChange={toggleDetails} label={t("active_processes.more_details", "More Details")} />
        </div>
      </div>

      {webOpen.length > 0 && (
        <Section id="proc-web" title={t("active_processes.web_title", "Web interfaces")} count={webOpen.length}
          actions={<button type="button" onClick={() => setRescanKey((k) => k + 1)} title={t("active_processes.web_rescan", "Search again")}
            aria-label={t("active_processes.web_rescan", "Search again")} className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors">
            <RefreshCw className="w-4 h-4" /></button>}>
          <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
            {webOpen.map((w) => (
              <a key={w.port} href={w.url} target="_blank" rel="noopener noreferrer"
                className="glass-card rounded-2xl p-4 flex items-center gap-4 border-white/10 hover:border-ps-blue/50 hover:bg-ps-blue/5 transition-all">
                {w.payload?.icon
                  ? <PayloadIcon icon={w.payload.icon} name={w.payload.filename || w.name} className="w-10 h-10 text-lg shrink-0" />
                  : <div className="p-2.5 rounded-xl bg-ps-blue/10 text-ps-blue shrink-0"><Globe className="w-5 h-5" /></div>}
                <div className="min-w-0 flex-1">
                  <div className="text-white font-bold truncate">{w.name}</div>
                  <div className="text-xs font-mono text-zinc-400 truncate">{w.url}</div>
                  {/* A port browsers may not ask: listed from the PS5's own check alone. */}
                  {w.unchecked && <div className="text-xs text-amber-300/80">{t("active_processes.web_unchecked", "not checked from the network")}</div>}
                </div>
                <ExternalLink className="w-4 h-4 text-ps-blue shrink-0" />
              </a>
            ))}
          </div>
        </Section>
      )}

      <section className="space-y-6">
        <div className="flex items-center bg-black/40 border border-white/10 rounded-2xl px-4 py-3 focus-within:border-ps-blue/50 transition-colors">
          <Search className="w-5 h-5 text-zinc-500 mr-3" />
          <input
            type="text"
            placeholder={t("active_processes.search_placeholder", "Search processes by name...")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="bg-transparent border-none outline-none text-white w-full font-medium placeholder:text-zinc-600"
          />
        </div>

        {loading && processes.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-6">
            <Loader2 className="w-12 h-12 text-ps-blue animate-spin" />
            <p className="label-caps animate-pulse text-zinc-500">{t("active_processes.fetching", "Fetching process list...")}</p>
          </div>
        ) : error ? (
          <div className="py-12 bg-red-500/10 border border-red-500/20 rounded-2xl flex flex-col items-center justify-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-red-500" />
            <p className="text-red-400 font-bold">{t("active_processes.error_loading", "Failed to load processes")}</p>
            <button onClick={refresh} className="px-6 py-2 bg-red-500 hover:bg-red-400 text-white rounded-xl font-bold transition-colors">
              {t("active_processes.retry", "Retry")}
            </button>
          </div>
        ) : filteredProcesses.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center space-y-6 bg-white/[0.02] border-2 border-dashed border-white/5 rounded-2xl">
            <Cpu className="w-12 h-12 text-zinc-600" />
            <p className="text-zinc-500 font-bold text-lg">{t("active_processes.no_processes", "No processes found")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredProcesses.map((p) => {
              const critical = p.name === 'pldmgr.elf' || p.name === 'elfldr.elf';
              const { label, payload, version, candidates } = describe(p)
              return (
                <div key={p.pid} className={cn(
                  "glass-card p-4 md:p-6 rounded-2xl flex flex-row items-center justify-between gap-4 border-white/10 hover:border-ps-blue/20 transition-all bg-white/[0.01]"
                )}>
                  <div className="flex items-center space-x-4 min-w-0 flex-1">
                    {payload?.icon ? (
                      <PayloadIcon icon={payload.icon} name={payload.filename || p.name} className="w-12 h-12 text-xl shrink-0" />
                    ) : (
                      <div className={cn(
                        "p-3 rounded-xl flex-shrink-0",
                        p.is_daemon ? "bg-ps-blue/10 text-ps-blue" : "bg-white/5 text-zinc-400"
                      )}>
                        <Cpu className="w-6 h-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-xl font-bold text-white break-words">
                        {label || p.name}
                        {label && version && <span className="ml-2 align-middle text-xs font-mono font-bold text-zinc-300 bg-white/10 px-1.5 py-0.5 rounded uppercase">{version}</span>}
                        {/* Looks like a running payload otherwise: a stopped process does nothing. */}
                        {p.state === 'stop' && (
                          <span className="ml-2 align-middle text-xs font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 rounded uppercase">
                            {t("process.stopped", "stopped")}
                          </span>
                        )}
                      </h3>
                      {candidates && (
                        <p className="text-sm text-amber-300 break-words">
                          {t("running.may_be", "May be: {{list}}", { list: `${candidates.slice(0, -1).join(', ')} ${t("running.or", "or")} ${candidates[candidates.length - 1]}` })}
                        </p>
                      )}
                      {label && <p className="text-xs font-mono text-zinc-400 break-all">{p.name}</p>}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-zinc-500 uppercase tracking-wider">
                        {p.title_id && <span>ID: <span className="text-zinc-300">{p.title_id}</span></span>}
                        <span>PID: <span className="text-zinc-300">{p.pid}</span></span>
                        {showDetails && p.state && <span>{t("active_processes.state", "State")}: <span className={p.state === 'stop' ? "text-amber-300" : "text-zinc-300"}>{p.state}</span></span>}
                        <span>MEM: <span className="text-zinc-300">{p.memory.toFixed(1)} MiB</span></span>
                      </div>
                      {showDetails && <ProcessDetails proc={p} payload={payload}
                        installed={installedByBase.get(getBaseName(payload?.filename || p.name))} parentName={namesByPid.get(p.ppid)} />}
                    </div>
                  </div>
                  <button
                    onClick={() => handleKill(p)}
                    disabled={critical}
                    className="px-4 py-2 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white rounded-xl font-bold text-sm transition-all disabled:opacity-30 disabled:cursor-not-allowed group-hover:opacity-100 opacity-50 flex items-center space-x-2"
                    title={critical ? t("active_processes.cannot_kill_tooltip", "Cannot kill critical process") : t("active_processes.kill_button", "Kill")}
                  >
                    <Trash2 className="w-4 h-4" />
                    <span className="hidden sm:inline">{t("active_processes.kill_button", "Kill")}</span>
                  </button>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex items-start space-x-3 text-zinc-500 text-sm p-6 glass-card rounded-2xl border-white/5 bg-white/[0.01]">
          <Info className="w-5 h-5 shrink-0 text-ps-blue" />
          <div>
            <p className="font-bold text-white mb-1">{t("active_processes.note_title", "Note:")}</p>
            <p className="leading-relaxed">
              <Trans
                i18nKey="active_processes.note_message"
                defaults="Some payloads that inject threads into system processes (like <1>SceShellCore</1>) will persist inside those processes even after their main process is killed."
                components={{ 1: <code className="bg-white/10 px-1 py-0.5 rounded text-ps-blue font-mono text-sm" /> }}
              />
            </p>
          </div>
        </div>
      </section>
    </div>
  )
}

const ProcessDetails = ({ proc, payload, installed, parentName }) => {
  const { t } = useTranslation()
  const latest = payload?.version
  const port = payloadPort(proc, payload)
  const href = portHref(port, window.location.hostname)
  const hasUpdate = Boolean(installed?.version && latest && compareVersions(latest, installed.version) > 0)
  const item = (label, value, className) => (
    <span className={className}>{label}: <span className="text-zinc-300">{value}</span></span>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-zinc-500">
      {installed?.version && item(t("active_processes.installed_version", "Installed"), installed.version)}
      {hasUpdate && (
        <span className="text-amber-400 font-bold">
          {t("active_processes.update_available", "Update available: {{version}}", { version: latest })}
        </span>
      )}
      {payload?.id && (
        <a href={`#/payload/${encodeURIComponent(payload.id)}?src=${encodeURIComponent(payload.srcId || '')}`}
          className="text-ps-blue hover:underline font-bold">
          {t("active_processes.payload_details", "Payload details")}
        </a>
      )}
      {proc.uptime > 0 && item(t("active_processes.running_for", "Running for"), formatDuration(proc.uptime))}
      {Number.isFinite(proc.cpu_ms) && item(t("active_processes.cpu_time", "CPU time"),
        proc.cpu_ms < 1000 ? `${proc.cpu_ms} ms` : formatDuration(proc.cpu_ms / 1000))}
      {proc.threads > 0 && item(t("active_processes.threads", "Threads"), proc.threads)}
      {proc.ppid > 0 && item(t("active_processes.parent", "Started by"), parentName ? `${parentName} (${proc.ppid})` : proc.ppid)}
      {proc.state && item(t("active_processes.state", "State"), proc.wchan ? `${proc.state} (${proc.wchan})` : proc.state)}
      {port > 0 && (
        <span>
          {t("active_processes.port", "Port")}: {href
            ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-ps-blue hover:underline font-bold">{port}</a>
            : <span className="text-zinc-300">{port}</span>}
          {proc.listening === true && <span className="text-emerald-400 font-bold"> · {t("active_processes.port_open", "reachable")}</span>}
          {proc.listening === false && <span className="text-red-400 font-bold"> · {t("active_processes.port_closed", "not reachable")}</span>}
        </span>
      )}
    </div>
  )
}

export default ActiveProcessesView
