export function Card({ className = '', children, ...props }) {
  return (
    <div
      className={`rounded-2xl border border-panel-border bg-surface/90 shadow-panel backdrop-blur-sm ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ className = '', children }) {
  return (
    <div
      className={`flex flex-wrap items-start justify-between gap-3 border-b border-panel-border/80 px-5 py-4 ${className}`}
    >
      {children}
    </div>
  )
}

export function CardTitle({ className = '', children }) {
  return <h3 className={`text-[15px] font-bold tracking-tight text-ink ${className}`}>{children}</h3>
}

export function CardDescription({ className = '', children }) {
  return <p className={`mt-0.5 text-xs leading-relaxed text-ink-muted ${className}`}>{children}</p>
}

export function CardContent({ className = '', children }) {
  return <div className={`p-5 ${className}`}>{children}</div>
}

const STAT_TONES = {
  brand: 'border-brand-500/25 bg-brand-500/10 text-brand-600 dark:text-brand-400',
  emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  amber: 'border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  rose: 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400',
  neutral: 'border-panel-border bg-surface-2 text-ink-muted',
}

export function StatCard({ label, value, meta, icon: Icon, tone = 'neutral', pulse = false }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-panel-border bg-surface/90 p-4 shadow-card transition-colors hover:border-panel-border-strong">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink-muted">{label}</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tracking-tight tabular-nums text-ink">{value}</span>
            {pulse ? (
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
            ) : null}
          </div>
          {meta ? <p className="mt-1 truncate text-[11px] text-ink-faint">{meta}</p> : null}
        </div>
        {Icon ? (
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${STAT_TONES[tone] || STAT_TONES.neutral}`}
          >
            <Icon size={17} strokeWidth={1.9} aria-hidden />
          </div>
        ) : null}
      </div>
    </div>
  )
}
