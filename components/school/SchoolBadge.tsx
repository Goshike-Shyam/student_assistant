'use client'

import { useState } from 'react'

interface SchoolBadgeProps {
  name: string
  logoUrl: string | null
  size?: number
}

export function SchoolBadge({ name, logoUrl, size = 36 }: SchoolBadgeProps) {
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null)
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'S'
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
      style={{ width: size, height: size }}
    >
      {logoUrl && failedLogoUrl !== logoUrl ? (
        <img
          src={logoUrl}
          alt={`${name} logo`}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setFailedLogoUrl(logoUrl)}
          className="h-full w-full object-contain"
        />
      ) : (
        <span
          aria-label={`${name} logo`}
          className="flex h-full w-full items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-800 dark:bg-slate-700 dark:text-cyan-200"
        >
          {initials}
        </span>
      )}
    </span>
  )
}
