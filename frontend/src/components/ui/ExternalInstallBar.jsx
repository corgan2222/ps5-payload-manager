import React, { useEffect, useState } from 'react'
import { HardDriveDownload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { fetchShadowMountJob, formatBytes, formatClock } from '../../utils/externalInstall'

// Thin bar at the top while ShadowMountPlus copies or installs a game: payload
// installs wait until it is done, which otherwise looks like nothing happens.
export default function ExternalInstallBar() {
  const { t } = useTranslation()
  const [job, setJob] = useState(null)

  useEffect(() => {
    let alive = true
    let timer = null
    // Every 3 s while a job runs, else every 15 s. A plain promise chain: the
    // es2015 build mangles a self-scheduling async arrow ("poll is not defined").
    function poll() {
      fetchShadowMountJob(window.location.hostname)
        .catch(() => null) // ShadowMountPlus not running
        .then((next) => {
          if (!alive) return
          setJob(next)
          timer = setTimeout(poll, next ? 3000 : 15000)
        })
    }
    poll()
    return () => { alive = false; clearTimeout(timer) }
  }, [])

  if (!job) return null
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 rounded-2xl border border-ps-blue/30 bg-ps-blue/10 text-sm" role="status">
      <HardDriveDownload className="w-5 h-5 text-ps-blue shrink-0" />
      <span className="font-bold text-white min-w-0 break-words">
        {t("external_install.title", "ShadowMountPlus is installing {{name}}", { name: job.title })}
      </span>
      <span className="text-zinc-300 font-mono text-xs">
        {job.percent.toFixed(1)} % · {formatBytes(job.processed)} / {formatBytes(job.total)}
        {job.speed > 0 && ` · ${formatBytes(job.speed)}/s`}
        {job.remainingSeconds != null && ` · ≈ ${formatClock(job.remainingSeconds)}`}
      </span>
      <div className="basis-full h-1 rounded-full bg-white/10 overflow-hidden">
        <div className="h-full bg-ps-blue" style={{ width: `${job.percent}%` }} />
      </div>
      <span className="basis-full text-xs text-zinc-400">
        {t("external_install.hint", "Payload installs wait until this has finished.")}
      </span>
    </div>
  )
}
