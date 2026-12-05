'use client'

import type { CSSProperties } from 'react'

interface InlineSpinnerProps {
  loading: boolean
  label: string
  loadingLabel?: string
  onClick?: () => void
  type?: 'submit' | 'button'
  disabled?: boolean
  className?: string
  style?: CSSProperties
  size?: 'sm' | 'md' | 'lg'
}

const SIZES = {
  sm: { font: 12, pad: '6px 14px', spinSize: 12, minH: 36 },
  md: { font: 14, pad: '10px 22px', spinSize: 14, minH: 44 },
  lg: { font: 15, pad: '12px 28px', spinSize: 16, minH: 48 },
} as const

export function InlineSpinner({
  loading,
  label,
  loadingLabel,
  onClick,
  type = 'button',
  disabled = false,
  className,
  style,
  size = 'md',
}: InlineSpinnerProps) {
  const sz = SIZES[size]
  const isDisabled = loading || disabled

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={isDisabled}
      aria-disabled={isDisabled}
      aria-busy={loading}
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        minHeight: sz.minH,
        padding: sz.pad,
        fontSize: sz.font,
        fontWeight: 600,
        borderRadius: 10,
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        opacity: isDisabled ? 0.7 : 1,
        transition: 'opacity 0.15s',
        fontFamily: 'system-ui, sans-serif',
        ...style,
      }}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="sa-spin"
          style={{
            display: 'block',
            width: sz.spinSize,
            height: sz.spinSize,
            borderRadius: '50%',
            border: '2px solid currentColor',
            borderTopColor: 'transparent',
            flexShrink: 0,
          }}
        />
      )}
      <span>{loading ? (loadingLabel ?? `${label}…`) : label}</span>
    </button>
  )
}
