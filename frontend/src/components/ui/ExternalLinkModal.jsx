import React from 'react';
import { useTranslation } from 'react-i18next';
import Modal from './Modal';

// Confirmation before leaving the dashboard for an external page.
export default function ExternalLinkModal({ url, onClose }) {
  const { t } = useTranslation();
  return (
    <Modal
      show={Boolean(url)}
      title={t("payload_detail.external_link_title", "Open External Link")}
      onClose={onClose}
      footer={
        <div className="flex flex-col sm:flex-row w-full gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white font-bold uppercase text-sm transition-all"
          >
            {t("app.buttons.cancel", "Cancel")}
          </button>
          <a
            href={url || '#'}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              setTimeout(onClose, 100);
            }}
            className="flex-1 inline-flex items-center justify-center py-3 px-4 rounded-xl bg-ps-blue hover:bg-ps-blue/80 text-white font-black uppercase text-sm transition-all shadow-lg"
          >
            {t("payload_detail.open_link", "Open Link")}
          </a>
        </div>
      }
    >
      <div className="space-y-4">
        <p>
          {t("payload_detail.external_link_confirm", "Are you sure you want to open this external link?")}
        </p>
        <div className="p-3 bg-black/40 rounded-xl border border-white/5 font-mono text-xs text-zinc-400 break-all select-all">
          {url}
        </div>
      </div>
    </Modal>
  );
}
