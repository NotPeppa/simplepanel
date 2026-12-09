const map = {
  running: {
    label: '运行中',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  active: {
    label: '运行中',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  success: {
    label: '成功',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  stopped: {
    label: '已停止',
    dot: 'bg-amber-500 dark:bg-amber-400',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  stopping: {
    label: '停止中',
    dot: 'bg-amber-500 dark:bg-amber-400',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  starting: {
    label: '启动中',
    dot: 'bg-brand-500 dark:bg-brand-400',
    cls: 'border-brand-500/30 bg-brand-500/10 text-brand-700 dark:text-brand-300',
  },
  pending: {
    label: '处理中',
    dot: 'bg-brand-500 dark:bg-brand-400',
    cls: 'border-brand-500/30 bg-brand-500/10 text-brand-700 dark:text-brand-300',
  },
  failed: {
    label: '失败',
    dot: 'bg-rose-500 dark:bg-rose-400',
    cls: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  terminated: {
    label: '已终止',
    dot: 'bg-slate-400 dark:bg-slate-500',
    cls: 'border-panel-border bg-surface-2 text-ink-muted',
  },
  off: {
    label: '已关机',
    dot: 'bg-amber-500 dark:bg-amber-400',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  timeout: {
    label: '超时',
    dot: 'bg-amber-500 dark:bg-amber-400',
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
}

const animated = new Set(['starting', 'stopping', 'pending'])

export default function StatusBadge({ status, showRaw = true }) {
  const raw = status || 'unknown'
  const key = raw.toLowerCase()
  const item = map[key] || {
    label: raw,
    dot: 'bg-slate-400',
    cls: 'border-panel-border bg-surface-2 text-ink-secondary',
  }

  return (
    <span
      title={raw}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${item.cls}`}
    >
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full ${item.dot} ${animated.has(key) ? 'animate-pulse' : ''}`}
      />
      <span>{item.label}</span>
      {showRaw && item.label !== raw ? (
        <span className="font-mono text-[10px] font-normal opacity-75">({raw})</span>
      ) : null}
    </span>
  )
}
