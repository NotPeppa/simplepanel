const variants = {
  primary:
    'border-violet-500/40 bg-violet-600/80 text-violet-50 hover:bg-violet-600 focus-visible:ring-violet-400/60',
  secondary:
    'border-zinc-700 bg-zinc-900 text-zinc-100 hover:border-zinc-600 hover:bg-zinc-800 focus-visible:ring-zinc-500/50',
  ghost:
    'border-transparent bg-transparent text-zinc-300 hover:bg-zinc-800/80 hover:text-zinc-100 focus-visible:ring-zinc-500/40',
  outline:
    'border-zinc-700 bg-transparent text-zinc-200 hover:border-zinc-500 hover:bg-zinc-900 focus-visible:ring-zinc-500/40',
  success:
    'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 focus-visible:ring-emerald-400/50',
  warning:
    'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 focus-visible:ring-amber-400/50',
  danger:
    'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 focus-visible:ring-rose-400/50',
  info:
    'border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 focus-visible:ring-sky-400/50',
}

const sizes = {
  sm: 'min-h-9 px-2.5 py-1.5 text-xs',
  md: 'min-h-10 px-3 py-2 text-sm',
  lg: 'min-h-11 px-4 py-2.5 text-sm',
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
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border font-semibold transition-all duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        className,
      ].join(' ')}
      {...props}
    >
      {loading ? '处理中...' : children}
    </button>
  )
}
