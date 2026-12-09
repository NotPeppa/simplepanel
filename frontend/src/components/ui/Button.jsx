const variants = {
  primary:
    'border-brand-600/80 bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-sm hover:from-brand-400 hover:to-brand-500 active:from-brand-600 active:to-brand-700 focus-visible:ring-brand-500/50',
  secondary:
    'border-panel-border bg-surface-2 text-ink hover:border-panel-border-strong hover:bg-surface-3 focus-visible:ring-brand-500/40',
  ghost:
    'border-transparent bg-transparent text-ink-muted hover:bg-surface-3 hover:text-ink focus-visible:ring-brand-500/40',
  outline:
    'border-panel-border bg-surface/60 text-ink-secondary hover:border-panel-border-strong hover:bg-surface-2 hover:text-ink focus-visible:ring-brand-500/40',
  success:
    'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300 focus-visible:ring-emerald-500/45',
  warning:
    'border-amber-500/35 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300 focus-visible:ring-amber-500/45',
  danger:
    'border-rose-500/35 bg-rose-500/15 text-rose-700 hover:bg-rose-500/25 dark:text-rose-300 focus-visible:ring-rose-500/45',
  info:
    'border-brand-500/35 bg-brand-500/15 text-brand-700 hover:bg-brand-500/25 dark:text-brand-300 focus-visible:ring-brand-500/45',
}

const sizes = {
  xs: 'min-h-7 px-2.5 py-1 text-xs rounded-lg',
  sm: 'min-h-[34px] px-3 py-1.5 text-xs rounded-lg',
  md: 'min-h-10 px-3.5 py-2 text-sm rounded-xl',
  lg: 'min-h-11 px-5 py-2.5 text-sm rounded-xl',
}

function Spinner({ size = 14 }) {
  return (
    <svg
      className="animate-spin"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3.5" />
      <path className="opacity-90" d="M4 12a8 8 0 0 1 8-8" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  )
}

export default function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  disabled,
  loading,
  children,
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={[
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 border font-semibold tracking-tight transition-all duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        className,
      ].join(' ')}
      {...props}
    >
      {loading ? <Spinner /> : null}
      {loading ? '处理中' : children}
    </button>
  )
}
