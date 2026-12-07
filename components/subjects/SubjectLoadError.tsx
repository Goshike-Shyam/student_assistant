'use client'

type SubjectLoadErrorProps = {
  onRetry: () => void
  loading: boolean
}

export function SubjectLoadError({ onRetry, loading }: SubjectLoadErrorProps) {
  return (
    <div
      className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      role="alert"
    >
      <p>Unable to load your subjects. Please refresh the page.</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={loading}
        className="mt-2 inline-flex min-h-[44px] items-center rounded-md px-3 font-medium underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 disabled:opacity-60"
      >
        {loading ? 'Retrying…' : 'Retry'}
      </button>
    </div>
  )
}
