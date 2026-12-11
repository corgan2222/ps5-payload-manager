import React, { useMemo, useState } from 'react'
import { Layers, Play, Plus, Trash2, X, Zap, Loader2, ChevronUp, ChevronDown, AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../utils/helpers'
import { parseGroups, serializeGroups, cleanGroupName } from '../../utils/autoloadGroups'
import { placeInGroup } from '../../utils/dependencies'
import { VersionLine } from '../ui/DependencyDialog'
import { sequenceConflicts, conflictsWithKey } from '../../utils/conflicts'

// Named payload groups on top of the base autoload list. A group marked
// "load at startup" runs after the base list; any group can be loaded by hand.
const AutoloadGroups = ({ config, onSaveConfig, options = [], onRun, runningGroup, dependenciesOf = () => [],
  entryOf = () => null, keyLabel = (key) => key, askReplaceConflict = async () => false }) => {
  const { t } = useTranslation()
  const groups = useMemo(() => parseGroups(config.AUTOLOAD_GROUPS), [config.AUTOLOAD_GROUPS])
  const [newName, setNewName] = useState('')
  const labels = useMemo(() => new Map(options.map((o) => [o.key, o.label])), [options])
  const optionOf = useMemo(() => new Map(options.map((o) => [o.key, o])), [options])
  // After adding a payload: its installed dependencies not yet in the group, offered once.
  const [offer, setOffer] = useState(null)
  // What runs together with a group: its own entries; for a group loaded at startup also the
  // base list and the other startup groups.
  const baseList = useMemo(() => String(config.AUTOLOAD_LIST || '').split(',').map((s) => s.trim()).filter(Boolean), [config.AUTOLOAD_LIST])
  const companions = (index) => (groups[index].autostart
    ? [...baseList, ...groups.flatMap((g, i) => (i !== index && g.autostart ? g.entries : []))] : [])
  // Per group: row key -> names of the payloads it must not run together with.
  const clashes = useMemo(() => groups.map((group, index) => {
    const map = new Map()
    const others = group.autostart ? [...baseList, ...groups.flatMap((g, i) => (i !== index && g.autostart ? g.entries : []))] : []
    for (const { a, b } of sequenceConflicts([...group.entries, ...others], entryOf)) {
      if (group.entries.includes(a)) map.set(a, [...(map.get(a) || []), keyLabel(b)])
      if (group.entries.includes(b)) map.set(b, [...(map.get(b) || []), keyLabel(a)])
    }
    return map
  }), [groups, baseList, entryOf, keyLabel])
  const addEntry = async (index, slot) => {
    let entries = [...groups[index].entries, slot]
    const partners = conflictsWithKey(slot, [...groups[index].entries, ...companions(index)], entryOf)
    if (partners.length) {
      if (!await askReplaceConflict(slot, partners)) return
      // In place of the first partner in this group; partners in other startup groups leave them.
      // A partner in the base list stays: the daemon then refuses the save and says which pair.
      const out = new Set(partners.map((p) => p.key))
      const own = groups[index].entries
      const at = own.findIndex((k) => out.has(k))
      entries = own.filter((k) => !out.has(k))
      entries.splice(at < 0 ? entries.length : own.slice(0, at).filter((k) => !out.has(k)).length, 0, slot)
      save(groups.map((g, i) => (i === index ? { ...g, entries } : g.autostart && groups[index].autostart ? { ...g, entries: g.entries.filter((k) => !out.has(k)) } : g)))
    } else update(index, { entries })
    const deps = dependenciesOf(slot).filter((d) => !entries.includes(d.slot))
    setOffer(deps.length ? { group: groups[index].name, slot, deps } : null)
  }
  const acceptOffer = (index) => {
    update(index, { entries: placeInGroup(groups[index].entries, offer.slot, offer.deps) })
    setOffer(null)
  }

  const save = (next) => onSaveConfig({ AUTOLOAD_GROUPS: serializeGroups(next) })
  const update = (index, change) => save(groups.map((g, i) => (i === index ? { ...g, ...change } : g)))
  const move = (index, entryIndex, step) => {
    const entries = [...groups[index].entries]
    const [entry] = entries.splice(entryIndex, 1)
    entries.splice(entryIndex + step, 0, entry)
    update(index, { entries })
  }
  // Same look as the move buttons of the base autoload list.
  const moveButton = "p-1.5 bg-white/5 hover:bg-ps-blue focus:bg-ps-blue hover:text-white focus:text-white text-zinc-400 rounded-lg border border-white/5 hover:border-ps-blue focus:border-ps-blue transition-all disabled:opacity-20 disabled:pointer-events-none"
  const addGroup = (e) => {
    e.preventDefault()
    const name = cleanGroupName(newName)
    if (!name || groups.some((g) => g.name === name)) return
    setNewName('')
    save([...groups, { name, autostart: false, entries: [] }])
  }
  const entryLabel = (entry) => entry.startsWith('!')
    ? t("autoload.delay_item", "Delay ({{seconds}}s)", { seconds: Number(entry.slice(1)) / 1000 })
    : labels.get(entry) || entry.split('/').pop()

  return (
    <section className="space-y-6 mt-8 pb-12 shrink-0">
      <div>
        <h3 className="label-caps !text-ps-blue flex items-center space-x-4 text-lg">
          <Layers className="w-6 h-6" />
          <span>{t("autoload.groups_title", "Groups")}</span>
          {groups.length > 0 && <span className="text-xs text-zinc-500 normal-case tracking-normal">({groups.length})</span>}
          <ChevronDown className="w-5 h-5 text-zinc-500 animate-bounce" />
        </h3>
        <p className="text-sm text-zinc-500 mt-2 max-w-3xl">
          {t("autoload.groups_desc", "Groups load on top of the list above. Turn on \"Load at startup\" for a group to run it automatically after the base list, or load it by hand at any time.")}
        </p>
      </div>

      {groups.map((group, index) => (
        <div key={group.name} className="glass-card rounded-ps-2xl border-white/10 p-4 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="text-xl font-extrabold text-white break-words min-w-0">{group.name}</h4>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 cursor-pointer text-sm font-bold text-zinc-300 select-none">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-ps-blue"
                  checked={group.autostart}
                  onChange={(e) => update(index, { autostart: e.target.checked })}
                />
                {t("autoload.group_autostart", "Load at startup")}
              </label>
              <button
                type="button"
                disabled={!group.entries.length || Boolean(runningGroup)}
                onClick={() => onRun(group)}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-ps-blue hover:bg-ps-blue/80 text-white font-bold text-xs transition-all disabled:opacity-40"
              >
                {runningGroup === group.name ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                {t("autoload.group_load_now", "Load now")}
              </button>
              <button
                type="button"
                onClick={() => save(groups.filter((_, i) => i !== index))}
                title={t("autoload.group_delete", "Delete group")}
                aria-label={t("autoload.group_delete", "Delete group")}
                className="p-2 rounded-lg bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white transition-all"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <ol className="space-y-2">
            {group.entries.map((entry, entryIndex) => (
              <li key={`${entry}-${entryIndex}`} className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/5">
                <span className={cn("flex items-center gap-2 min-w-0 text-sm font-bold", entry.startsWith('!') ? "text-ps-blue" : "text-white")}>
                  <span className="text-zinc-600 font-mono text-xs w-5 shrink-0">{entryIndex + 1}</span>
                  {entry.startsWith('!') && <Zap className="w-4 h-4 shrink-0" />}
                  <span className="break-words min-w-0" title={entry}>{entryLabel(entry)}</span>
                  {optionOf.get(entry) && <VersionLine installed={optionOf.get(entry).version} catalog={optionOf.get(entry).catalogVersion} newer={optionOf.get(entry).newer} />}
                  {clashes[index]?.has(entry) && (
                    <span role="alert" className="flex flex-wrap items-center gap-2 text-xs text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {t("conflicts.row_warning", "Must not run together with {{other}}", { other: clashes[index].get(entry).join(', ') })}
                      <button type="button" onClick={() => update(index, { entries: group.entries.filter((_, i) => i !== entryIndex) })}
                        className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 focus:bg-amber-500/30 text-amber-200 outline-none focus:ring-2 focus:ring-amber-300">
                        {t("conflicts.remove_this", "Remove this one")}
                      </button>
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => move(index, entryIndex, -1)}
                    disabled={entryIndex === 0}
                    title={t("autoload.move_up", "Move Up")}
                    className={moveButton}
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(index, entryIndex, 1)}
                    disabled={entryIndex === group.entries.length - 1}
                    title={t("autoload.move_down", "Move Down")}
                    className={moveButton}
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => update(index, { entries: group.entries.filter((_, i) => i !== entryIndex) })}
                    aria-label={t("app.buttons.clear", "Clear")}
                    className="p-1 text-zinc-500 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </span>
              </li>
            ))}
          </ol>

          {offer?.group === group.name && (
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-ps-blue/10 border border-ps-blue/30 text-sm">
              <span className="flex-1 min-w-[12rem] text-zinc-200">
                {t("deps.group_offer", "{{name}} works with {{deps}}. Add them to the group too?", { name: labels.get(offer.slot) || offer.slot, deps: offer.deps.map((d) => d.name).join(', ') })}
              </span>
              <button type="button" onClick={() => acceptOffer(index)} className="px-3 py-2 rounded-lg bg-ps-blue hover:bg-ps-blue/80 text-white font-bold text-xs">
                {t("deps.group_add", "Add")}
              </button>
              <button type="button" onClick={() => setOffer(null)} className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-white font-bold text-xs">
                {t("deps.group_skip", "No")}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select
              value=""
              onChange={(e) => e.target.value && addEntry(index, e.target.value)}
              className="flex-1 min-w-[12rem] bg-black/40 border border-white/10 focus:border-ps-blue/50 rounded-lg px-3 py-2 text-sm text-white outline-none"
            >
              <option value="" className="bg-[#121214]">{t("autoload.group_add_payload", "Add payload...")}</option>
              {options.map((o) => (
                <option key={o.key} value={o.key} className="bg-[#121214]">{o.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => update(index, { entries: [...group.entries, '!2000'] })}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-xs"
            >
              <Zap className="w-4 h-4 text-ps-blue" />
              {t("autoload.group_add_delay", "Add 2 s delay")}
            </button>
          </div>
        </div>
      ))}

      <form onSubmit={addGroup} className="flex flex-wrap gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={t("autoload.group_name_placeholder", "New group, e.g. Developer")}
          className="flex-1 min-w-[12rem] bg-black/40 border border-white/10 focus:border-ps-blue/50 rounded-xl px-4 py-3 text-white text-sm outline-none"
        />
        <button type="submit" className="inline-flex items-center gap-2 px-5 py-3 bg-white/5 hover:bg-ps-blue border border-white/10 hover:border-ps-blue text-white rounded-xl font-bold text-sm transition-all">
          <Plus className="w-4 h-4" />
          {t("autoload.group_add", "Add group")}
        </button>
      </form>
    </section>
  )
}

export default AutoloadGroups
