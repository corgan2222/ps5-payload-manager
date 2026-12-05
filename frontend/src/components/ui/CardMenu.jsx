import { middleClick } from '../../utils/helpers'
import React, { useEffect } from 'react';
import { Play, Square, ExternalLink, Plug } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { portHref } from '../../utils/processPayload';

// Context menu of a dashboard payload: start or stop it, its port, its repository.
export default function CardMenu({ menu, onClose }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!menu) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, onClose]);
  if (!menu) return null;

  const row = "w-full flex items-center gap-3 px-4 py-3 text-left text-sm font-bold text-white hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent";
  const run = (action) => () => { onClose(); action(); };
  const href = portHref(menu.port, window.location.hostname);
  // Keep the menu inside the window.
  const left = Math.max(8, Math.min(menu.x, window.innerWidth - 248));
  const top = Math.max(8, Math.min(menu.y, window.innerHeight - 220));

  return (
    <div className="fixed inset-0 z-[90]" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div
        role="menu"
        className="absolute w-60 bg-[#18181b] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
        style={{ left, top }}
        onClick={(e) => e.stopPropagation()}
      >
        <p className="px-4 pt-3 pb-2 text-xs font-bold uppercase tracking-widest text-zinc-500 truncate">{menu.name}</p>
        {menu.isRunning ? (
          <button type="button" role="menuitem" className={row} disabled={!menu.onStop} onClick={menu.onStop && run(menu.onStop)}>
            <Square className="w-4 h-4 text-red-400" />
            <span>{t("app.dashboard.stop", "Stop")}</span>
          </button>
        ) : (
          <button type="button" role="menuitem" className={row} onClick={run(menu.onStart)}>
            <Play className="w-4 h-4 text-emerald-400" />
            <span>{t("app.dashboard.start", "Start")}</span>
          </button>
        )}
        {menu.port > 0 && (href ? (
          <a role="menuitem" className={row} href={href} target="_blank" rel="noopener noreferrer" onClick={onClose}>
            <Plug className="w-4 h-4 text-ps-blue" />
            <span>{t("active_processes.port", "Port")} {menu.port}</span>
          </a>
        ) : (
          <div className={row + " hover:bg-transparent"}>
            <Plug className="w-4 h-4 text-zinc-500" />
            <span>{t("active_processes.port", "Port")} {menu.port}</span>
          </div>
        ))}
        {menu.repoUrl && (
          <button type="button" role="menuitem" className={row} onClick={run(() => menu.onOpenRepo(menu.repoUrl))} {...middleClick(menu.repoUrl)}>
            <ExternalLink className="w-4 h-4 text-ps-blue" />
            <span>{t("app.dashboard.open_repo", "Open repository")}</span>
          </button>
        )}
      </div>
    </div>
  );
}
