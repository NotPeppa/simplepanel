export function Card({ className = '', children, ...props }) {
  return (
    <div
      className={`rounded-2xl border border-zinc-800/90 bg-zinc-950/50 shadow-sm ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ className = '', children }) {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/80 px-4 py-3 ${className}`}>
      {children}
    </div>
  )
}

export function CardTitle({ className = '', children }) {
  return <h3 className={`text-sm font-semibold tracking-tight text-zinc-100 ${className}`}>{children}</h3>
}

export function CardDescription({ className = '', children }) {
  return <p className={`mt-0.5 text-xs leading-relaxed text-zinc-400 ${className}`}>{children}</p>
}

export function CardContent({ className = '', children }) {
  return <div className={`p-4 ${className}`}>{children}</div>
}
