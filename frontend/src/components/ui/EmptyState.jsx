export default function EmptyState({ title = '暂无数据', description, action, icon: Icon, compact = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-panel-border bg-surface-2/40 px-5 text-center ${
        compact ? 'py-8' : 'py-12'
      }`}
    >
      {Icon ? (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-panel-border bg-surface text-ink-muted shadow-card">
          <Icon size={19} strokeWidth={1.8} aria-hidden />
        </div>
      ) : null}
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}
