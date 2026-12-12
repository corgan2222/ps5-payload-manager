import React from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkles, CheckCheck } from 'lucide-react'
import { cn, isPS5 } from '../../utils/helpers'

/** "NEW" on a catalog card until its details were opened once (see utils/catalogNew.js). */
export const NewChip = () => {
  const { t } = useTranslation()
  return (
    <span className="inline-block align-middle ml-2 text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 tracking-wider uppercase">
      {t("payload_card.new_badge", "New")}
    </span>
  )
}

// The "New (N)" filter chip and, while it is active, "Mark all as seen". Payloads and Apps tab.
export const NewFilter = ({ count, active, onToggle, onMarkAll }) => {
  const { t } = useTranslation()
  const size = isPS5 ? "text-sm" : "text-xs"
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={active}
        className={cn(
          "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold transition-colors border focus:outline-none focus:ring-2 focus:ring-ps-blue",
          size,
          active
            ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/60"
            : "bg-white/5 text-emerald-300/80 border-white/10 hover:text-emerald-200 hover:bg-white/10"
        )}
      >
        <Sparkles className="w-3.5 h-3.5" />
        {t("storage_hub.new_filter", "New")}
        <span className="font-semibold opacity-80">{count}</span>
      </button>
      {active && (
        <button
          type="button"
          onClick={onMarkAll}
          className={cn("inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold transition-colors border bg-white/5 text-zinc-300 border-white/10 hover:text-white hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-ps-blue", size)}
        >
          <CheckCheck className="w-3.5 h-3.5" />
          {t("storage_hub.mark_all_seen", "Mark all as seen")}
        </button>
      )}
    </>
  )
}
