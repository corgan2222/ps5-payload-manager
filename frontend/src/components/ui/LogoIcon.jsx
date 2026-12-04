import React from 'react'

// PLDMGR-NG mark: synthwave sunset with "NG" (source: branding/pldmgr-ng-small.svg).
export default function LogoIcon({ className = "w-6 h-6" }) {
  return (
    <svg viewBox="0 0 64 64" className={className} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="pldmgr-ng-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#14101f" />
          <stop offset="0.65" stopColor="#4a2240" />
          <stop offset="1" stopColor="#9a4a4a" />
        </linearGradient>
        <linearGradient id="pldmgr-ng-sun" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3c98b" />
          <stop offset="1" stopColor="#b8506a" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#pldmgr-ng-bg)" />
      <circle cx="32" cy="40" r="17" fill="url(#pldmgr-ng-sun)" opacity="0.8" />
      <rect x="10" y="44" width="44" height="2.5" fill="#4a2240" />
      <rect x="10" y="50" width="44" height="3" fill="#4a2240" />
      <text x="32" y="41" textAnchor="middle" fontFamily="Bebas Neue, Impact, Arial Black, sans-serif" fontWeight="bold"
        fontSize="34" fill="#ffffff" stroke="#7fd3cc" strokeWidth="1.2">NG</text>
    </svg>
  )
}
