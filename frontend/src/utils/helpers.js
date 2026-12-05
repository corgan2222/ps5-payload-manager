import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const isPS5 = typeof navigator !== 'undefined' && /PlayStation/i.test(navigator.userAgent);
export const isIOS = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

export const getBaseName = (filename) => {
  if (!filename || typeof filename !== 'string') return '';
  let clean = filename.split('/').pop().replace(/\.(elf|bin)$/i, '');
  const versionMatch = clean.match(/[_\s.-]v?(\d+[\d.a-z-]*)/i);
  if (versionMatch) {
    clean = clean.replace(versionMatch[0], '');
  }
  return clean.replace(/[_\s.-]ps[45]$/i, '').toLowerCase().trim();
};

export const parsePayloadName = (path) => {
  if (!path || typeof path !== 'string') return { displayName: '', version: null, isDelay: false };
  if (path.startsWith('!')) {
    const ms = parseInt(path.substring(1));
    return { displayName: `Delay (${ms / 1000}s)`, version: null, isDelay: true, delaySeconds: ms / 1000 };
  }

  let name = path.split('/').pop().replace(/\.(elf|bin)$/i, '');

  // Try to find version pattern like _v1.0, -v1.0, _1.0, .v1.0, or space separated
  const versionMatch = name.match(/[_\s.-](v?\d+[\d.a-z-]*)/i);
  let version = null;

  if (versionMatch) {
    version = versionMatch[1];
    name = name.replace(versionMatch[0], '');
  }

  name = name.replace(/[_\s.-]ps[45]$/i, '');

  return {
    displayName: name.replace(/_/g, ' ').replace(/-/g, ' ').trim(),
    version: version,
    isDelay: false
  };
};

export const isSystemPayload = (filename) => {
  if (!filename || typeof filename !== 'string') return false;
  const name = filename.split('/').pop().toLowerCase();
  return (
    name.startsWith('pldmgr') ||
    name.includes('payload-manager') ||
    name.includes('payload_manager') ||
    name.includes('payload manager') ||
    name.includes('payloadmanager') ||
    name === 'pldmgr'
  );
};

export const formatSourceTag = (sourceName, maxLen = 20) => {
  if (!sourceName || typeof sourceName !== 'string') return '';
  const trimmed = sourceName.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 3)}...`;
};

export const cleanDisplayName = (name, version) => {
  if (!name || typeof name !== 'string') return '';
  let cleaned = name.trim();
  if (version) {
    try {
      const bareVer = String(version).replace(/^v/i, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const verSuffixRegex = new RegExp(`[\\s_\\.-]+v?${bareVer}$`, 'i');
      cleaned = cleaned.replace(verSuffixRegex, '').trim();
    } catch {
      /* ignore regex error if any */
    }
  }
  return cleaned;
};

// "2h 05m", "3m 10s", "1d 4h": compact durations for uptime and CPU time.
export const formatDuration = (seconds) => {
  const s = Math.max(0, Math.floor(seconds))
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, sec = s % 60
  const pad = (n) => String(n).padStart(2, '0')
  if (d) return `${d}d ${h}h`
  if (h) return `${h}h ${pad(m)}m`
  if (m) return `${m}m ${pad(sec)}s`
  return `${sec}s`
}

/**
 * Props that open url in a new tab on a middle click, for elements that are buttons rather than links
 * (a link can't sit inside a card that is itself a button). A middle press also stops the browser's
 * auto-scroll.
 */
export function middleClick(url) {
  if (!url) return {};
  return {
    onMouseDown: (e) => { if (e.button === 1) e.preventDefault(); },
    onAuxClick: (e) => {
      if (e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      window.open(url, '_blank', 'noopener,noreferrer');
    },
  };
}
