'use client'

import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const ACCENT = {
  blue: { ring: '#6366F1', bg: '#EEF2FF', text: '#4338CA' },
  amber: { ring: '#F59E0B', bg: '#FEF3C7', text: '#92400E' },
  green: { ring: '#10B981', bg: '#D1FAE5', text: '#065F46' },
  slate: { ring: '#64748B', bg: '#F1F5F9', text: '#334155' },
} as const

interface FullOverlayProps {
  visible: boolean
  message: string
  subMessage?: string
  accentColor?: keyof typeof ACCENT
  progress?: number
}

export function FullOverlay({
  visible,
  message,
  subMessage,
  accentColor = 'blue',
  progress,
}: FullOverlayProps) {
  const ref = useRef<HTMLDivElement>(null)
  const ac = ACCENT[accentColor]
  const boundedProgress = progress === undefined ? undefined : Math.max(0, Math.min(100, progress))

  useEffect(() => {
    if (visible && ref.current) {
      ref.current.focus()
    }
  }, [visible])

  if (!visible || typeof document === 'undefined') return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={message}
      aria-live="polite"
      aria-busy="true"
      tabIndex={-1}
      ref={ref}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(2px)',
        pointerEvents: 'all',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          background: 'var(--loader-bg)',
          color: 'var(--loader-text)',
          borderRadius: 20,
          padding: '32px 40px',
          textAlign: 'center',
          maxWidth: 360,
          width: '90%',
          boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
          border: '1px solid var(--loader-border)',
        }}
      >
        <div
          aria-hidden="true"
          className="sa-spin"
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            border: `4px solid ${ac.bg}`,
            borderTop: `4px solid ${ac.ring}`,
            margin: '0 auto 20px',
          }}
        />

        <p
          style={{
            fontSize: 16,
            fontWeight: 600,
            marginBottom: subMessage ? 6 : 0,
            fontFamily: 'system-ui, sans-serif',
            color: 'var(--loader-text)',
          }}
        >
          {message}
        </p>

        {subMessage && (
          <p
            style={{
              fontSize: 13,
              lineHeight: 1.5,
              fontFamily: 'system-ui, sans-serif',
              color: 'var(--loader-subtext)',
            }}
          >
            {subMessage}
          </p>
        )}
        {boundedProgress !== undefined ? (
          <div
            role="progressbar"
            aria-label="Rollover progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(boundedProgress)}
            style={{ marginTop: 16, height: 8, overflow: 'hidden', borderRadius: 999, background: ac.bg }}
          >
            <div style={{ width: `${boundedProgress}%`, height: '100%', background: ac.ring, transition: 'width 200ms ease' }} />
          </div>
        ) : null}

        <div
          aria-hidden="true"
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: 6,
            marginTop: 16,
          }}
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: ac.ring,
                opacity: 0.3,
                animation: `sa-shimmer 1.2s ease-in-out ${i * 0.2}s infinite alternate`,
              }}
            />
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
