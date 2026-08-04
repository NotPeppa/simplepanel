const map = {
  running: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  active: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  success: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  stopped: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  stopping: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  starting: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  pending: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  failed: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  terminated: 'border-zinc-500/40 bg-zinc-500/15 text-zinc-300',
  off: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  timeout: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
}

export default function StatusBadge({ status }) {
  const key = (status || '').toLowerCase()
  const cls = map[key] || 'border-zinc-500/40 bg-zinc-500/15 text-zinc-200'
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums ${cls}`}
    >
      {status || 'unknown'}
    </span>
  )
}
