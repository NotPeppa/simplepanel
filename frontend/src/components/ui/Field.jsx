import { forwardRef } from 'react'

const controlClass =
  'w-full min-h-10 rounded-xl border border-panel-border bg-surface-2/75 px-3.5 py-2 text-sm text-ink outline-none transition-all duration-150 placeholder:text-ink-faint hover:border-panel-border-strong focus:border-brand-500 focus:bg-surface focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-55'

export function Field({ label, hint, error, required, extra, className = '', children }) {
  return (
    <label className={`block text-sm ${className}`}>
      {(label || extra) && (
        <span className="mb-1.5 flex items-center justify-between gap-2">
          {label ? (
            <span className="text-xs font-semibold text-ink-secondary">
              {label}
              {required ? <span className="ml-0.5 text-rose-500 dark:text-rose-400">*</span> : null}
            </span>
          ) : (
            <span />
          )}
          {extra ? <span className="text-[11px] text-ink-faint">{extra}</span> : null}
        </span>
      )}
      {children}
      {error ? (
        <span className="mt-1.5 block text-[11px] leading-relaxed text-rose-500 dark:text-rose-400">{error}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-[11px] leading-relaxed text-ink-muted">{hint}</span>
      ) : null}
    </label>
  )
}

export const Input = forwardRef(function Input({ className = '', ...props }, ref) {
  return <input ref={ref} className={`${controlClass} ${className}`} {...props} />
})

export function Select({ className = '', children, ...props }) {
  return (
    <select
      className={`${controlClass} cursor-pointer appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2216%22%20height%3D%2216%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%2364748b%22%20stroke-width%3D%222%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22%2F%3E%3C%2Fsvg%3E')] bg-[right_0.7rem_center] bg-no-repeat pr-9 ${className}`}
      {...props}
    >
      {children}
    </select>
  )
}

export function Textarea({ className = '', ...props }) {
  return <textarea className={`${controlClass} min-h-24 resize-y ${className}`} {...props} />
}
