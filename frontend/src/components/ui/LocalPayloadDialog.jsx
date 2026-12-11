import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, X, BadgeCheck } from 'lucide-react';
import { cn } from '../../utils/helpers';
import { apiFetch, mutationFetch } from '../../utils/mutationRequest';
import { metaRequest } from '../../utils/localPayload';
import { LOCAL_ICONS } from '../../utils/localIcons';
import { formatSyncTime } from '../../utils/syncTime';
import PayloadIcon from './PayloadIcon';

const formatBytes = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Details of a payload the user uploaded or copied from USB: what is known about the file,
// what the file says about itself, and a name, description, icon, port and link to edit.
export default function LocalPayloadDialog({ item, recognised, onClose, onSaved, isPS5 }) {
  const { t, i18n } = useTranslation();
  const [info, setInfo] = useState(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState(() => ({
    name: item.display_name || '', description: item.description || '', icon: item.icon || '',
    port: item.port > 0 ? String(item.port) : '', url: item.url || '',
  }));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch(`/payload_info?slot=${encodeURIComponent(item.slot)}`)
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data) => { if (active) setInfo(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [item.slot]);

  const save = async () => {
    const request = metaRequest(item.slot, form);
    if (request.error) {
      setError(request.error === 'port' ? t('local_info.bad_port', 'Port: a number from 1 to 65535') : t('local_info.bad_url', 'Link: starts with http:// or https://'));
      return;
    }
    setSaving(true);
    try {
      const response = await mutationFetch('/payload_meta', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.body) });
      if (!response.ok) throw Error();
      onSaved?.();
      onClose();
    } catch {
      setError(t('local_info.save_failed', 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const field = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-white focus:outline-none focus:ring-2 focus:ring-ps-blue";
  const label = "block text-xs font-bold uppercase tracking-wider text-zinc-500 mb-1";
  const row = (name, value, mono) => value ? (
    <div className="flex gap-3 py-1.5 border-b border-white/5 text-sm">
      <span className="w-32 shrink-0 text-zinc-500">{name}</span>
      <span className={cn("min-w-0 break-all text-zinc-200", mono && "font-mono text-xs")}>{value}</span>
    </div>
  ) : null;
  const origin = item.origin === 'usb' ? t('local_info.origin_usb', 'Copied from USB') : t('local_info.origin_upload', 'Uploaded in the browser');
  const elfText = info?.elf?.valid
    ? `ELF ${info.elf.class || '?'}-bit${info.elf.machine === 62 ? ', x86-64' : ''}${info.elf.type === 2 ? ', EXEC' : info.elf.type === 3 ? ', DYN' : ''}`
    : t('local_info.not_elf', 'No ELF header');

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={item.filename}>
      <div className="absolute inset-0 bg-black/80" onClick={onClose} />
      <div className={cn("relative glass-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 rounded-ps-3xl border-white/10", isPS5 && "text-base")}>
        <div className="flex items-start gap-4 mb-4">
          <PayloadIcon icon={form.icon || recognised?.icon} name={item.filename} className="w-14 h-14 text-xl" />
          <div className="min-w-0 flex-1">
            <h3 className="text-2xl font-black text-white break-words">{form.name || recognised?.name || item.filename}</h3>
            <p className="text-xs font-mono text-zinc-400 truncate">{item.filename}</p>
            {recognised && (
              <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                <BadgeCheck className="w-4 h-4" />
                {t('local_info.recognised', 'Recognised as {{name}} {{version}} ({{source}}): same checksum', { name: recognised.name, version: recognised.version || '', source: recognised.source_name || '' })}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label={t('local_info.close', 'Close')} className="p-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 focus:outline-none focus:ring-2 focus:ring-ps-blue">
            <X className="w-5 h-5" />
          </button>
        </div>

        <section className="mb-5">
          <h4 className="text-sm font-black uppercase tracking-wider text-white mb-2">{t('local_info.file', 'File')}</h4>
          {!info && !failed && <Loader2 className="w-6 h-6 animate-spin text-ps-blue" />}
          {failed && <p className="text-sm text-red-400">{t('local_info.load_failed', 'File details could not be read')}</p>}
          {info && (
            <div>
              {row(t('local_info.size', 'Size'), formatBytes(info.size))}
              {row(t('local_info.added', 'Added'), info.installed_at ? info.installed_at.replace('T', ' ').slice(0, 19) : '')}
              {row(t('local_info.changed', 'File date'), info.modified ? formatSyncTime(info.modified, i18n.resolvedLanguage, isPS5) : '')}
              {row(t('local_info.origin', 'Source'), item.origin_detail ? `${origin}: ${item.origin_detail}` : origin)}
              {row('SHA-256', info.sha256, true)}
              {row(t('local_info.format', 'Format'), elfText)}
              {row(t('local_info.found_version', 'Version in the file'), info.found_version ? `${info.found_version} · "${info.found_in}"` : t('local_info.none_found', 'none found'))}
              {info.strings?.length > 0 && row(t('local_info.strings', 'Text naming it'), info.strings.join(' · '), true)}
              {info.urls?.length > 0 && row(t('local_info.links', 'Links in the file'), info.urls.join('  '), true)}
              {info.truncated && <p className="text-xs text-zinc-500 mt-1">{t('local_info.truncated', 'Only the first 16 MB were read.')}</p>}
            </div>
          )}
          <p className="text-xs text-zinc-500 mt-2">{t('local_info.no_run', 'Read from the file without starting it. A version found in the file is a guess.')}</p>
        </section>

        <section className="space-y-3">
          <h4 className="text-sm font-black uppercase tracking-wider text-white">{t('local_info.yours', 'Your details')}</h4>
          <div>
            <label className={label} htmlFor="local-name">{t('local_info.name', 'Name')}</label>
            <input id="local-name" className={field} maxLength={40} value={form.name} placeholder={recognised?.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="local-description">{t('local_info.description', 'Description')}</label>
            <textarea id="local-description" className={field} rows={2} maxLength={160} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div>
            <span className={label}>{t('local_info.icon', 'Icon')}</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('local_info.icon', 'Icon')}>
              {['', ...Object.keys(LOCAL_ICONS)].map((key) => (
                <button key={key || 'default'} type="button" role="radio" aria-checked={form.icon === key} title={key || t('local_info.icon_default', 'Default')}
                  onClick={() => setForm({ ...form, icon: key })}
                  className={cn("rounded-2xl p-0.5 border-2 focus:outline-none focus:ring-2 focus:ring-ps-blue", form.icon === key ? "border-ps-blue" : "border-transparent")}>
                  <PayloadIcon icon={key || recognised?.icon || null} name={item.filename} className="w-10 h-10" />
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={label} htmlFor="local-port">{t('local_info.port', 'Port')}</label>
              <input id="local-port" className={field} inputMode="numeric" maxLength={5} value={form.port} placeholder={recognised?.port > 0 ? String(recognised.port) : ''}
                onChange={(e) => setForm({ ...form, port: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className={label} htmlFor="local-url">{t('local_info.url', 'Link')}</label>
              <input id="local-url" className={field} type="url" maxLength={500} value={form.url} placeholder="https://github.com/…"
                onChange={(e) => setForm({ ...form, url: e.target.value })} />
            </div>
          </div>
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={save} disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-ps-blue text-white font-bold disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-white">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : t('local_info.save', 'Save')}
            </button>
            <button type="button" onClick={onClose} className="px-6 py-2.5 rounded-xl bg-white/5 text-zinc-200 font-bold hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-ps-blue">
              {t('local_info.cancel', 'Cancel')}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
