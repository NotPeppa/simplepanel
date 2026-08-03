export default function StatusBadge({ status }) {
  const map = {
    running: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    success: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    stopped: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    stopping: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    pending: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
    failed: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    terminated: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/40',
  }
  const cls = map[(status || '').toLowerCase()] || 'bg-zinc-500/15 text-zinc-200 border-zinc-500/40'

  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${cls}`}>{status || 'unknown'}</span>
}
