'use client'

function Shimmer({
  w = '100%',
  h = 16,
  r = 8,
  mb = 8,
}: {
  w?: string | number
  h?: number
  r?: number
  mb?: number
}) {
  return (
    <div
      aria-hidden="true"
      className="sa-shimmer"
      style={{
        width: w,
        height: h,
        borderRadius: r,
        marginBottom: mb,
      }}
    />
  )
}

interface SkeletonBlockProps {
  variant: 'card' | 'table' | 'list' | 'metric' | 'chart' | 'text'
  count?: number
  className?: string
}

export function SkeletonBlock({ variant, count = 3, className }: SkeletonBlockProps) {
  const rows = Array.from({ length: count }, (_, i) => i)

  if (variant === 'metric') {
    return (
      <div className={className} aria-label="Loading metrics" aria-busy="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12 }}>
        {rows.map((i) => (
          <div key={i} style={{ background: 'var(--loader-bg)', borderRadius: 14, padding: 16, border: '0.5px solid var(--loader-border)' }}>
            <Shimmer w="50%" h={10} mb={10} />
            <Shimmer w="70%" h={28} mb={6} />
            <Shimmer w="40%" h={10} mb={0} />
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'card') {
    return (
      <div className={className} aria-label="Loading content" aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {rows.map((i) => (
          <div key={i} style={{ background: 'var(--loader-bg)', borderRadius: 14, padding: '16px 18px', border: '0.5px solid var(--loader-border)' }}>
            <Shimmer w="60%" h={14} mb={10} />
            <Shimmer w="30%" h={10} mb={10} />
            <Shimmer w="100%" h={10} mb={6} />
            <Shimmer w="85%" h={10} mb={0} />
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'table') {
    return (
      <div className={className} aria-label="Loading table" aria-busy="true" style={{ background: 'var(--loader-bg)', borderRadius: 12, border: '0.5px solid var(--loader-border)', overflow: 'hidden' }}>
        <div style={{ background: '#F9FAFB', padding: '12px 16px', display: 'flex', gap: 16, borderBottom: '0.5px solid var(--loader-border)' }}>
          {[20, 15, 25, 15, 15].map((w, i) => (
            <Shimmer key={i} w={`${w}%`} h={10} mb={0} />
          ))}
        </div>

        {rows.map((i) => (
          <div key={i} style={{ padding: '14px 16px', display: 'flex', gap: 16, borderBottom: '0.5px solid #F3F4F6' }}>
            {[20, 15, 25, 15, 15].map((w, j) => (
              <Shimmer key={j} w={`${w}%`} h={10} mb={0} />
            ))}
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'list') {
    return (
      <div className={className} aria-label="Loading list" aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((i) => (
          <div key={i} style={{ background: 'var(--loader-bg)', borderRadius: 12, padding: '12px 16px', border: '0.5px solid var(--loader-border)', display: 'flex', gap: 12, alignItems: 'center' }}>
            <Shimmer w={40} h={40} r={20} mb={0} />
            <div style={{ flex: 1 }}>
              <Shimmer w="50%" h={12} mb={6} />
              <Shimmer w="70%" h={10} mb={0} />
            </div>
            <Shimmer w={60} h={26} r={99} mb={0} />
          </div>
        ))}
      </div>
    )
  }

  if (variant === 'chart') {
    return (
      <div className={className} aria-label="Loading chart" aria-busy="true" style={{ background: 'var(--loader-bg)', borderRadius: 14, padding: '16px 18px', border: '0.5px solid var(--loader-border)' }}>
        <Shimmer w="30%" h={14} mb={16} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 140 }}>
          {[60, 85, 45, 100, 70, 55, 90, 75].map((h, i) => (
            <div key={i} aria-hidden="true" className="sa-shimmer" style={{ flex: 1, height: `${h}%`, borderRadius: '4px 4px 0 0' }} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className={className} aria-label="Loading" aria-busy="true">
      {rows.map((i) => (
        <Shimmer key={i} w={i % 3 === 2 ? '65%' : '100%'} h={12} mb={10} />
      ))}
    </div>
  )
}
